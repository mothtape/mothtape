import { playReveal } from "@/server/reveal";
import { missingSecretResponse, triesSecret } from "@/server/tries";

export async function GET(request: Request, ctx: RouteContext<"/api/puzzles/[id]/reveal">) {
  const { id } = await ctx.params;
  const outcome = playReveal(request, id, triesSecret());
  if (outcome === "missing_secret") return missingSecretResponse();
  return Response.json(outcome.body, { status: outcome.status, headers: { "cache-control": "no-store" } });
}
