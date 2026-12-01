Qodo reviewed your uncommitted changes for ticket #{{number}} ({{title}}). This is review round {{round}} of {{maxRounds}}.

Findings (JSON):
{{findings}}

The factory's quality gate (factory/gate.yml):
- Fix every VALID finding at high or medium severity, whatever its type (bug, rule violation, requirement gap).
- Do not change code for low findings; they are reported to the maintainer.
- A finding is INVALID only if you can show why with evidence: a test you ran, a file:line that already handles it, or the ticket text. Opinion is not evidence.
- If a finding needs a product decision the ticket does not settle, mark it needs-human and do not guess.

For each finding: read the referenced code, check it against the ticket and AGENTS.md, decide, and fix the valid ones. Run `npm run check` after your fixes; it must pass.

Reply with the structured result: one triage entry per finding id (valid / invalid / needs-human, with evidence), and what you changed.
