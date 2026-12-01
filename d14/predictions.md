# Day 14 predictions — written 2026-12-01T19:58:43Z, BEFORE the workflow was activated

Workflow: "Mothtape gate: no Medium+ findings -> Qodo approved label" (repository scope mothtape/mothtape)
- WHEN Qodo finishes reviewing a PR
- IF no findings of Medium severity or higher (no category / finding-type filter = all of them)
- THEN add the "Qodo approved" label (no auto-approve; a person still merges)
Approval guard (whole workspace): mothtape/mothtape, only paths `puzzles/**/answer.json` (answer keys: a wrong one makes every correct player lose).

| PR | Touches guarded path? | Expected after a complete review of its current head |
|---|---|---|
| #16 Open Graph image (factory-built, src/app + src/core + tests) | no | label added **only if** the review of the head has 0 open Medium+ findings (it currently has 2 Medium, being resolved) |
| #12 Puzzles 002–006 (adds puzzles/*/answer.json) | yes | **no label**, even with 0 findings: the guard keeps it for a person |
activated ~19:59Z
