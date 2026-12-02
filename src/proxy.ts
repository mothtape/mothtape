import { type NextRequest, NextResponse } from "next/server";
import { playPuzzle } from "@/server/puzzles";

/**
 * `/play?puzzle=<id>` for a malformed, unknown or future id is a real 404 (house rule 3). The page
 * streams under Suspense, so its own `notFound()` could only render the 404 UI with status 200.
 */
export function proxy(request: NextRequest) {
  const raw = request.nextUrl.searchParams.getAll("puzzle");
  if (raw.length === 0) return NextResponse.next();
  const found = playPuzzle(raw.length === 1 ? raw[0] : raw);
  if (found.status !== "not_found") return NextResponse.next();
  return NextResponse.rewrite(new URL("/_mothtape-not-found", request.url), { status: 404 });
}

export const config = { matcher: "/play" };
