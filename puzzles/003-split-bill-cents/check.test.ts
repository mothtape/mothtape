import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as after from "./after/src/bill/split";
import * as fixed from "./fixed/src/bill/split";

const AMOUNT = /\b(subtotal|service|withTip|tip|shares|owes)\b/;

/**
 * R1 as a mechanical check: outside lib/money, no line may multiply or divide
 * an amount. Imports and comments are skipped (their slashes are not math).
 */
function floatMathOnAmounts(tree: "after" | "fixed"): string[] {
  const offenders: string[] = [];
  for (const file of ["split.ts", "handler.ts"]) {
    const source = readFileSync(join(import.meta.dirname, tree, "src", "bill", file), "utf8");
    source.split("\n").forEach((line, i) => {
      const code = line.trim();
      if (/^(import\b|\/\/|\/\*|\*)/.test(code)) return;
      if (/[*/]/.test(code) && AMOUNT.test(code)) offenders.push(`${file}:${i + 1}`);
    });
  }
  return offenders;
}

// 15% on a $13.50 bill is exactly 202.5 cents of tip, which rounds half up to 203.
const DINER = [{ name: "ana" }];
const EXPECTED_TOTAL = 1350 + 203;

describe("003 split bill in cents", () => {
  it("defect reproduces on after/", () => {
    expect(floatMathOnAmounts("after")).toEqual(["split.ts:18"]);
    // Why the rule exists: 1350 * 1.15 is 1552.4999999999998 in floating point.
    expect(after.splitBill(1350, DINER, 15)[0]!.owes).toBe(EXPECTED_TOTAL - 1);
  });

  it("fix resolves it on fixed/", () => {
    expect(floatMathOnAmounts("fixed")).toEqual([]);
    expect(fixed.splitBill(1350, DINER, 15)[0]!.owes).toBe(EXPECTED_TOTAL);
  });
});
