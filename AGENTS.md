# Mothtape: instructions for coding agents and reviewers

Mothtape is a daily code-review game. Every day one pull request (a ticket with acceptance criteria, the team's house rules and a diff) hides exactly one problem: a bug, a rule violation or a requirement gap. Players pick the line and the kind of problem in three tries; the server judges each guess; the reveal shows Qodo's review of the same diff.

## Setup and verification

- Node 22.13 or newer. `npm ci`
- `npm run dev`: local server (rebuilds the puzzle index first)
- `npm run check`: puzzle index, typecheck, lint, unit tests, puzzle verification. **Must pass before any pull request.**
- `npm run build && npm run test:e2e`: Playwright against a production build
- `npm run verify:puzzles`: structural checks for every puzzle

## Layout

- `src/core/`: pure logic (diff parsing, judging, schedule, search). No I/O.
- `src/server/`: the only code that may read answers. Imports `server-only`.
- `src/app/`: pages and route handlers. `src/components/`: client components.
- `puzzles/NNN-slug/`: one puzzle each. `puzzle.json`, `base/`, `after/`, `fixed/`, a generated `pr.diff`, `answer.json`, `check.test.ts`.
- `factory/`: the agent runner, its quality gate (`gate.yml`) and prompts.

## House rules

### 1. The No Honour System Rule: the server owns the rules of the game
Limits and secrets of the game (the three tries, when an answer may be revealed, which puzzle is today's) are enforced in route handlers. Client state only mirrors what the server decided; a reload, a second tab or a direct API call must not get around a limit.
- **Where:** `src/app/api/**`, `src/server/**`, and any component that shows a limit.
- **Why:** Qodo's review of the very first pull request found that the three-try limit lived only in React state, so a reload or a `curl` loop gave unlimited guesses. Tests of the judge passed; the game was still broken.
- **Check:** every limit has a route test that calls the API directly, past the limit.

### 2. No spoilers: answers never reach the browser early
`answer.json` and `src/generated/answers.json` may be imported only from `src/server/**` and `scripts/**`. An answer, explanation or fix is returned only after a solved guess or an allowed reveal.
- **Where:** `src/app/**`, `src/components/**`.
- **Why:** one stray import ships every answer to every player, and the daily game is over.

### 3. A future puzzle does not exist
A puzzle whose `date` is after today (UTC) behaves exactly like an unknown id everywhere: 404, no judging, no search hit, no hint it exists. "Today" comes from `today()` in `src/server/puzzles.ts` (or `MOTHTAPE_TODAY` in tests), never a bare `new Date()` in a component.
- **Where:** `src/server/**`, `src/app/api/**`, `src/core/search.ts`, `src/core/schedule.ts`.
- **Why:** everyone gets the same pull request on the same day; leaking tomorrow's ticket title, or splitting the day by time zone, ruins it.

### 4. Every puzzle proves its problem
A puzzle ships `check.test.ts` with exactly two tests, `defect reproduces on after/` and `fix resolves it on fixed/`, and `npm run verify:puzzles` passes. There is exactly one problem in `after/`: every other acceptance criterion holds and only the answer's rule is broken.
- **Where:** `puzzles/**`.
- **Why:** the game scores one line. A second defect makes a correct reviewer lose; an unproven defect may not be a defect at all.

### 5. Bad input is a 400, never a 500
Route handlers parse bodies and query strings with zod and answer `{ "error": "<code>" }` with 400 or 404.
- **Where:** `src/app/api/**`.
- **Why:** the API is public and agents call it. A crash on garbage input is a bug anyone can trigger.

### 6. Every factory step says what happens when it fails
Every call in the factory runner that can fail (`gh`, `git`, the Qodo CLI, the coding agent, `npm`) ends in one named outcome: it is retried, it stops for a person with the error (a comment and `agent-needs-help`), or it routes fail-closed (`wait` or `human`). A failure never reads as success, never leaves the checkout dirty and never strands a ticket on `agent-working`.
- **Where:** `factory/**`.
- **Why:** 34 of the 53 Qodo findings on our first eight pull requests were on the factory runner. The largest single group (8 of its 28 correctness and reliability findings) was this one: a failed Qodo update reported as recorded, a crashed run stranding its ticket, a failed review leaving readiness waiting forever, a failed triage leaving edits in the worktree.
- **Check:** each new external call has a test in which that call fails, asserting the outcome above.

## Working agreements for agents

- One ticket per branch and per pull request. Put the ticket link and its acceptance criteria in the pull request description.
- Add or update tests for every behaviour you change, including one edge or failure case.
- Do not edit `factory/gate.yml`, `.pr_agent.toml`, `REVIEW.md`, `.github/workflows/**` or any `answer.json` unless the ticket asks for it. Those paths always go to a person.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
