import { describe, expect, it } from "vitest";
import type { PullRequest } from "../github/types";
import { classify } from "./classify";

const ME = "me";
const them = { login: "them" };
const mine = { login: ME };

const pr = (over: Partial<PullRequest> = {}): PullRequest => ({
  repo: "o/r",
  number: 1,
  title: "t",
  url: "u",
  isDraft: false,
  author: mine,
  updatedAt: "2026-01-01T00:00:00Z",
  reviewDecision: null,
  lastCommitAt: "2026-01-01T00:00:00Z",
  ciState: "SUCCESS",
  requestedReviewers: [],
  reviews: [],
  threads: [],
  comments: [],
  ...over,
});

describe("authored PRs", () => {
  it("flags failing CI", () => {
    expect(classify(pr({ ciState: "FAILURE" }), ME)).toMatchObject({ bucket: "action", reason: "CI failing" });
  });
  it("flags unresolved thread last answered by reviewer", () => {
    const threads = [{ isResolved: false, comments: { nodes: [{ author: them, createdAt: "2026-01-02T00:00:00Z" }] } }];
    expect(classify(pr({ threads }), ME)?.bucket).toBe("action");
  });
  it("ignores thread when I replied last", () => {
    const threads = [
      {
        isResolved: false,
        comments: {
          nodes: [
            { author: them, createdAt: "2026-01-02T00:00:00Z" },
            { author: mine, createdAt: "2026-01-03T00:00:00Z" },
          ],
        },
      },
    ];
    expect(classify(pr({ threads }), ME)?.bucket).toBe("waiting");
  });
  it("hands an open thread back to a reviewer I re-requested", () => {
    const threads = [{ isResolved: false, comments: { nodes: [{ author: them, createdAt: "2026-01-02T00:00:00Z" }] } }];
    const reviews = [{ author: them, state: "COMMENTED" as const, submittedAt: "2026-01-02T00:00:00Z" }];
    expect(classify(pr({ threads, reviews, requestedReviewers: [them.login] }), ME)?.bucket).toBe("waiting");
  });
  it("keeps threads from other reviewers open when only one was re-requested", () => {
    const other = { login: "other", name: null };
    const threads = [
      { isResolved: false, comments: { nodes: [{ author: them, createdAt: "2026-01-02T00:00:00Z" }] } },
      { isResolved: false, comments: { nodes: [{ author: other, createdAt: "2026-01-02T00:00:00Z" }] } },
    ];
    const reviews = [{ author: them, state: "COMMENTED" as const, submittedAt: "2026-01-02T00:00:00Z" }];
    expect(classify(pr({ threads, reviews, requestedReviewers: [them.login] }), ME)).toMatchObject({
      bucket: "action",
      reason: "1 unresolved comment thread",
    });
  });
  it("still flags open threads when the reviewer was never re-requested", () => {
    const threads = [{ isResolved: false, comments: { nodes: [{ author: them, createdAt: "2026-01-02T00:00:00Z" }] } }];
    expect(classify(pr({ threads, lastCommitAt: "2026-01-03T00:00:00Z" }), ME)?.bucket).toBe("action");
  });
  it("flags changes requested until a newer commit", () => {
    const reviews = [{ author: them, state: "CHANGES_REQUESTED" as const, submittedAt: "2026-01-02T00:00:00Z" }];
    const base = { reviewDecision: "CHANGES_REQUESTED" as const, reviews };
    expect(classify(pr(base), ME)?.reason).toBe("Changes requested");
    expect(classify(pr({ ...base, lastCommitAt: "2026-01-03T00:00:00Z" }), ME)?.bucket).toBe("waiting");
  });
  it("marks approved PR ready", () => {
    expect(classify(pr({ reviewDecision: "APPROVED" }), ME)?.bucket).toBe("ready");
  });
  it("flags new top-level comment from someone else", () => {
    const comments = [{ author: them, createdAt: "2026-01-02T00:00:00Z" }];
    expect(classify(pr({ comments }), ME)?.reason).toBe("New comment on your PR");
  });
  it("ignores top-level comments from bots", () => {
    const comments = [{ author: { login: "Copilot", isBot: true }, createdAt: "2026-01-02T00:00:00Z" }];
    expect(classify(pr({ comments }), ME)?.reason).toBe("Waiting on reviewers");
  });
  it("clears a top-level comment once I reply in a review thread", () => {
    const comments = [{ author: them, createdAt: "2026-01-02T00:00:00Z" }];
    const reviews = [{ author: mine, state: "COMMENTED" as const, submittedAt: "2026-01-03T00:00:00Z" }];
    expect(classify(pr({ comments, reviews }), ME)?.reason).not.toBe("New comment on your PR");
  });
  it("clears a top-level comment once I push a newer commit", () => {
    const comments = [{ author: them, createdAt: "2026-01-02T00:00:00Z" }];
    expect(classify(pr({ comments, lastCommitAt: "2026-01-03T00:00:00Z" }), ME)?.reason).not.toBe(
      "New comment on your PR",
    );
  });
  it("still flags a top-level comment that arrives after my last activity", () => {
    const comments = [{ author: them, createdAt: "2026-01-05T00:00:00Z" }];
    const reviews = [{ author: mine, state: "COMMENTED" as const, submittedAt: "2026-01-03T00:00:00Z" }];
    expect(classify(pr({ comments, reviews }), ME)?.reason).toBe("New comment on your PR");
  });
  it("dates changes requested from the review", () => {
    const reviews = [{ author: them, state: "CHANGES_REQUESTED" as const, submittedAt: "2026-01-04T00:00:00Z" }];
    const c = classify(pr({ reviewDecision: "CHANGES_REQUESTED", reviews, lastCommitAt: "2026-01-02T00:00:00Z" }), ME);
    expect(c).toMatchObject({ reason: "Changes requested", since: "2026-01-04T00:00:00Z" });
  });
  it("dates a new comment from the oldest one I haven't answered", () => {
    const comments = [
      { author: them, createdAt: "2026-01-05T00:00:00Z" },
      { author: them, createdAt: "2026-01-04T00:00:00Z" },
    ];
    expect(classify(pr({ comments }), ME)?.since).toBe("2026-01-04T00:00:00Z");
  });
  it("treats own draft as waiting", () => {
    expect(classify(pr({ isDraft: true }), ME)).toMatchObject({ bucket: "waiting", reason: "Draft" });
  });
  it("has no other findings when only one thing applies", () => {
    expect(classify(pr({ ciState: "FAILURE" }), ME)?.also).toEqual([]);
    expect(classify(pr(), ME)).toMatchObject({ reason: "Waiting on reviewers", also: [] });
  });
});

describe("merge state on my own PR", () => {
  it("flags merge conflicts as needing action", () => {
    expect(classify(pr({ mergeState: "conflicts" }), ME)).toMatchObject({ bucket: "action", reason: "Merge conflicts", also: [] });
  });
  it("flags a branch that is behind its base as needing action", () => {
    expect(classify(pr({ mergeState: "behind" }), ME)).toMatchObject({ bucket: "action", reason: "Behind base branch" });
  });
  it("says nothing when the PR can merge, is blocked by a review rule, or the host doesn't say", () => {
    for (const mergeState of ["clean", "blocked", "unknown", undefined] as const)
      expect(classify(pr({ mergeState }), ME)).toMatchObject({ reason: "Waiting on reviewers", also: [] });
  });
  it("ranks conflicts after failing CI and before open threads", () => {
    const threads = [{ isResolved: false, comments: { nodes: [{ author: them, createdAt: "2026-01-02T00:00:00Z" }] } }];
    const c = classify(pr({ mergeState: "conflicts", ciState: "FAILURE", threads }), ME);
    expect([c?.reason, ...(c?.also.map((f) => f.reason) ?? [])]).toEqual([
      "CI failing",
      "Merge conflicts",
      "1 unresolved comment thread",
    ]);
  });
  it("doesn't call an approved PR ready to merge when it has conflicts or is behind", () => {
    for (const mergeState of ["conflicts", "behind"] as const) {
      const c = classify(pr({ mergeState, reviewDecision: "APPROVED" }), ME);
      expect(c?.bucket).toBe("action");
      expect(c?.also).toMatchObject([{ bucket: "ready", reason: "Approved" }]);
    }
  });
  it("keeps an approved PR that a rule blocks in Ready to merge, with a warning", () => {
    const c = classify(pr({ mergeState: "blocked", reviewDecision: "APPROVED" }), ME);
    expect(c).toMatchObject({ bucket: "ready", reason: "Approved" });
    expect(c?.also).toEqual([{ bucket: "waiting", tone: "caution", reason: "Blocked by branch rules", since: null }]);
  });
  it("still says ready to merge when it can merge", () => {
    expect(classify(pr({ mergeState: "clean", reviewDecision: "APPROVED" }), ME)).toMatchObject({
      bucket: "ready",
      reason: "Approved, ready to merge",
    });
  });
  it("ignores merge state on PRs I'm only reviewing", () => {
    expect(classify(pr({ author: them, mergeState: "conflicts", requestedReviewers: [ME] }), ME)).toMatchObject({
      reason: "Review requested",
      also: [],
    });
  });
});

describe("a PR with several things going on", () => {
  const thread = { isResolved: false, comments: { nodes: [{ author: them, createdAt: "2026-01-02T00:00:00Z" }] } };
  const comments = [{ author: them, createdAt: "2026-01-03T00:00:00Z" }];

  it("keeps the most important as the state and lists the rest, in order", () => {
    const c = classify(pr({ ciState: "FAILURE", threads: [thread], comments }), ME);
    expect(c).toMatchObject({ bucket: "action", reason: "CI failing" });
    expect(c?.also.map((f) => f.reason)).toEqual(["1 unresolved comment thread", "New comment on your PR"]);
    expect(c?.also.every((f) => f.bucket === "action")).toBe(true);
  });
  it("dates each finding on its own", () => {
    const c = classify(pr({ ciState: "FAILURE", lastCommitAt: "2026-01-01T00:00:00Z", threads: [thread] }), ME);
    expect(c?.since).toBe("2026-01-01T00:00:00Z");
    expect(c?.also[0].since).toBe("2026-01-02T00:00:00Z");
  });
  it("still reports an approved PR as approved when CI is failing", () => {
    const c = classify(pr({ ciState: "FAILURE", reviewDecision: "APPROVED" }), ME);
    expect(c).toMatchObject({ bucket: "action", reason: "CI failing" });
    expect(c?.also).toMatchObject([{ bucket: "ready", reason: "Approved, ready to merge" }]);
  });
  it("lists what applies to a draft without making it need action", () => {
    const c = classify(pr({ isDraft: true, ciState: "FAILURE" }), ME);
    expect(c).toMatchObject({ bucket: "waiting", reason: "Draft" });
    expect(c?.also.map((f) => f.reason)).toEqual(["CI failing"]);
  });
  it("gives each finding a tone for how it reads", () => {
    const c = classify(pr({ ciState: "FAILURE", threads: [thread], reviewDecision: "APPROVED" }), ME);
    expect([c?.tone, ...(c?.also.map((f) => f.tone) ?? [])]).toEqual(["blocking", "turn", "positive"]);
    expect(classify(pr(), ME)?.tone).toBe("neutral");
    expect(classify(pr({ isDraft: true }), ME)?.tone).toBe("caution");
    expect(classify(pr({ author: them, requestedReviewers: [ME] }), ME)?.tone).toBe("turn");
  });
  it("doesn't list things that were cleared", () => {
    const c = classify(pr({ ciState: "FAILURE", comments, lastCommitAt: "2026-01-04T00:00:00Z" }), ME);
    expect(c?.also).toEqual([]);
  });
});

describe("reviewing PRs", () => {
  const theirs = (over: Partial<PullRequest> = {}) => pr({ author: them, ...over });
  it("lists replies to my comments alongside a review request", () => {
    const threads = [
      {
        isResolved: false,
        comments: {
          nodes: [
            { author: mine, createdAt: "2026-01-02T00:00:00Z" },
            { author: them, createdAt: "2026-01-03T00:00:00Z" },
          ],
        },
      },
    ];
    const c = classify(theirs({ requestedReviewers: [ME], threads }), ME);
    expect(c).toMatchObject({ reason: "Review requested" });
    expect(c?.also.map((f) => f.reason)).toEqual(["1 reply to your comments"]);
  });
  it("lists new commits after replies, and not on top of a re-review request", () => {
    const reviews = [{ author: mine, state: "COMMENTED" as const, submittedAt: "2026-01-02T00:00:00Z" }];
    const threads = [
      {
        isResolved: false,
        comments: {
          nodes: [
            { author: mine, createdAt: "2026-01-02T00:00:00Z" },
            { author: them, createdAt: "2026-01-03T00:00:00Z" },
          ],
        },
      },
    ];
    const base = { reviews, threads, lastCommitAt: "2026-01-04T00:00:00Z" };
    const c = classify(theirs(base), ME);
    expect(c).toMatchObject({ reason: "1 reply to your comments" });
    expect(c?.also.map((f) => f.reason)).toEqual(["New commits since your review"]);
    expect(classify(theirs({ ...base, requestedReviewers: [ME] }), ME)?.also.map((f) => f.reason)).toEqual([
      "1 reply to your comments",
    ]);
  });
  it("ignores PRs I am not involved in", () => {
    expect(classify(theirs(), ME)).toBeNull();
  });
  it("flags review request", () => {
    expect(classify(theirs({ requestedReviewers: [ME] }), ME)).toMatchObject({ bucket: "action", reason: "Review requested" });
  });
  it("dates a review request from when I was asked", () => {
    const requestedAt = { [ME]: "2026-01-05T00:00:00Z" };
    expect(classify(theirs({ requestedReviewers: [ME], requestedAt }), ME)?.since).toBe("2026-01-05T00:00:00Z");
  });
  it("flags re-review request", () => {
    const reviews = [{ author: mine, state: "COMMENTED" as const, submittedAt: "2026-01-02T00:00:00Z" }];
    expect(classify(theirs({ requestedReviewers: [ME], reviews }), ME)?.reason).toBe("Re-review requested");
  });
  it("flags author reply to my thread", () => {
    const threads = [
      {
        isResolved: false,
        comments: {
          nodes: [
            { author: mine, createdAt: "2026-01-02T00:00:00Z" },
            { author: them, createdAt: "2026-01-03T00:00:00Z" },
          ],
        },
      },
    ];
    expect(classify(theirs({ threads }), ME)?.reason).toBe("1 reply to your comments");
  });
  it("ignores replies to my thread made before I approved", () => {
    const threads = [
      {
        isResolved: false,
        comments: {
          nodes: [
            { author: mine, createdAt: "2026-01-02T00:00:00Z" },
            { author: them, createdAt: "2026-01-03T00:00:00Z" },
          ],
        },
      },
    ];
    const reviews = [{ author: mine, state: "APPROVED" as const, submittedAt: "2026-01-04T00:00:00Z" }];
    expect(classify(theirs({ threads, reviews }), ME)?.bucket).toBe("waiting");
  });
  it("flags new commits after my review", () => {
    const reviews = [{ author: mine, state: "COMMENTED" as const, submittedAt: "2026-01-02T00:00:00Z" }];
    expect(classify(theirs({ reviews, lastCommitAt: "2026-01-03T00:00:00Z" }), ME)?.reason).toBe("New commits since your review");
  });
  it("stays quiet on new commits after I approved", () => {
    const reviews = [{ author: mine, state: "APPROVED" as const, submittedAt: "2026-01-02T00:00:00Z" }];
    expect(classify(theirs({ reviews, lastCommitAt: "2026-01-03T00:00:00Z" }), ME)).toMatchObject({
      bucket: "waiting",
      reason: "You approved",
    });
  });
  it("stays quiet on replies to my threads after I approved", () => {
    const threads = [
      {
        isResolved: false,
        comments: {
          nodes: [
            { author: mine, createdAt: "2026-01-02T00:00:00Z" },
            { author: them, createdAt: "2026-01-05T00:00:00Z" },
          ],
        },
      },
    ];
    const reviews = [{ author: mine, state: "APPROVED" as const, submittedAt: "2026-01-03T00:00:00Z" }];
    expect(classify(theirs({ threads, reviews }), ME)).toMatchObject({ bucket: "waiting", reason: "You approved" });
  });
  it("brings an approved PR back when I'm re-requested", () => {
    const reviews = [{ author: mine, state: "APPROVED" as const, submittedAt: "2026-01-02T00:00:00Z" }];
    expect(
      classify(theirs({ reviews, requestedReviewers: [ME], lastCommitAt: "2026-01-03T00:00:00Z" }), ME)?.reason,
    ).toBe("Re-review requested");
  });
  it("still flags new commits when my approval was dismissed", () => {
    const reviews = [{ author: mine, state: "DISMISSED" as const, submittedAt: "2026-01-02T00:00:00Z" }];
    expect(classify(theirs({ reviews, lastCommitAt: "2026-01-03T00:00:00Z" }), ME)?.reason).toBe("New commits since your review");
  });
  it("flags new commits when my last verdict was changes requested after an approval", () => {
    const reviews = [
      { author: mine, state: "APPROVED" as const, submittedAt: "2026-01-02T00:00:00Z" },
      { author: mine, state: "CHANGES_REQUESTED" as const, submittedAt: "2026-01-03T00:00:00Z" },
    ];
    expect(classify(theirs({ reviews, lastCommitAt: "2026-01-04T00:00:00Z" }), ME)?.reason).toBe("New commits since your review");
  });
  it("waits on author when nothing new", () => {
    const reviews = [{ author: mine, state: "COMMENTED" as const, submittedAt: "2026-01-02T00:00:00Z" }];
    expect(classify(theirs({ reviews }), ME)?.bucket).toBe("waiting");
  });
});
