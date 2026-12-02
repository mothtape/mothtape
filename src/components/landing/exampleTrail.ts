/*
 * The worked example the landing sections use: practice puzzle 004 (PR #431, "Expire team
 * invitations after 7 days"), src/invites/invites.ts, new lines 42..61, and a hand-placed SAMPLE
 * reading path over it. The rows are the puzzle's real diff; the path is not a player's.
 */
import { buildTrail, type HeroRow, type Reader } from "./trails";

export const EXAMPLE_PR = 431;
export const EXAMPLE_LINE = 57;

export const EXAMPLE_ROWS: HeroRow[] = [
  { kind: "hunk", no: null, text: "@@ -35,8 +42,10 @@" },
  { kind: "ctx", no: 42, text: '  if (!invite) return httpError(404, "invite_not_found");' },
  { kind: "ctx", no: 43, text: '  if (invite.acceptedAt !== null) return httpError(409, "invite_already_used");' },
  { kind: "ctx", no: 44, text: "" },
  { kind: "del", no: 38, text: "  deps.sendEmail(invite.email, invite.token);" },
  { kind: "del", no: 39, text: "  return { status: 202, body: {} };" },
  { kind: "add", no: 45, text: "  const expiresAt = deps.clock.now() + INVITE_TTL_MS;" },
  { kind: "add", no: 46, text: "  invite.expiresAt = expiresAt;" },
  { kind: "add", no: 47, text: "  deps.sendEmail(invite.email, invite.token, expiresAt);" },
  { kind: "add", no: 48, text: "  return { status: 202, body: { expiresAt } };" },
  { kind: "ctx", no: 49, text: "}" },
  { kind: "ctx", no: 50, text: "" },
  { kind: "ctx", no: 51, text: "export function acceptInvite(token: string, deps: InviteDeps): HttpResult {" },
  { kind: "hunk", no: null, text: "@@ -44,7 +53,12 @@" },
  { kind: "ctx", no: 53, text: '  if (!invite) return httpError(404, "invite_not_found");' },
  { kind: "ctx", no: 54, text: '  if (invite.acceptedAt !== null) return httpError(409, "invite_already_used");' },
  { kind: "ctx", no: 55, text: "" },
  { kind: "del", no: 47, text: "  invite.acceptedAt = deps.clock.now();" },
  { kind: "add", no: 56, text: "  const now = deps.clock.now();" },
  { kind: "add", no: 57, text: "  if (invite.expiresAt !== undefined && now >= invite.expiresAt) {" },
  { kind: "add", no: 58, text: '    return httpError(410, "invite_expired");' },
  { kind: "add", no: 59, text: "  }" },
  { kind: "add", no: 60, text: "" },
  { kind: "add", no: 61, text: "  invite.acceptedAt = now;" },
];

/** Index of new line 57 in EXAMPLE_ROWS. */
export const EXAMPLE_ROW = 19;

const SAMPLE_1: Reader = {
  name: "Sample 1",
  seed: 17,
  path: [
    { r: -1.2, c: 22 },
    { r: 1.5, c: 4, d: 500, s: 30 },
    { r: 2.5, c: 6, d: 400, s: 40 },
    { r: 6.5, c: 6, d: 900, s: 30 },
    { r: 7.5, c: 4, d: 2600, s: 16 },
    { r: 12.5, c: 16, d: 900, s: 28 },
    { r: 17.5, c: 6, d: 700 },
    { r: 19.5, c: 6, d: 600, s: 22 },
    { r: 20.5, c: 22, d: 2800, k: "w" },
    { r: 15.6, c: 80, d: 2400 },
    { r: 19.5, c: 20, d: 500, s: 14 },
    { r: 19.5, c: 37, d: 2700, k: "r" },
  ],
};

export const EXAMPLE_TRAIL = buildTrail(SAMPLE_1);

/** "2 tries, 38s": computed from the sample path, not measured. */
export const EXAMPLE_STAT = {
  tries: EXAMPLE_TRAIL.tries.length,
  seconds: Math.round(EXAMPLE_TRAIL.rightAt / 1000),
};
