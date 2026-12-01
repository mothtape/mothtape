import { judgeGuess } from "@/core/judge";
import { Guess } from "@/core/puzzle";
import { recordGuess, triesLeft } from "@/core/tries";
import { answerFor, publicPuzzle } from "@/server/puzzles";
import { missingSecretResponse, readTries, triesSecret, triesSetCookie } from "@/server/tries";

export async function POST(request: Request) {
  const secret = triesSecret();
  if (!secret) return missingSecretResponse();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_body", issues: ["body must be JSON"] }, { status: 400 });
  }

  const parsed = Guess.safeParse(body);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`);
    return Response.json({ error: "invalid_body", issues }, { status: 400 });
  }

  const guess = parsed.data;
  const puzzle = publicPuzzle(guess.puzzleId);
  if (!puzzle) return Response.json({ error: "not_found" }, { status: 404 });

  // The budget is checked before judging, so a player out of tries learns nothing more.
  const tries = readTries(request, puzzle.id, secret);
  if (triesLeft(tries) <= 0) return Response.json({ error: "no_tries_left", triesLeft: 0 }, { status: 403 });

  const answer = answerFor(puzzle.id);
  const result = judgeGuess(answer, guess, puzzle.diff);
  if ("error" in result) return Response.json({ ...result, triesLeft: triesLeft(tries) }, { status: 400 });

  const next = recordGuess(tries, result.solved);
  const headers = { "set-cookie": triesSetCookie(request, next, secret) };
  if (!result.solved) return Response.json({ verdict: result, triesLeft: triesLeft(next) }, { headers });
  return Response.json(
    {
      verdict: result,
      triesLeft: triesLeft(next),
      reveal: {
        answer: { file: answer.file, line: answer.line, type: answer.type },
        explanation: answer.explanation,
        fix: answer.fix,
      },
    },
    { headers },
  );
}
