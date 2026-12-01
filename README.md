# Mothtape

A daily code-review game. Every day one pull request (a ticket, the team's house rules and a diff) hides one problem: a bug, a rule violation or a requirement gap. Find the line, name the kind of problem, then see what Qodo's reviewer found on the same diff.

The name comes from 9 September 1947, when the Harvard Mark II team found a moth in Relay #70, Panel F, and taped it into the logbook: "First actual case of bug being found."

## Run it

```sh
npm ci
npm run dev        # http://localhost:3000
npm run check      # typecheck, lint, unit tests, puzzle verification
npm run test:e2e   # Playwright, against a production build
```

Requires Node 22.13 or newer.

## How a puzzle is built

Each puzzle lives in `puzzles/NNN-slug/`:

| File | What it is |
|---|---|
| `puzzle.json` | ticket, acceptance criteria, house rules, date |
| `base/`, `after/` | the code before and after the pull request; `pr.diff` is generated from them |
| `fixed/` | `after/` with the one-line fix |
| `answer.json` | the answer key; read only by server code |
| `check.test.ts` | proves the problem is real: the defect reproduces on `after/` and the fix resolves it on `fixed/` |

`npm run verify:puzzles` rejects a puzzle whose diff is stale, whose answer is not a line of the diff, or whose answer names a rule or criterion that does not exist.
