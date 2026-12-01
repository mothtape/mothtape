export type ActivityEvent = {
  id: string;
  userId: string;
  kind: "comment" | "like" | "follow";
  createdAt: number;
};

export type PageQuery = { offset: number; limit: number };

export type ActivityStore = {
  listForUser(userId: string, query: PageQuery): ActivityEvent[];
  countForUser(userId: string): number;
};

export function createMemoryStore(events: ActivityEvent[]): ActivityStore {
  const forUser = (userId: string) => events.filter((e) => e.userId === userId);
  return {
    listForUser(userId, { offset, limit }) {
      return forUser(userId)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(offset, offset + limit);
    },
    countForUser(userId) {
      return forUser(userId).length;
    },
  };
}
