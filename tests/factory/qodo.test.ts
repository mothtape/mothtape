import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeFindings, reviewSessionOf, toSeverity, toStatus } from "../../factory/lib/qodo";

/** A real `qodo read pr-review-session findings --json` payload (PR #1 of this repo). */
const REAL = JSON.parse(readFileSync(resolve(import.meta.dirname, "fixtures", "pr-findings.json"), "utf8"));

describe("toSeverity", () => {
  it("maps every Qodo severity vocabulary onto high/medium/low", () => {
    expect(toSeverity("action_required")).toBe("high");
    expect(toSeverity("remediation_recommended")).toBe("medium");
    expect(toSeverity("informational")).toBe("low");
    expect(toSeverity("High")).toBe("high");
    expect(toSeverity("Warning")).toBe("medium");
  });

  it("treats an unreadable severity as high, so it can never slip through the gate", () => {
    expect(toSeverity(undefined)).toBe("high");
    expect(toSeverity("???")).toBe("high");
  });
});

describe("toStatus", () => {
  it("open states need attention, closed states do not", () => {
    for (const s of ["pending", "partial_implementation", "not_implemented", "focus_areas_edited"]) {
      expect(toStatus(s)).toBe("open");
    }
    expect(toStatus("full_implementation")).toBe("resolved");
    expect(toStatus("dismissed")).toBe("dismissed");
    expect(toStatus("detected_after_merge")).toBe("outdated");
    expect(toStatus("outdated")).toBe("outdated");
  });
});

describe("normalizeFindings on a real Qodo payload", () => {
  it("reads both findings with severity, location and state", () => {
    expect(normalizeFindings(REAL)).toEqual([
      {
        id: "b6cd4d6f-d8a2-4ba5-92a0-99494383b819",
        title: "Anyone can get today's answer by guessing without limit",
        severity: "medium",
        kind: "bug",
        file: "src/app/api/guess/route.ts",
        line: 23,
        status: "open",
      },
      {
        id: "cecbc5ea-7504-4d02-b98d-079bdba462fb",
        title: "Missed answers do not unlock tomorrow",
        severity: "medium",
        kind: "bug",
        file: "src/components/GuessBoard.tsx",
        line: 152,
        status: "open",
      },
    ]);
  });

  it("infers a rule violation from a rule citation", () => {
    const f = normalizeFindings({
      findings: [{ id: "r", title: "x", action_level: "informational", evidence: { citations: [{ source_type: "rule" }] } }],
    });
    expect(f[0]?.kind).toBe("rule");
  });

  it("returns nothing for an empty review", () => {
    expect(normalizeFindings({ findings: [] })).toEqual([]);
  });
});

describe("reviewSessionOf", () => {
  it("reports the commit the review covered", () => {
    expect(reviewSessionOf(REAL)).toEqual({
      reviewedSha: "dd81890c1dbc043d393debdae879f447aaeed01f",
      complete: true,
      status: "completed",
    });
  });

  it("no review yet", () => {
    expect(reviewSessionOf({ review_session: null })).toEqual({ reviewedSha: null, complete: false, status: null });
  });
});
