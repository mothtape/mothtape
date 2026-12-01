/** Masks a secret down to its last 4 characters: "mt_live_3f9c1a7b" -> "****1a7b". */
export function redact(secret: string): string {
  return `****${secret.slice(-4)}`;
}
