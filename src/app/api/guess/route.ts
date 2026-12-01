import { judgeGuess } from "@/core/judge";
import { Guess } from "@/core/puzzle";
import { answerFor, publicPuzzle } from "@/server/puzzles";

export async function POST(request: Request) {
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

  const answer = answerFor(puzzle.id);
  const result = judgeGuess(answer, guess, puzzle.diff);
  if ("error" in result) return Response.json(result, { status: 400 });

  if (!result.solved) return Response.json({ verdict: result });
  return Response.json({
    verdict: result,
    reveal: {
      answer: { file: answer.file, line: answer.line, type: answer.type },
      explanation: answer.explanation,
      fix: answer.fix,
    },
  });
}
