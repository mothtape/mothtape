import type { HttpResult } from "../lib/http";
import type { ActivityStore } from "./store";

export type FeedRequest = { userId: string; query: URLSearchParams };

export function handleActivityFeed(req: FeedRequest, store: ActivityStore): HttpResult {
  const items = store.listForUser(req.userId);
  return { status: 200, body: { items } };
}
