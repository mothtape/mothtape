Qodo reviewed your uncommitted changes for ticket #{{number}} ({{title}}). This is review round {{round}} of {{maxRounds}}.

Findings (JSON):
{{findings}}

The ticket (the source of truth for what was asked, including what must NOT change):
{{ticket}}

Decisions from the maintainer (authoritative; they settle the questions you marked needs-human before):
{{decisions}}

The factory's quality gate (factory/gate.yml):
- Fix every VALID finding at high or medium severity, whatever its type (bug, rule violation, requirement gap).
- Do not change code for low findings; they are reported to the maintainer.
- A finding is INVALID only if you can show why with evidence: a test you ran, a file:line that already handles it, or the ticket text. Opinion is not evidence.
- If a finding needs a product decision the ticket does not settle, and the maintainer's decisions above do not settle it either, mark it needs-human and do not guess.
- Leave no scratch files behind: delete anything you created only to investigate with `git clean -f -- <path>` (untracked files) or `git rm <path>` (tracked files). Plain `rm` is not available.

For each finding: read the referenced code, check it against the ticket and AGENTS.md, decide, and fix the valid ones. Run `npm run check` after your fixes; it must pass.

Reply with the structured result: one triage entry per finding id (valid / invalid / needs-human, with evidence), and what you changed.
