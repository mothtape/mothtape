# Review guide for Mothtape

Mothtape is a daily code-review game. Two kinds of pull request land here and need different reviews.

## Puzzle pull requests (`puzzles/**`)

A puzzle is a small pull request that hides **exactly one** planted problem in `after/`. The planted problem is the product, not a defect of this repository.

**Respect this decision:** do not report the planted problem. `answer.json` names its file, line and type; `check.test.ts` proves it.

**Help catch what makes a puzzle unfair:**
- **A second defensible answer.** Any other line in `after/` that a careful reviewer could call a bug, a violation of one of the puzzle's house rules (`puzzle.json` → `rules`) or a missed acceptance criterion (`puzzle.json` → `ticket.acceptance`). Treat this as High. Players are scored on one line, so a second answer makes correct players lose.
- **A fix that is not one line.** `fixed/` must differ from `after/` only on the answer line(s).
- **A proof that proves nothing.** `check.test.ts` must fail on `after/` for the planted reason and pass on `fixed/`. Watch for tests that would also pass on the broken code.
- **Spoilers.** Everything in `puzzle.json` is public, including the title, ticket, rules and `tags`. Tags describe the domain (`pagination`, `money`). They never name the kind of mistake (`off-by-one`, `rounding`, `units`).
- **A stale diff.** `pr.diff` must equal `base/` → `after/` (`npm run verify:puzzles` checks this).

## Product code (`src/**`, `scripts/**`, `factory/**`)

House rules live in `AGENTS.md`. The ones reviews most often need to enforce:
1. **The server owns the rules of the game.** Any limit (tries, reveals, which puzzle is today's) must hold against a direct API call or a reload, not just in React state.
2. **No spoilers.** Answers, explanations and fixes never reach the browser before a solve or an allowed reveal. `answer.json` is read only by `src/server/**` and `scripts/**`.
3. **A future puzzle does not exist.** It returns 404 everywhere and never shows up in search.
4. **Bad input is a 400, never a 500.**

Be brief on style. The linter and formatter own naming and layout.
