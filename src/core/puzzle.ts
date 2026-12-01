import { z } from "zod";

/** The three finding types Qodo uses: Bugs, Rule violations, Requirement gaps. */
export const FINDING_TYPES = ["bug", "rule", "requirement"] as const;
export const FindingType = z.enum(FINDING_TYPES);
export type FindingType = z.infer<typeof FindingType>;

export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

export const Rule = z.object({
  id: z.string().regex(/^R\d+$/),
  text: z.string().min(1),
});
export type Rule = z.infer<typeof Rule>;

export const Ticket = z.object({
  number: z.number().int().positive(),
  title: z.string().min(1),
  body: z.string().min(1),
  acceptance: z.array(z.string().min(1)).min(1),
});
export type Ticket = z.infer<typeof Ticket>;

/** Everything a player may see before solving. Never contains the answer. */
export const PuzzleMeta = z.object({
  id: z.string().regex(/^\d{3}$/),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  /** UTC day the puzzle becomes the daily PR. `null` = practice puzzle, always public. */
  date: IsoDate.nullable(),
  title: z.string().min(1),
  language: z.string().min(1),
  difficulty: z.enum(["easy", "medium", "hard"]),
  tags: z.array(z.string()),
  ticket: Ticket,
  rules: z.array(Rule).min(1),
});
export type PuzzleMeta = z.infer<typeof PuzzleMeta>;

export const LineRef = z.object({
  file: z.string().min(1),
  line: z.number().int().positive(),
});
export type LineRef = z.infer<typeof LineRef>;

/** Server-only answer key. */
export const Answer = LineRef.extend({
  type: FindingType,
  ruleId: z.string().optional(),
  acceptanceIndex: z.number().int().nonnegative().optional(),
  explanation: z.string().min(1),
  fix: z.string().min(1),
  /** Other new-side lines that count as hitting the problem (e.g. a two-line expression). */
  accept: z.array(LineRef).optional(),
});
export type Answer = z.infer<typeof Answer>;

/** A player's guess. The descriptions are what MCP clients see in `submit_guess`'s input schema. */
export const Guess = z.object({
  puzzleId: z.string().regex(/^\d{3}$/).describe('Three-digit puzzle id, e.g. "001"'),
  file: z.string().min(1).describe("Path of a file in the diff"),
  line: z.number().int().positive().describe("Line number on the new side of the diff: an added or unchanged line"),
  type: FindingType.describe("bug, rule (a house rule is broken) or requirement (an acceptance criterion is not met)"),
});
export type Guess = z.infer<typeof Guess>;

/** The issues of a failed parse as the API reports them: `path: message`, with `root` for the whole input. */
export function formatIssues(error: z.ZodError, root = "body"): string[] {
  return error.issues.map((i) => `${i.path.join(".") || root}: ${i.message}`);
}

export type Verdict = {
  lineHit: boolean;
  typeHit: boolean;
  solved: boolean;
};
