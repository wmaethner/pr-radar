import { invoke } from "@tauri-apps/api/core";
import type { RawIssue, RawMerge, RawPullRequest, RawRepoData, RawReviewRequestedEvent, RawStackEntry, RawTypedActor } from "./raw";
import type { Issue, MergeState, PullRequest, StackInfo, StackMember } from "./types";

const REPO_QUERY = `
query($owner: String!, $name: String!) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 50, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes {
        number title url isDraft updatedAt reviewDecision mergeable mergeStateStatus
        headRefName isCrossRepository
        author { login }
        commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state } } } }
        reviewRequests(first: 20) { nodes { requestedReviewer { ... on User { login } } } }
        timelineItems(last: 50, itemTypes: [REVIEW_REQUESTED_EVENT]) {
          nodes { ... on ReviewRequestedEvent { createdAt requestedReviewer { ... on User { login } } } }
        }
        reviews(last: 50) { nodes { author { login __typename } state submittedAt } }
        reviewThreads(first: 50) {
          nodes { isResolved comments(first: 30) { nodes { author { login } createdAt } } }
        }
        comments(last: 30) { nodes { author { login __typename } createdAt } }
        stackEntry {
          position
          stack {
            size
            entries(first: 30) { nodes { position pullRequest { number title url state isDraft reviewDecision mergeable mergeStateStatus } } }
          }
        }
      }
    }
    issues(states: OPEN, first: 50, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes {
        number title url createdAt updatedAt
        comments { totalCount }
        labels(first: 10) { nodes { name } }
        assignees(first: 10) { nodes { login } }
        closedByPullRequestsReferences(first: 5, includeClosedPrs: false) { nodes { number } }
      }
    }
  }
}`;

/** Run a GraphQL query as `account` and return the whole response, errors included. */
export async function gqlRaw<T>(
  query: string,
  variables: Record<string, string | null>,
  account: string | null,
): Promise<{ data: T | null; errors?: { message: string }[] }> {
  const raw = await invoke<string>("gh_graphql", {
    body: JSON.stringify({ query, variables }),
    account,
  });
  return JSON.parse(raw) as { data: T | null; errors?: { message: string }[] };
}

/** Like `gqlRaw`, but any error in the response is a failure. */
async function gql<T>(query: string, variables: Record<string, string>, account: string | null): Promise<T> {
  const json = await gqlRaw<T>(query, variables, account);
  if (json.errors?.length) throw new Error(json.errors[0].message);
  return json.data as T;
}

/** GitHub's `mergeable` and `mergeStateStatus` as one state. Conflicts win: they are reported even on a draft. */
export function toMergeState({ mergeable, mergeStateStatus }: RawMerge): MergeState {
  if (mergeable === "CONFLICTING" || mergeStateStatus === "DIRTY") return "conflicts";
  switch (mergeStateStatus) {
    case "BEHIND":
      return "behind";
    case "BLOCKED":
      return "blocked";
    // UNSTABLE (a check that isn't required is failing) and HAS_HOOKS can still be merged.
    case "CLEAN":
    case "UNSTABLE":
    case "HAS_HOOKS":
      return "clean";
    default:
      return "unknown"; // UNKNOWN while GitHub works it out, or DRAFT
  }
}

/** The stack a PR is in, or undefined when it isn't in one. */
export function toStack(entry: RawStackEntry | null): StackInfo | undefined {
  const stack = entry?.stack;
  if (!entry || !stack) return undefined;
  const members: StackMember[] = stack.entries.nodes
    .flatMap((e) => {
      if (!e?.pullRequest) return [];
      const { mergeable, mergeStateStatus, ...member } = e.pullRequest;
      return [{ ...member, position: e.position, mergeState: toMergeState({ mergeable, mergeStateStatus }) }];
    })
    .sort((a, b) => a.position - b.position);
  return { position: entry.position, size: stack.size, members };
}

/** Latest time each user was asked to review, from ReviewRequestedEvent nodes. */
export function toRequestedAt(nodes: RawReviewRequestedEvent[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of nodes) {
    const login = n.requestedReviewer?.login;
    if (login && n.createdAt && (!out[login] || n.createdAt > out[login])) out[login] = n.createdAt;
  }
  return out;
}

const toActor = (a: RawTypedActor | null) => a && { login: a.login, isBot: a.__typename === "Bot" };

export function toPr(repo: string, n: RawPullRequest): PullRequest {
  const commit = n.commits.nodes[0]?.commit;
  return {
    repo,
    number: n.number,
    title: n.title,
    url: n.url,
    isDraft: n.isDraft,
    author: n.author,
    updatedAt: n.updatedAt,
    reviewDecision: n.reviewDecision,
    mergeState: toMergeState(n),
    lastCommitAt: commit?.committedDate ?? null,
    ciState: commit?.statusCheckRollup?.state ?? null,
    requestedReviewers: n.reviewRequests.nodes
      .map((r) => r.requestedReviewer?.login)
      .filter((l): l is string => !!l),
    requestedAt: toRequestedAt(n.timelineItems.nodes),
    reviews: n.reviews.nodes.map((r) => ({ ...r, author: toActor(r.author) })),
    threads: n.reviewThreads.nodes,
    comments: n.comments.nodes.map((c) => ({ author: toActor(c.author), createdAt: c.createdAt })),
    stack: toStack(n.stackEntry),
    head: { branch: n.headRefName, isFork: n.isCrossRepository },
  };
}

export function toIssue(repo: string, n: RawIssue): Issue {
  return {
    repo,
    number: n.number,
    title: n.title,
    url: n.url,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
    labels: n.labels.nodes.map((l) => l.name),
    assignees: n.assignees.nodes.map((a) => a.login),
    commentCount: n.comments.totalCount,
    linkedPrs: n.closedByPullRequestsReferences.nodes.map((p) => p.number),
  };
}

/** Switch the clone at `path` to the PR's branch; resolves to the folder that now has it. */
export async function checkoutPr(pr: PullRequest, path: string, account: string | null): Promise<string> {
  if (!pr.head) throw new Error("This PR has no branch to check out.");
  const { branch, isFork: fork } = pr.head;
  return invoke<string>("checkout_pr", { path, url: pr.url, branch, fork, account });
}

/** Fetch one repo's open PRs ("owner/name"), as the viewer of `account` (null = gh's active account). */
export async function fetchRepo(
  repo: string,
  account: string | null,
): Promise<{ me: string; prs: PullRequest[]; issues: Issue[] }> {
  const [owner, name] = repo.split("/");
  const data = await gql<RawRepoData>(REPO_QUERY, { owner, name }, account);
  if (!data.repository) throw new Error("Repo not found or no access");
  return {
    me: data.viewer.login,
    prs: data.repository.pullRequests.nodes.map((n) => toPr(repo, n)),
    issues: data.repository.issues.nodes.map((n) => toIssue(repo, n)),
  };
}
