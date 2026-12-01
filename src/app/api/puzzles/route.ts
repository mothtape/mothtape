import { searchArchive } from "@/server/puzzles";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const text = url.searchParams.get("q") ?? undefined;
  const language = url.searchParams.get("language") ?? undefined;
  return Response.json({ results: searchArchive({ text, language }) });
}
