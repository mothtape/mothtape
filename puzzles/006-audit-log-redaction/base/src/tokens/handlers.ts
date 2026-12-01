import { httpError, type HttpResult } from "../lib/http";
import type { TokenStore } from "./store";

export type TokenDeps = { store: TokenStore };

export function createToken(userId: string, deps: TokenDeps): HttpResult {
  const token = deps.store.issue(userId);
  return { status: 201, body: { token } };
}

export function rotateToken(userId: string, oldToken: string, deps: TokenDeps): HttpResult {
  if (deps.store.ownerOf(oldToken) !== userId) return httpError(404, "token_not_found");
  const token = deps.store.issue(userId);
  deps.store.revoke(oldToken);
  return { status: 201, body: { token } };
}

export function revokeToken(userId: string, token: string, deps: TokenDeps): HttpResult {
  if (deps.store.ownerOf(token) !== userId) return httpError(404, "token_not_found");
  deps.store.revoke(token);
  return { status: 204, body: {} };
}
