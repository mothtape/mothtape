import { describe, expect, it } from "vitest";
import * as after from "./after/src/invites/invites";
import * as fixed from "./fixed/src/invites/invites";

type Module = typeof after;

const DAY_MS = 24 * 60 * 60 * 1000;

function acceptLegacyInvite({ acceptInvite }: Module) {
  const sentAt = 1_700_000_000_000;
  let t = sentAt;
  const members: string[] = [];
  const deps = {
    clock: { now: () => t },
    invites: new Map<string, after.Invite>(),
    newToken: () => "unused",
    sendEmail: () => {},
    addMember: (_teamId: string, email: string) => {
      members.push(email);
    },
  };
  // An invitation sent before this release: it has no expiresAt.
  deps.invites.set("inv-old", {
    token: "inv-old",
    teamId: "team-1",
    email: "old-friend@example.com",
    createdAt: sentAt,
    acceptedAt: null,
  });
  // Someone digs the link out of a chat thread a month later.
  t = sentAt + 30 * DAY_MS;
  return { res: acceptInvite("inv-old", deps), members };
}

describe("004 invite expiry", () => {
  it("defect reproduces on after/", () => {
    // Acceptance criterion 3: invitations sent before this release must expire too.
    const { res, members } = acceptLegacyInvite(after);
    expect(res.status).toBe(200);
    expect(members).toEqual(["old-friend@example.com"]);
  });

  it("fix resolves it on fixed/", () => {
    const { res, members } = acceptLegacyInvite(fixed);
    expect(res.status).toBe(410);
    expect(res.body).toEqual({ error: "invite_expired" });
    expect(members).toEqual([]);
  });
});
