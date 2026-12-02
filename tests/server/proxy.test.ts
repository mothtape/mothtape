import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { proxy } = await import("@/proxy");
const { NextRequest } = await import("next/server");

const call = (qs: string) => proxy(new NextRequest(`http://localhost/play${qs}`));

describe("proxy for /play", () => {
  beforeEach(() => {
    process.env.MOTHTAPE_TODAY = "2026-12-01";
  });
  afterEach(() => {
    delete process.env.MOTHTAPE_TODAY;
  });

  it("answers 404 for a future, unknown or malformed puzzle id", () => {
    for (const qs of ["?puzzle=003", "?puzzle=999", "?puzzle=abc", "?puzzle=", "?puzzle=004&puzzle=005"]) {
      expect(call(qs).status, qs).toBe(404);
    }
  });

  it("lets today's puzzle, a practice puzzle and a bare /play through", () => {
    for (const qs of ["", "?puzzle=004", "?other=1"]) {
      expect(call(qs).status, qs).toBe(200);
    }
  });
});
