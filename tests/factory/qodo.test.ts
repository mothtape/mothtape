import { describe, expect, it } from "vitest";
import { normalizeFindings, toSeverity } from "../../factory/lib/qodo";

describe("toSeverity", () => {
  it("maps every Qodo severity vocabulary onto high/medium/low", () => {
    expect(toSeverity("High")).toBe("high");
    expect(toSeverity("action_required")).toBe("high");
    expect(toSeverity("remediation_recommended")).toBe("medium");
    expect(toSeverity("Warning")).toBe("medium");
    expect(toSeverity("informational")).toBe("low");
    expect(toSeverity(1)).toBe("low");
  });

  it("treats an unreadable severity as high, so it can never slip through the gate", () => {
    expect(toSeverity(undefined)).toBe("high");
    expect(toSeverity("???")).toBe("high");
  });
});

describe("normalizeFindings", () => {
  it("finds findings nested anywhere in the payload", () => {
    const payload = {
      review: {
        findings: [
          { id: "q1", title: "Missing per-user key", severity: "action_required", type: "Requirement gap", location: { file: "src/a.ts", line: 17 } },
          { id: "q2", summary: "Prefer const", severity: "informational", category: "Rule violation", status: "dismissed" },
        ],
      },
    };
    expect(normalizeFindings(payload)).toEqual([
      { id: "q1", title: "Missing per-user key", severity: "high", kind: "requirement", file: "src/a.ts", line: 17, status: "open" },
      { id: "q2", title: "Prefer const", severity: "low", kind: "rule", file: undefined, line: undefined, status: "dismissed" },
    ]);
  });

  it("returns nothing for an empty review", () => {
    expect(normalizeFindings({ findings: [] })).toEqual([]);
  });
});
