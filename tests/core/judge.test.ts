import { describe, expect, it } from "vitest";
import { parseUnifiedDiff } from "@/core/diff";
import { judgeGuess } from "@/core/judge";
import type { Answer } from "@/core/puzzle";

const DIFF = parseUnifiedDiff(`--- a/src/page.ts
+++ b/src/page.ts
@@ -1,3 +1,4 @@
 export function page<T>(items: T[], n: number, size: number) {
-  return items.slice(n * size, size);
+  const start = (n - 1) * size;
+  return items.slice(start, start + size + 1);
 }
`);

const ANSWER: Answer = {
  file: "src/page.ts",
  line: 3,
  type: "bug",
  explanation: "slice end is exclusive; +1 returns one extra item",
  fix: "return items.slice(start, start + size);",
  accept: [{ file: "src/page.ts", line: 2 }],
};

const guess = (line: number, type: Answer["type"], file = "src/page.ts") => ({
  puzzleId: "002",
  file,
  line,
  type,
});

describe("judgeGuess", () => {
  it("solves on the answer line with the right type", () => {
    expect(judgeGuess(ANSWER, guess(3, "bug"), DIFF)).toEqual({ lineHit: true, typeHit: true, solved: true });
  });

  it("counts an accepted alternative line as a hit", () => {
    expect(judgeGuess(ANSWER, guess(2, "bug"), DIFF)).toEqual({ lineHit: true, typeHit: true, solved: true });
  });

  it("right line, wrong type is not solved", () => {
    expect(judgeGuess(ANSWER, guess(3, "rule"), DIFF)).toEqual({ lineHit: true, typeHit: false, solved: false });
  });

  it("wrong line, right type is not solved and does not leak the type", () => {
    expect(judgeGuess(ANSWER, guess(1, "bug"), DIFF)).toEqual({ lineHit: false, typeHit: false, solved: false });
  });

  it("rejects a line that is not on the new side of the diff", () => {
    expect(judgeGuess(ANSWER, guess(9, "bug"), DIFF)).toEqual({ error: "invalid_line" });
  });

  it("rejects a file that is not in the diff", () => {
    expect(judgeGuess(ANSWER, guess(3, "bug", "src/other.ts"), DIFF)).toEqual({ error: "invalid_line" });
  });
});
