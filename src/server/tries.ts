import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { Guess } from "@/core/puzzle";
import { freshTries, MAX_TRIES, type TriesState } from "@/core/tries";

/*
 * The three tries per puzzle are enforced here, on the server, with a signed cookie per puzzle
 * (`mt_tries_<puzzleId>`). The cookie holds { puzzleId, misses, solved } and an HMAC-SHA256
 * signature made with MOTHTAPE_SECRET, so a player cannot edit their own budget.
 *
 * Accepted limitation: clearing cookies (or sending none, or replaying an older cookie) starts a
 * new budget. Mothtape has no accounts and no leaderboard by design, so this only affects the
 * person doing it. There is no per-IP limiting either, because the deployment is stateless.
 */

/** Used only outside production, so local runs and tests work without configuration. */
const DEVELOPMENT_ONLY_SECRET = "mothtape-development-only-secret-do-not-use-in-production";

/** Long enough for an archive puzzle to keep its budget, short enough that cookies do not pile up. */
const COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

const TriesCookie = z.object({
  puzzleId: Guess.shape.puzzleId,
  misses: z.number().int().min(0).max(MAX_TRIES),
  solved: z.boolean(),
}) satisfies z.ZodType<TriesState>;

/**
 * The key that signs tries cookies, or null when production has no MOTHTAPE_SECRET.
 * Routes must answer null with a 500: production never falls back to a default key.
 */
export function triesSecret(): string | null {
  const secret = process.env.MOTHTAPE_SECRET;
  if (secret) return secret;
  return process.env.NODE_ENV === "production" ? null : DEVELOPMENT_ONLY_SECRET;
}

/** Logs why a route that needs the secret refuses to run. */
export function reportMissingSecret(): void {
  console.error("MOTHTAPE_SECRET is not set; guesses cannot be limited, so the route refuses to run.");
}

export function missingSecretResponse(): Response {
  reportMissingSecret();
  return Response.json({ error: "server_misconfigured" }, { status: 500 });
}

export function triesCookieName(puzzleId: string): string {
  return `mt_tries_${puzzleId}`;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function encodeTries(state: TriesState, secret: string): string {
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

/** The state in a cookie value, or null if it is malformed, wrongly signed or for another puzzle. */
export function decodeTries(value: string, puzzleId: string, secret: string): TriesState | null {
  const [payload, signature, ...rest] = value.split(".");
  if (!payload || !signature || rest.length > 0) return null;

  const given = Buffer.from(signature);
  const expected = Buffer.from(sign(payload, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const parsed = TriesCookie.safeParse(json);
  return parsed.success && parsed.data.puzzleId === puzzleId ? parsed.data : null;
}

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq !== -1 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

/** The player's state for a puzzle. A missing or invalid cookie counts as no cookie: a fresh budget. */
export function readTries(request: Request, puzzleId: string, secret: string): TriesState {
  const value = readCookie(request, triesCookieName(puzzleId));
  return (value && decodeTries(value, puzzleId, secret)) || freshTries(puzzleId);
}

/** A Set-Cookie header value that stores the state for its puzzle. */
export function triesSetCookie(request: Request, state: TriesState, secret: string): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return (
    `${triesCookieName(state.puzzleId)}=${encodeTries(state, secret)}` +
    `; Path=/api; Max-Age=${COOKIE_MAX_AGE_SECONDS}; HttpOnly; SameSite=Lax${secure}`
  );
}
