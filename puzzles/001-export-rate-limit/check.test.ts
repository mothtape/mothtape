import { describe, expect, it } from "vitest";
import * as after from "./after/src/export/handler";
import * as fixed from "./fixed/src/export/handler";

type Handler = typeof after.handleExport;

function officeScenario(handleExport: Handler) {
  let t = 1_000_000;
  const deps = {
    clock: { now: () => t },
    startExport: (userId: string) => `job-${userId}-${t}`,
    recent: new Map<string, number[]>(),
  };
  // Ana exports five times from the shared office IP.
  for (let i = 0; i < 5; i++) {
    t += 1000;
    handleExport({ userId: "ana", ip: "203.0.113.7", format: "csv" }, deps);
  }
  // Ben, at the next desk, starts his first export of the day.
  t += 1000;
  return handleExport({ userId: "ben", ip: "203.0.113.7", format: "csv" }, deps);
}

describe("001 export rate limit", () => {
  it("defect reproduces on after/", () => {
    // Acceptance criterion 3: two users behind the same IP must not share a budget.
    expect(officeScenario(after.handleExport).status).toBe(429);
  });

  it("fix resolves it on fixed/", () => {
    expect(officeScenario(fixed.handleExport).status).toBe(202);
  });
});
