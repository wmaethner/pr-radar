/** The overall review verdict GitHub reports for a PR; null when no review is required. */
export type ReviewDecision = "APPROVED" | "CHANGES_REQUESTED" | "REVIEW_REQUIRED" | null;

export interface Actor {
  login: string; // identity used for matching against the viewer
  name?: string; // display name, when login is not human-readable
  isBot?: boolean; // GitHub App / bot account (e.g. Copilot), whose comments are informational
}

export interface TimedComment {
  author: Actor | null;
  createdAt: string;
}

export interface ReviewThread {
  isResolved: boolean;
  comments: { nodes: TimedComment[] };
}

export interface Review {
  author: Actor | null;
  state: "APPROVED" | "CHANGES_REQUESTED" | "COMMENTED" | "DISMISSED" | "PENDING";
  submittedAt: string | null;
}

/**
 * Whether a PR could be merged right now, as far as the host can tell. `conflicts` and `behind`
 * are things the author has to fix; `blocked` is some other rule (a required check or review);
 * `unknown` is the host still working it out.
 */
export type MergeState = "clean" | "conflicts" | "behind" | "blocked" | "unknown";

/** One PR in a stack, as the host reports it. `position` 1 is the one closest to the base branch. */
export interface StackMember {
  number: number;
  title: string;
  url: string;
  position: number;
  state: "OPEN" | "CLOSED" | "MERGED";
  isDraft: boolean;
  reviewDecision: ReviewDecision;
  mergeState: MergeState;
}

/** The stack a PR belongs to. `members` may be fewer than `size` if the host returned only part of it. */
export interface StackInfo {
  position: number;
  size: number;
  members: StackMember[];
}

export interface PullRequest {
  repo: string; // owner/name, or "ado:org/project/repo"
  number: number;
  title: string;
  url: string;
  isDraft: boolean;
  author: Actor | null;
  updatedAt: string;
  reviewDecision: ReviewDecision;
  mergeState?: MergeState; // absent when the host doesn't say
  lastCommitAt: string | null;
  ciState: "SUCCESS" | "FAILURE" | "ERROR" | "PENDING" | "EXPECTED" | null;
  requestedReviewers: string[];
  requestedAt?: Record<string, string>; // reviewer login -> when they were last asked (GitHub only)
  reviews: Review[];
  threads: ReviewThread[];
  comments: TimedComment[];
  stack?: StackInfo; // only for PRs in a stack
  /** The branch the PR is from (GitHub only). `isFork`: it lives in another repo. */
  head?: { branch: string; isFork: boolean };
}

export interface Issue {
  repo: string;
  number: number;
  title: string;
  url: string;
  createdAt: string;
  updatedAt: string;
  labels: string[];
  assignees: string[]; // logins
  commentCount: number;
  linkedPrs: number[]; // open PRs that would close it
}

export type Bucket = "action" | "ready" | "waiting";

/**
 * How a finding reads, independent of its bucket: blocking (red: something is broken or refused),
 * turn (purple: your move), caution (amber: worth knowing, doesn't change what to do),
 * positive (green), neutral (grey). Display only: `bucket` decides the tab, badge and snooze.
 */
export type Tone = "blocking" | "turn" | "caution" | "positive" | "neutral";

/** One thing about a PR the user should know. */
export interface Finding {
  bucket: Bucket;
  tone: Tone;
  reason: string;
  since: string | null; // when the PR entered this state, when known
}

/** `bucket`, `reason` and `since` are the most important finding; `also` is everything else that applies. */
export interface Classified extends Finding {
  pr: PullRequest;
  role: "author" | "reviewer";
  also: Finding[];
}
