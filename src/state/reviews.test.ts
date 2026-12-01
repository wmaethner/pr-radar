import { describe, expect, it } from "vitest";
import type { PullRequest, Review, ReviewDecision } from "../github/types";
import { otherReviews, reviewChip } from "./reviews";

const review = (login: string, state: Review["state"], day = 1, isBot = false): Review => ({
  author: { login, isBot },
  state,
  submittedAt: `2026-01-0${day}T00:00:00Z`,
});

const pr = (reviews: Review[], reviewDecision: ReviewDecision = "APPROVED"): PullRequest =>
  ({ author: { login: "author" }, reviews, reviewDecision }) as PullRequest;

describe("otherReviews", () => {
  it("leaves out me, the author and unsubmitted reviews", () => {
    const reviews = [review("me", "APPROVED"), review("author", "COMMENTED"), review("ann", "PENDING")];
    expect(otherReviews(pr(reviews), "me")).toEqual([]);
  });
  it("takes each person's latest verdict, which later comments don't replace", () => {
    const reviews = [
      review("ann", "APPROVED", 2),
      review("ann", "CHANGES_REQUESTED", 1),
      review("ann", "COMMENTED", 3),
    ];
    expect(otherReviews(pr(reviews), "me")).toEqual([{ name: "ann", verdict: "approved" }]);
  });
  it("ignores a dismissed verdict but keeps that person's comments", () => {
    expect(otherReviews(pr([review("ann", "DISMISSED")]), "me")).toEqual([]);
    const commented = [review("ann", "COMMENTED", 1), review("ann", "DISMISSED", 2)];
    expect(otherReviews(pr(commented), "me")).toEqual([{ name: "ann", verdict: "commented" }]);
  });
  it("ignores bot comments but not bot verdicts", () => {
    const reviews = [review("copilot", "COMMENTED", 1, true), review("gate", "APPROVED", 1, true)];
    expect(otherReviews(pr(reviews), "me")).toEqual([{ name: "gate", verdict: "approved" }]);
  });
  it("prefers a display name", () => {
    const named: Review = { author: { login: "id-1", name: "Ann Lee" }, state: "APPROVED", submittedAt: null };
    expect(otherReviews(pr([named]), "me")).toEqual([{ name: "Ann Lee", verdict: "approved" }]);
  });
});

describe("reviewChip", () => {
  it("is null when nobody else has reviewed", () => {
    expect(reviewChip(pr([review("me", "COMMENTED")]), "me")).toBeNull();
  });
  it("shows an approval that is enough, or that no rule asks for", () => {
    const reviews = [review("ann", "APPROVED")];
    expect(reviewChip(pr(reviews), "me")).toMatchObject({ text: "Approved by ann", tone: "ok" });
    expect(reviewChip(pr(reviews, null), "me")).toMatchObject({ text: "Approved by ann", tone: "ok" });
  });
  it("says when more approvals are needed", () => {
    expect(reviewChip(pr([review("ann", "APPROVED")], "REVIEW_REQUIRED"), "me")).toMatchObject({
      text: "Approved by ann · more needed",
      tone: "partial",
    });
  });
  it("doesn't call a PR covered while changes are still requested", () => {
    expect(reviewChip(pr([review("ann", "APPROVED")], "CHANGES_REQUESTED"), "me")?.tone).toBe("plain");
  });
  it("puts change requests over approvals and lists everyone in the title", () => {
    const reviews = [review("ann", "APPROVED"), review("bo", "CHANGES_REQUESTED"), review("cy", "COMMENTED")];
    expect(reviewChip(pr(reviews, "CHANGES_REQUESTED"), "me")).toEqual({
      text: "Changes requested by bo",
      tone: "changes",
      title: "ann approved\nbo requested changes\ncy commented",
    });
  });
  it("counts the others who share the standing", () => {
    const reviews = [review("ann", "COMMENTED"), review("bo", "COMMENTED")];
    expect(reviewChip(pr(reviews, "REVIEW_REQUIRED"), "me")).toMatchObject({ text: "Commented: ann +1", tone: "plain" });
  });
});
