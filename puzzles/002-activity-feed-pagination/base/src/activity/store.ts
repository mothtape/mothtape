export type ActivityEvent = {
  id: string;
  userId: string;
  kind: "comment" | "like" | "follow";
  createdAt: number;
};

export type ActivityStore = {
  listForUser(userId: string): ActivityEvent[];
};

export function createMemoryStore(events: ActivityEvent[]): ActivityStore {
  return {
    listForUser(userId) {
      return events
        .filter((e) => e.userId === userId)
        .sort((a, b) => b.createdAt - a.createdAt);
    },
  };
}
