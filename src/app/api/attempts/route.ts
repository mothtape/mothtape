import { Guess } from "@/core/puzzle";
import { triesLeft } from "@/core/tries";
import { publicPuzzle } from "@/server/puzzles";
import { missingSecretResponse, readTries, triesSecret } from "@/server/tries";

/** GET /api/attempts?puzzleId=NNN: the player's real budget, so the board survives a reload. */
export async function GET(request: Request) {
  // Reading the request first keeps this handler out of build-time prerendering.
  const parsed = Guess.shape.puzzleId.safeParse(new URL(request.url).searchParams.get("puzzleId"));
  if (!parsed.success) {
    return Response.json({ error: "invalid_query", issues: ["puzzleId: expected three digits"] }, { status: 400 });
  }

  const secret = triesSecret();
  if (!secret) return missingSecretResponse();

  const puzzle = publicPuzzle(parsed.data);
  if (!puzzle) return Response.json({ error: "not_found" }, { status: 404 });

  const tries = readTries(request, puzzle.id, secret);
  return Response.json({ triesLeft: triesLeft(tries), solved: tries.solved });
}
