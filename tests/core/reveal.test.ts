import { describe, expect, it } from "vitest";
import { revealDecision, revealResult, UNAVAILABLE_TEXT } from "@/core/reveal";

describe("revealDecision", () => {
  it("fetches the answer after the third miss on a puzzle that is not today's", () => {
    expect(revealDecision({ isToday: false, triesLeft: 0, solved: false })).toBe("fetch");
  });

  it("fetches again from restored tries after a reload", () => {
    // A reload restores triesLeft 0 from /api/attempts; the decision is the same as after the miss.
    expect(revealDecision({ isToday: false, triesLeft: 0, solved: false })).toBe("fetch");
  });

  it("never fetches on today's puzzle and keeps it locked", () => {
    expect(revealDecision({ isToday: true, triesLeft: 0, solved: false })).toBe("today-locked");
  });

  it("does nothing while tries are left, or before the server has said", () => {
    expect(revealDecision({ isToday: false, triesLeft: 1, solved: false })).toBe("none");
    expect(revealDecision({ isToday: false, triesLeft: null, solved: false })).toBe("none");
  });

  it("does nothing for a solved puzzle", () => {
    expect(revealDecision({ isToday: false, triesLeft: 0, solved: true })).toBe("none");
    expect(revealDecision({ isToday: true, triesLeft: 0, solved: true })).toBe("none");
  });
});

describe("revealResult", () => {
  const body = { answer: { file: "a.ts", line: 3, type: "bug" }, explanation: "why", fix: "x();" };

  it("reveals on a 200", () => {
    expect(revealResult(200, body)).toEqual({ kind: "revealed", reveal: body });
  });

  it.each([403, 404, 400, 500])("is unavailable on a %i", (status) => {
    expect(revealResult(status, { error: "not_yet" })).toEqual({ kind: "unavailable" });
  });

  it("is unavailable when the fetch failed or the body is not an answer", () => {
    expect(revealResult(null, null)).toEqual({ kind: "unavailable" });
    expect(revealResult(200, { answer: null })).toEqual({ kind: "unavailable" });
    expect(revealResult(200, "nope")).toEqual({ kind: "unavailable" });
  });

  it("has the one text the board shows", () => {
    expect(UNAVAILABLE_TEXT).toBe("The answer is not available yet.");
  });
});
