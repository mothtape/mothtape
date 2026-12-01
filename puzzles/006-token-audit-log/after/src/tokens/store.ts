export type TokenStore = {
  /** Issues a fresh API token for the user and returns its secret value. */
  issue(userId: string): string;
  ownerOf(token: string): string | undefined;
  revoke(token: string): void;
};
