---
name: verify-puzzle
description: Prove that one Mothtape puzzle is fair before it ships — exactly one planted problem, a one-line fix at the answer line, and a test that fails on the PR and passes on the fix. Use whenever a pull request adds or changes anything under puzzles/, and before approving an answer key.
---

# Verify a puzzle

A puzzle is a small pull request with exactly one planted problem. Players are scored on one line, so an unfair puzzle (a second defect, a fix elsewhere, an unproven "bug") makes correct reviewers lose. This procedure produces evidence, not an opinion.

## Inputs

Run every command from the repository root (the directory with `package.json`).

- The puzzle directory, e.g. `puzzles/004-invite-expiry`. If the task names only a PR, list the changed `puzzles/*/` directories with `git diff --name-only origin/main...HEAD -- puzzles` and verify each one.
- A working install (`npm ci` done). If `node_modules` is missing, stop and ask for it; do not install packages yourself.

## Steps

1. **Rebuild the index** so `pr.diff` is regenerated from `base/` → `after/`:
   `npm run puzzles:index`
   Then `git status --short puzzles/` — if `pr.diff` changed, the committed diff was stale. Report it; the fix is to commit the regenerated file.
2. **Run the proof** and keep its output:
   `npx tsx scripts/puzzle-proof.ts <puzzle-dir> --out <puzzle-dir>/.proof.json`
   It checks three things and exits 0 only if all hold:
   - `structure` — `verify-puzzles` rules: the answer is a new-side line of the diff, the rule or acceptance criterion it names exists, `fixed/` and `check.test.ts` are present.
   - `one-line fix` — `fixed/` differs from `after/` only on the answer line(s).
   - `behaviour` — exactly two tests, `defect reproduces on after/` and `fix resolves it on fixed/`, both pass.
3. **Read the planted line yourself.** Open `after/<answer.file>` at `answer.line` and `puzzle.json`. Confirm in one sentence that the line breaks the named thing:
   - `bug` — the code does the wrong thing (say what input shows it);
   - `rule` — quote the rule id and text it violates;
   - `requirement` — quote the acceptance criterion it misses.
4. **Hunt for a second problem.** Read the rest of `after/`'s changed lines against every acceptance criterion and every house rule in `puzzle.json`. List any other line a careful reviewer could defend as wrong. A puzzle with a second defensible answer is not fair, even if the proof passes.
   - **Read ranges literally.** For every criterion that names a range, a count or a set ("5xx", "up to 4 times", "0 to 30", "429 and 5xx"), find the condition that implements it and check both ends. For example, `status >= 500` also accepts 600 and above, so it does not implement "5xx". Ranges with an open end are the most common second answer.
5. **Check for spoilers.** Everything in `puzzle.json` is public: the title, the ticket, the rules and the `tags`. None of it may mention the answer line, the fix, or words from `answer.explanation`.
   - **Tags describe the feature's domain, never the kind of mistake.** Use `pagination`, `money` or `invitations`. Never use `off-by-one`, `rounding`, `units`, `leak` or `missing-check`. A tag that names the defect class gives the answer away in the archive search.
   - The `slug` is public too. It is in the directory name and the public index, so it must not name the fix (`audit-log-redaction` gives away `redact()`).
   - Quoting a house rule's own wording is fine; the rule has to be shown.
   - `check.test.ts` may say anything. It is not shipped to players.

## Expected result

All three proof steps `ok: true`, a one-sentence confirmation for step 3, "no second problem found" (or the list) for step 4, and "no spoilers" for step 5.

## Evidence to save

Paste into the pull request (or the task report):
- the proof JSON from step 2 (all three steps with their `detail`),
- the planted line quoted with its file and line number, and your step-3 sentence,
- the result of steps 4 and 5.
Delete `<puzzle-dir>/.proof.json` afterwards; it is not committed.

## Stop and ask a person when

- the proof fails and the fix is not obvious from its `detail`;
- step 4 finds a second defensible answer — the puzzle needs a design decision, not a silent edit;
- the task asks you to change `answer.json`: answer keys are a protected path and are approved by a person.
