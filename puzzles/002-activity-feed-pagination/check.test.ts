import { describe, expect, it } from "vitest";
import * as after from "./after/src/activity/handler";
import * as afterStore from "./after/src/activity/store";
import * as fixed from "./fixed/src/activity/handler";
import * as fixedStore from "./fixed/src/activity/store";

type Handler = typeof after.handleActivityFeed;
type MakeStore = typeof afterStore.createMemoryStore;

function firstPageIds(handleActivityFeed: Handler, createMemoryStore: MakeStore): string[] {
  // Ana has 25 events; evt-25 is the newest.
  const events = Array.from({ length: 25 }, (_, i) => ({
    id: `evt-${i + 1}`,
    userId: "ana",
    kind: "like" as const,
    createdAt: 1_000_000 + i * 60_000,
  }));
  const res = handleActivityFeed(
    { userId: "ana", query: new URLSearchParams() },
    createMemoryStore(events),
  );
  expect(res.status).toBe(200);
  const items = res.body.items as { id: string }[];
  return items.map((e) => e.id);
}

const NEWEST_TWENTY = Array.from({ length: 20 }, (_, i) => `evt-${25 - i}`);

describe("002 activity feed pagination", () => {
  it("defect reproduces on after/", () => {
    // Acceptance criteria 1 and 2: page 1 (the default) must be the 20 newest events.
    const ids = firstPageIds(after.handleActivityFeed, afterStore.createMemoryStore);
    expect(ids).not.toContain("evt-25");
    expect(ids).toEqual(["evt-5", "evt-4", "evt-3", "evt-2", "evt-1"]);
  });

  it("fix resolves it on fixed/", () => {
    expect(firstPageIds(fixed.handleActivityFeed, fixedStore.createMemoryStore)).toEqual(NEWEST_TWENTY);
  });
});
