import type { AuditLog } from "../lib/audit";
import type { Clock } from "../lib/clock";
import { httpError, type HttpResult } from "../lib/http";
import { redact } from "../lib/redact";
import type { TokenStore } from "./store";

export type TokenDeps = { store: TokenStore; audit: AuditLog; clock: Clock };

export function createToken(userId: string, deps: TokenDeps): HttpResult {
  const token = deps.store.issue(userId);
  deps.audit.record({
    actor: userId,
    action: "token.created",
    token: redact(token),
    at: deps.clock.now(),
  });
  return { status: 201, body: { token } };
}

export function rotateToken(userId: string, oldToken: string, deps: TokenDeps): HttpResult {
  if (deps.store.ownerOf(oldToken) !== userId) return httpError(404, "token_not_found");
  const token = deps.store.issue(userId);
  deps.store.revoke(oldToken);
  deps.audit.record({
    actor: userId,
    action: "token.rotated",
    token: redact(token),
    replaces: redact(oldToken),
    at: deps.clock.now(),
  });
  return { status: 201, body: { token } };
}

export function revokeToken(userId: string, token: string, deps: TokenDeps): HttpResult {
  if (deps.store.ownerOf(token) !== userId) return httpError(404, "token_not_found");
  deps.store.revoke(token);
  deps.audit.record({
    actor: userId,
    action: "token.revoked",
    token: redact(token),
    at: deps.clock.now(),
  });
  return { status: 204, body: {} };
}
