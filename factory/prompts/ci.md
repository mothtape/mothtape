A required CI check failed on pull request #{{number}} ({{title}}) at commit {{sha}}. The runner fetched the failed job's log for you; you cannot reach GitHub yourself.

Failed jobs and log excerpts (copied from the job logs, not summarised):
{{jobs}}

The ticket (the source of truth for what was asked, including what must NOT change):
{{ticket}}

Decisions from the maintainer (authoritative):
{{decisions}}

Investigate ONE cause, the one the log points at first:
1. Say exactly what failed according to the log (job, step, test name, the assertion and its actual value), separately from what you infer caused it.
2. Read the code and tests involved and the ticket the PR closes. Reproduce what you can locally (`npm run check`, `npm run build`); e2e tests cannot run in this checkout, so reason from the log for those and say so.
3. Classify the cause:
   - `code`: the PR's product code is wrong. Fix it.
   - `test`: the test is wrong about correct behaviour. Fix the test only if you can show the behaviour is correct (a file:line, the ticket, a framework doc in node_modules).
   - `environment`: the runner, network, a dependency download or a timeout, not the code. Change nothing; the runner will rerun the job.
   - `needs-human`: the fix needs a product decision, or touches something the ticket or the maintainer told you not to touch. Change nothing and say what must be decided.
4. Never make a check pass by weakening it: no skipped or deleted tests, no looser assertions that would also pass on broken behaviour, no longer timeouts or retries without evidence of an environment problem.
5. If you change code, run `npm run check`; it must pass. Leave no scratch files (`git clean -f -- <path>` for untracked files).

Reply with the structured result: what failed (from the log), the cause class, your evidence, and what you changed (or "nothing").
