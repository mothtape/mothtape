import { describe, expect, it } from "vitest";
import * as after from "./after/src/rates/client";
import * as fixed from "./fixed/src/rates/client";
import type { HttpResponse } from "./after/src/lib/http-client";

type GetRate = typeof after.getRate;

async function throttledOnce(getRate: GetRate) {
  // The provider throttles the first call and asks for a 2 second pause.
  const responses: HttpResponse[] = [
    { status: 429, headers: { "retry-after": "2" }, body: { error: "slow_down" } },
    { status: 200, headers: {}, body: { rate: 1.0842 } },
  ];
  const sleeps: number[] = [];
  const rate = await getRate(
    { base: "EUR", quote: "USD" },
    {
      http: { get: async () => responses.shift()! },
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      random: () => 0.5,
    },
  );
  return { rate, sleeps };
}

describe("005 retry backoff", () => {
  it("defect reproduces on after/", async () => {
    // Acceptance criterion 3: wait at least Retry-After (2 s) before the next attempt.
    const { rate, sleeps } = await throttledOnce(after.getRate);
    expect(rate).toBe(1.0842);
    expect(sleeps).toEqual([100]); // jittered 200 ms backoff; the 2 ms "floor" loses
  });

  it("fix resolves it on fixed/", async () => {
    const { rate, sleeps } = await throttledOnce(fixed.getRate);
    expect(rate).toBe(1.0842);
    expect(sleeps).toEqual([2000]);
  });
});
