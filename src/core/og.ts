import type { PuzzleMeta } from "./puzzle";
import { isPublic } from "./schedule";

/** What the Open Graph card may show: the puzzle number, the ticket title and the date. Nothing else. */
export type OgCard = {
  number: string;
  title: string;
  date: string;
};

/**
 * The share card for a daily puzzle, or `null` for the generic card.
 * Copies exactly three fields so the diff (and with it the answer line) never reaches the image.
 * Practice puzzles (no date) and future puzzles get no card.
 */
export function ogCard(meta: PuzzleMeta | null, today: string): OgCard | null {
  if (!meta || meta.date === null || !isPublic(meta, today)) return null;
  return { number: meta.id, title: meta.ticket.title, date: meta.date };
}

/**
 * The origin that og:image and twitter:image are made absolute against (`metadataBase` in the root layout).
 * The home page's shell is prerendered by `next build` and its metadata is rendered again on every request,
 * so both must get the same URL: this reads only the deployment's address, never the port the process
 * listens on. Next's own fallback is `localhost:$PORT`, which is 3000 at build time and whatever
 * `next start -p` says at run time; the browser then keeps both and the page has two og:image tags.
 */
export function siteUrl(env: Readonly<Record<string, string | undefined>>): URL {
  const host = env.VERCEL_PROJECT_PRODUCTION_URL;
  return new URL(host ? `https://${host}` : "http://localhost:3000");
}
