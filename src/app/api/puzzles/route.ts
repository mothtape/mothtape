import { searchPuzzles } from "@/core/search";
import { allPublicPuzzles, today } from "@/server/puzzles";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const text = url.searchParams.get("q") ?? undefined;
  const language = url.searchParams.get("language") ?? undefined;
  const day = today();
  const results = searchPuzzles(allPublicPuzzles(day), { text, language }, day).map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    date: p.date,
    language: p.language,
    difficulty: p.difficulty,
    tags: p.tags,
  }));
  return Response.json({ results });
}
