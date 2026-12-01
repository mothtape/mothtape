import type { Clock } from "../lib/clock";
import { httpError, type HttpResult } from "../lib/http";

export type Invite = {
  token: string;
  teamId: string;
  email: string;
  createdAt: number;
  acceptedAt: number | null;
};

export type InviteDeps = {
  clock: Clock;
  invites: Map<string, Invite>;
  newToken: () => string;
  sendEmail: (to: string, token: string) => void;
  addMember: (teamId: string, email: string) => void;
};

export function createInvite(teamId: string, email: string, deps: InviteDeps): Invite {
  const invite: Invite = {
    token: deps.newToken(),
    teamId,
    email,
    createdAt: deps.clock.now(),
    acceptedAt: null,
  };
  deps.invites.set(invite.token, invite);
  deps.sendEmail(email, invite.token);
  return invite;
}

export function resendInvite(token: string, deps: InviteDeps): HttpResult {
  const invite = deps.invites.get(token);
  if (!invite) return httpError(404, "invite_not_found");
  if (invite.acceptedAt !== null) return httpError(409, "invite_already_used");

  deps.sendEmail(invite.email, invite.token);
  return { status: 202, body: {} };
}

export function acceptInvite(token: string, deps: InviteDeps): HttpResult {
  const invite = deps.invites.get(token);
  if (!invite) return httpError(404, "invite_not_found");
  if (invite.acceptedAt !== null) return httpError(409, "invite_already_used");

  invite.acceptedAt = deps.clock.now();
  deps.addMember(invite.teamId, invite.email);
  return { status: 200, body: { teamId: invite.teamId } };
}
