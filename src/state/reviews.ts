import type { Actor, PullRequest, Review } from "../github/types";

export type Verdict = "changes" | "approved" | "commented";

export interface OtherReview {
  name: string;
  verdict: Verdict;
}

/** Where one person stands: their latest approval or change request, else that they commented. */
function verdictOf(reviews: Review[]): Verdict | null {
  const latest = reviews
    .filter((r) => r.state !== "COMMENTED")
    .sort((a, b) => (a.submittedAt ?? "").localeCompare(b.submittedAt ?? ""))
    .at(-1)?.state;
  if (latest === "APPROVED") return "approved";
  if (latest === "CHANGES_REQUESTED") return "changes";
  // A dismissed verdict no longer counts, but any comments they left still do.
  // Bots (e.g. Copilot) commenting says nothing about whether a person has it covered.
  return reviews.some((r) => r.state === "COMMENTED" && !r.author?.isBot) ? "commented" : null;
}

/** The standing of everyone who reviewed, other than `me` and the PR's author. */
export function otherReviews(pr: PullRequest, me: string): OtherReview[] {
  const byPerson = new Map<string, { author: Actor; reviews: Review[] }>();
  for (const r of pr.reviews) {
    const { author } = r;
    if (!author || author.login === me || author.login === pr.author?.login || r.state === "PENDING") continue;
    const person = byPerson.get(author.login) ?? { author, reviews: [] };
    person.reviews.push(r);
    byPerson.set(author.login, person);
  }
  return [...byPerson.values()].flatMap(({ author, reviews }) => {
    const verdict = verdictOf(reviews);
    return verdict ? [{ name: author.name ?? author.login, verdict }] : [];
  });
}

export interface ReviewChip {
  text: string;
  /** changes: someone asked for changes; ok: approved; partial: approved, but not enough yet; plain: informative. */
  tone: "changes" | "ok" | "partial" | "plain";
  /** Everyone's standing, one per line. */
  title: string;
}

const PHRASES: Record<Verdict, string> = {
  changes: "requested changes",
  approved: "approved",
  commented: "commented",
};

/**
 * The label saying what other people's reviews amount to, or null when nobody else has reviewed.
 * The strongest standing wins: changes requested, then approved, then commented. Pure:
 * `classify` doesn't use it, this only annotates what it decided.
 */
export function reviewChip(pr: PullRequest, me: string): ReviewChip | null {
  const others = otherReviews(pr, me);
  if (others.length === 0) return null;
  const title = others.map((o) => `${o.name} ${PHRASES[o.verdict]}`).join("\n");
  const named = (verdict: Verdict) => {
    const [first, ...rest] = others.filter((o) => o.verdict === verdict);
    return first && `${first.name}${rest.length > 0 ? ` +${rest.length}` : ""}`;
  };

  const changes = named("changes");
  if (changes) return { text: `Changes requested by ${changes}`, tone: "changes", title };
  const approved = named("approved");
  if (approved) {
    const text = `Approved by ${approved}`;
    if (pr.reviewDecision === "REVIEW_REQUIRED") return { text: `${text} · more needed`, tone: "partial", title };
    // My own change request can still be blocking a PR that others approved.
    return { text, tone: pr.reviewDecision === "CHANGES_REQUESTED" ? "plain" : "ok", title };
  }
  return { text: `Commented: ${named("commented")}`, tone: "plain", title };
}
