import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const PROMPTS = resolve(import.meta.dirname, "..", "prompts");

/** Fills `{{name}}` placeholders. A missing value is an error, so a prompt never ships with a hole. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (!(key in values)) throw new Error(`prompt value missing: ${key}`);
    return String(values[key]);
  });
}

export function prompt(name: "investigate" | "implement" | "fix" | "ci", values: Record<string, string | number>): string {
  return fill(readFileSync(resolve(PROMPTS, `${name}.md`), "utf8"), values);
}

/** The ticket a PR description closes ("Closes #12", "fixes #3", "Resolves #7"), or null. */
export function linkedIssue(body: string | null | undefined): number | null {
  const m = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)\b/i.exec(body ?? "");
  return m ? Number(m[1]) : null;
}

/** A ticket as the agent reads it: number, title, link and the full body with its acceptance criteria. */
export function ticketText(issue: { number: number; title: string; url: string; body: string }): string {
  return `#${issue.number} ${issue.title}\n${issue.url}\n\n${issue.body.trim()}`;
}

export function slugify(text: string, max = 40): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
}

/** Pulls "- [ ] ..." / "- ..." / "1. ..." lines out of the "Acceptance criteria" section of a ticket body. */
export function acceptanceCriteria(body: string): string[] {
  const m = /#+\s*acceptance criteria\s*\n([\s\S]*?)(?=\n#+\s|\s*$)/i.exec(body);
  if (!m) return [];
  return m[1]!
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*]\s*(?:\[[ xX]\]\s*)?|\d+[.)]\s*)/, "").trim())
    .filter((l) => l.length > 0 && !/^_no response_$/i.test(l));
}
