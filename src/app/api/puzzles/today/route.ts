import { dailyPuzzle } from "@/server/puzzles";

export async function GET() {
  const puzzle = dailyPuzzle();
  if (!puzzle) return Response.json({ error: "no_puzzle_today" }, { status: 404 });
  return Response.json({ puzzle });
}
