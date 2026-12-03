import type { Finding, Tone } from "../github/types";

const RANK: Record<Tone, number> = { blocking: 0, turn: 1, caution: 2, positive: 3, neutral: 4 };

/** The most severe tone among the findings (blocking > turn > caution > positive > neutral); neutral when empty. */
export function worstTone(findings: Pick<Finding, "tone">[]): Tone {
  return findings.reduce<Tone>((worst, f) => (RANK[f.tone] < RANK[worst] ? f.tone : worst), "neutral");
}

/** The findings most severe first; ties keep classify's order of importance. */
export function bySeverity<T extends Pick<Finding, "tone">>(findings: T[]): T[] {
  return [...findings].sort((a, b) => RANK[a.tone] - RANK[b.tone]);
}
