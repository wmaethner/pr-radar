import type { Classified, Finding, PullRequest, Tone } from "../github/types";

const after = (a: string | null, b: string | null) =>
  a !== null && b !== null && new Date(a).getTime() > new Date(b).getTime();

const earliest = (times: (string | null)[]): string | null =>
  times.filter((t): t is string => t !== null).sort()[0] ?? null;

const lastCommentAt = (t: PullRequest["threads"][number]) => t.comments.nodes[t.comments.nodes.length - 1].createdAt;

/** Threads where the last comment is not mine and which are still open. */
function threadsAwaitingMe(pr: PullRequest, me: string, startedByMe: boolean, skip: Set<string> = new Set()) {
  return pr.threads.filter((t) => {
    if (t.isResolved || t.comments.nodes.length === 0) return false;
    const first = t.comments.nodes[0].author?.login;
    const last = t.comments.nodes[t.comments.nodes.length - 1].author?.login;
    if (last === me || (last && skip.has(last))) return false;
    return startedByMe ? first === me : true;
  });
}

/** Collects what applies to a PR, most important first: the first becomes the row's state, the rest `also`. */
function collect(role: Classified["role"], pr: PullRequest) {
  const found: Finding[] = [];
  return {
    add: (bucket: Finding["bucket"], tone: Tone, reason: string, since: string | null = null) =>
      void found.push({ bucket, tone, reason, since }),
    /** A caution that never makes the PR's state: it is only listed next to something else. */
    warn: (reason: string) => void found.push({ bucket: "waiting", tone: "caution", reason, since: null }),
    /** `fallback` stands in when nothing else applies. */
    done: (fallback: Finding): Classified => {
      const [first, ...also] = found.length > 0 ? found : [fallback];
      return { pr, role, ...first, also };
    },
  };
}

/**
 * Decide what, if anything, `me` must do on this PR. Returns null when the
 * user is not involved (neither author, requested, nor a past reviewer).
 */
export function classify(pr: PullRequest, me: string): Classified | null {
  if (pr.author?.login === me) return classifyAuthored(pr, me);
  return classifyReviewing(pr, me);
}

function classifyAuthored(pr: PullRequest, me: string): Classified {
  const { add, warn, done } = collect("author", pr);
  // Every finding that applies is kept, in this order of importance: the first is the row's state.
  if (pr.isDraft) add("waiting", "caution", "Draft");
  if (pr.ciState === "FAILURE" || pr.ciState === "ERROR") add("action", "blocking", "CI failing", pr.lastCommitAt);

  // Things only the author can fix before it can merge. When the host doesn't say, there is nothing to report.
  if (pr.mergeState === "conflicts") add("action", "blocking", "Merge conflicts");
  if (pr.mergeState === "behind") add("action", "turn", "Behind base branch");

  // Reviewers who already reviewed and have been asked again have the ball, even with threads still open.
  const reReviewers = new Set(
    pr.requestedReviewers.filter((u) => u !== me && pr.reviews.some((r) => r.author?.login === u)),
  );
  const open = threadsAwaitingMe(pr, me, false, reReviewers);
  if (open.length > 0)
    add(
      "action",
      "turn",
      `${open.length} unresolved comment thread${open.length > 1 ? "s" : ""}`,
      earliest(open.map(lastCommentAt)),
    );

  const changes = pr.reviews
    .filter((r) => r.state === "CHANGES_REQUESTED" && r.author?.login !== me && !reReviewers.has(r.author?.login ?? ""))
    .sort((a, b) => (a.submittedAt ?? "").localeCompare(b.submittedAt ?? ""))
    .at(-1);
  if (pr.reviewDecision === "CHANGES_REQUESTED" && changes && !after(pr.lastCommitAt, changes.submittedAt))
    add("action", "blocking", "Changes requested", changes.submittedAt);

  // Anything of mine (comment, review, thread reply, push) counts as having caught up.
  const lastMine =
    [
      ...pr.comments.filter((c) => c.author?.login === me).map((c) => c.createdAt),
      ...pr.reviews.filter((r) => r.author?.login === me).map((r) => r.submittedAt),
      ...pr.threads.flatMap((t) =>
        t.comments.nodes.filter((c) => c.author?.login === me).map((c) => c.createdAt),
      ),
      pr.lastCommitAt,
    ]
      .filter((t): t is string => t !== null)
      .sort()
      .at(-1) ?? null;
  // Bot comments (Copilot reporting it finished, CI summaries) are informational, not a request.
  const newComments = pr.comments.filter(
    (c) => c.author?.login !== me && !c.author?.isBot && after(c.createdAt, lastMine),
  );
  if (newComments.length > 0) add("action", "turn", "New comment on your PR", earliest(newComments.map((c) => c.createdAt)));

  if (pr.reviewDecision === "APPROVED") {
    const approvedAt =
      pr.reviews
        .filter((r) => r.state === "APPROVED" && r.author?.login !== me)
        .map((r) => r.submittedAt)
        .filter((t): t is string => t !== null)
        .sort()
        .at(-1) ?? null;
    // Approved is not the same as mergeable: a conflict or a branch rule can still stop it.
    const stuck = pr.mergeState === "conflicts" || pr.mergeState === "behind" || pr.mergeState === "blocked";
    add("ready", "positive", stuck ? "Approved" : "Approved, ready to merge", approvedAt);
    // Conflicts and behind are listed above; a blocked approved PR is held up by something else, e.g. a required check.
    if (pr.mergeState === "blocked") warn("Blocked by branch rules");
  }
  return done({ bucket: "waiting", tone: "neutral", reason: "Waiting on reviewers", since: lastMine });
}

function classifyReviewing(pr: PullRequest, me: string): Classified | null {
  if (pr.isDraft) return null;
  const myReviews = pr.reviews.filter((r) => r.author?.login === me && r.submittedAt);
  const myLast = myReviews.map((r) => r.submittedAt as string).sort().at(-1) ?? null;
  const requested = pr.requestedReviewers.includes(me);
  const startedThreads = pr.threads.some((t) => t.comments.nodes[0]?.author?.login === me);

  if (!requested && myReviews.length === 0 && !startedThreads) return null;

  const { add, done } = collect("reviewer", pr);
  if (requested) add("action", "turn", myLast ? "Re-review requested" : "Review requested", pr.requestedAt?.[me] ?? null);

  // An approval stands, through later pushes and replies alike, until I'm asked to review again
  // (re-requested above) or the approval is dismissed or replaced.
  const myVerdict = myReviews
    .filter((r) => r.state !== "COMMENTED" && r.state !== "PENDING")
    .sort((a, b) => (a.submittedAt as string).localeCompare(b.submittedAt as string))
    .at(-1);
  if (!requested && myVerdict?.state === "APPROVED")
    return done({ bucket: "waiting", tone: "neutral", reason: "You approved", since: myVerdict.submittedAt });

  // Approving counts as having seen every reply made before it.
  const myApproval =
    myReviews
      .filter((r) => r.state === "APPROVED")
      .map((r) => r.submittedAt as string)
      .sort()
      .at(-1) ?? null;
  const replies = threadsAwaitingMe(pr, me, true).filter(
    (t) => myApproval === null || after(lastCommentAt(t), myApproval),
  );
  if (replies.length > 0)
    add(
      "action",
      "turn",
      `${replies.length} repl${replies.length > 1 ? "ies" : "y"} to your comments`,
      earliest(replies.map(lastCommentAt)),
    );

  // A re-request already says there is something new to look at.
  if (!requested && after(pr.lastCommitAt, myLast)) add("action", "turn", "New commits since your review", pr.lastCommitAt);
  return done({ bucket: "waiting", tone: "neutral", reason: "Waiting on author", since: myLast });
}
