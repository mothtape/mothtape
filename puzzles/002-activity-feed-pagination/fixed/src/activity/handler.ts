import { httpError, type HttpResult } from "../lib/http";
import type { ActivityStore } from "./store";

export type FeedRequest = { userId: string; query: URLSearchParams };

const PAGE_SIZE = 20;

export function handleActivityFeed(req: FeedRequest, store: ActivityStore): HttpResult {
  const page = parsePage(req.query.get("page"));
  if (page === null) return httpError(400, "invalid_page");

  const total = store.countForUser(req.userId);
  const items = store.listForUser(req.userId, {
    offset: (page - 1) * PAGE_SIZE,
    limit: PAGE_SIZE,
  });
  return {
    status: 200,
    body: { items, page, totalPages: Math.ceil(total / PAGE_SIZE) },
  };
}

function parsePage(raw: string | null): number | null {
  if (raw === null) return 1;
  const page = Number(raw);
  return Number.isInteger(page) && page >= 1 ? page : null;
}
