import { describe, expect, it } from "vitest";
import { parseUnifiedDiff } from "@/core/diff";
import {
  buildTrail,
  heroWindow,
  sampleReaders,
  toHeroRows,
  WINDOW_ROWS,
  type HeroRow,
} from "@/components/landing/trails";

const DIFF = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,6 +1,14 @@
 export function f(x: number) {
-  return x;
+  const y = x * 2;
+  const z = y + 1;
+  if (z > 10) {
+    return z;
+  }
+  const w = z - 3;
+  log("w", w);
+  return w;
 }

 export const LIMIT = 5;
 export const WINDOW = 60;
`;

const ROWS: HeroRow[] = toHeroRows(parseUnifiedDiff(DIFF)[0]!.lines);

describe("heroWindow", () => {
  it("keeps the target seven rows down when there is one", () => {
    expect(heroWindow(ROWS, 9)).toBe(2);
    expect(heroWindow(ROWS, 1)).toBe(0);
  });

  it("without a target, picks the window with the most added lines", () => {
    const start = heroWindow(ROWS, null);
    const added = ROWS.slice(start, start + WINDOW_ROWS).filter((r) => r.kind === "add").length;
    expect(added).toBe(8);
  });
});

describe("sample trails", () => {
  const window = ROWS.slice(0, WINDOW_ROWS);

  it("without an answer pin carry no tries and point at no line: they gather clear below the code", () => {
    for (const reader of sampleReaders(window, null)) {
      expect(reader.path.some((w) => w.k)).toBe(false);
      const trail = buildTrail(reader);
      expect(trail.tries).toEqual([]);
      // the last row ends at window.length; the paths stop more than half a row under it
      expect(trail.pts.at(-1)!.r).toBeGreaterThanOrEqual(window.length + 0.5);
    }
  });

  it("with a pin, every reader ends with one right try on the target and misses only real lines", () => {
    const target = 5;
    for (const reader of sampleReaders(window, target)) {
      const tries = buildTrail(reader).tries;
      expect(tries.length).toBeGreaterThan(0);
      expect(tries.length).toBeLessThanOrEqual(3);
      expect(tries.filter((x) => x.ok)).toHaveLength(1);
      expect(tries.at(-1)).toMatchObject({ ok: true });
      expect(Math.floor(tries.at(-1)!.r)).toBe(target);
      for (const miss of tries.filter((x) => !x.ok)) {
        const row = window[Math.floor(miss.r)]!;
        expect(Math.floor(miss.r)).not.toBe(target);
        expect(["add", "ctx"]).toContain(row.kind);
        expect(row.text.trim()).not.toBe("");
      }
    }
  });

  it("is deterministic", () => {
    const a = sampleReaders(window, 5).map(buildTrail);
    const b = sampleReaders(window, 5).map(buildTrail);
    expect(a).toEqual(b);
  });
});
