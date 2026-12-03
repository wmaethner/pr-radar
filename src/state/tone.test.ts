import { describe, expect, it } from "vitest";
import { bySeverity, worstTone } from "./tone";

describe("worstTone", () => {
  it("is neutral with nothing to go on", () => {
    expect(worstTone([])).toBe("neutral");
  });
  it("picks the most severe, whatever the order", () => {
    expect(worstTone([{ tone: "positive" }, { tone: "caution" }])).toBe("caution");
    expect(worstTone([{ tone: "turn" }, { tone: "blocking" }, { tone: "positive" }])).toBe("blocking");
    expect(worstTone([{ tone: "neutral" }, { tone: "turn" }])).toBe("turn");
  });
});

describe("bySeverity", () => {
  it("puts the most severe first and keeps the given order among equals", () => {
    const found = [
      { tone: "turn" as const, reason: "threads" },
      { tone: "blocking" as const, reason: "changes" },
      { tone: "turn" as const, reason: "comment" },
      { tone: "positive" as const, reason: "approved" },
    ];
    expect(bySeverity(found).map((f) => f.reason)).toEqual(["changes", "threads", "comment", "approved"]);
  });
});
