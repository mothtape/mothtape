import { describe, expect, it } from "vitest";
import * as after from "./after/src/tokens/handlers";
import * as fixed from "./fixed/src/tokens/handlers";
import type { AuditEntry } from "./after/src/lib/audit";

type Module = typeof after;

/** Runs a token's whole lifecycle and returns every secret issued plus the audit trail. */
function lifecycle({ createToken, rotateToken, revokeToken }: Module) {
  let t = 1_700_000_000_000;
  let next = 0;
  const owners = new Map<string, string>();
  const entries: AuditEntry[] = [];
  const deps = {
    clock: { now: () => (t += 1000) },
    audit: { record: (entry: AuditEntry) => entries.push(entry) },
    store: {
      issue: (userId: string) => {
        const token = `mt_live_${(++next).toString(16).padStart(24, "a")}`;
        owners.set(token, userId);
        return token;
      },
      ownerOf: (token: string) => owners.get(token),
      revoke: (token: string) => {
        owners.delete(token);
      },
    },
  };
  const first = createToken("ana", deps).body.token as string;
  const second = rotateToken("ana", first, deps).body.token as string;
  expect(revokeToken("ana", second, deps).status).toBe(204);
  return { secrets: [first, second], entries };
}

/** R1 as a mechanical check: no full secret may appear anywhere in the audit trail. */
function leakedSecrets(mod: Module): string[] {
  const { secrets, entries } = lifecycle(mod);
  const trail = JSON.stringify(entries);
  return secrets.filter((secret) => trail.includes(secret));
}

describe("006 audit log redaction", () => {
  it("defect reproduces on after/", () => {
    // The rotated-in token (the live one) is written to the audit log in full.
    const { secrets } = lifecycle(after);
    expect(leakedSecrets(after)).toEqual([secrets[1]]);
  });

  it("fix resolves it on fixed/", () => {
    expect(leakedSecrets(fixed)).toEqual([]);
    const { entries } = lifecycle(fixed);
    expect(entries.map((e) => [e.action, e.token])).toEqual([
      ["token.created", "****aaa1"],
      ["token.rotated", "****aaa2"],
      ["token.revoked", "****aaa2"],
    ]);
  });
});
