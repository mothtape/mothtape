import type { Clock } from "../lib/clock";
import { httpError, type HttpResult } from "../lib/http";

export type Invite = {
  token: string;
  teamId: string;
  email: string;
  createdAt: number;
  /** Not set on invitations sent before expiry shipped. */
  expiresAt?: number;
  acceptedAt: number | null;
};

export type InviteDeps = {
  clock: Clock;
  invites: Map<string, Invite>;
  newToken: () => string;
  sendEmail: (to: string, token: string, expiresAt: number) => void;
  addMember: (teamId: string, email: string) => void;
};

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function createInvite(teamId: string, email: string, deps: InviteDeps): Invite {
  const now = deps.clock.now();
  const expiresAt = now + INVITE_TTL_MS;
  const invite: Invite = {
    token: deps.newToken(),
    teamId,
    email,
    createdAt: now,
    expiresAt,
    acceptedAt: null,
  };
  deps.invites.set(invite.token, invite);
  deps.sendEmail(email, invite.token, expiresAt);
  return invite;
}

export function resendInvite(token: string, deps: InviteDeps): HttpResult {
  const invite = deps.invites.get(token);
  if (!invite) return httpError(404, "invite_not_found");
  if (invite.acceptedAt !== null) return httpError(409, "invite_already_used");

  const expiresAt = deps.clock.now() + INVITE_TTL_MS;
  invite.expiresAt = expiresAt;
  deps.sendEmail(invite.email, invite.token, expiresAt);
  return { status: 202, body: { expiresAt } };
}

export function acceptInvite(token: string, deps: InviteDeps): HttpResult {
  const invite = deps.invites.get(token);
  if (!invite) return httpError(404, "invite_not_found");
  if (invite.acceptedAt !== null) return httpError(409, "invite_already_used");

  const now = deps.clock.now();
  if (now >= (invite.expiresAt ?? invite.createdAt + INVITE_TTL_MS)) {
    return httpError(410, "invite_expired");
  }

  invite.acceptedAt = now;
  deps.addMember(invite.teamId, invite.email);
  return { status: 200, body: { teamId: invite.teamId } };
}
