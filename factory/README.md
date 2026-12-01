# The Mothtape factory

The factory takes a GitHub issue and turns it into a reviewed pull request without anyone opening a coding session. A person still decides what gets built and what gets merged.

```mermaid
flowchart TD
    T([Maintainer writes a ticket<br/>with acceptance criteria]) --> L{{Maintainer adds<br/>ready-for-agent}}
    L -->|label event, nightly cron<br/>or workflow_dispatch| I

    subgraph RUN [factory run · GitHub Actions or local]
      I{Intake gate} -->|label added by a non-maintainer<br/>or no acceptance criteria| H1[[agent-needs-help<br/>comment with the reason]]
      I -->|ok| S[Qodo standards for the ticket<br/>qodo read rules search]
      S --> W[Investigate with Codebase Wisdom<br/>read-only agent · plan posted on the issue]
      W -->|does not fit as written| H1
      W --> C[Coding agent implements<br/>no GitHub token · cannot push]
      C --> G1{npm run check}
      G1 --> R[Qodo local review<br/>staged + unstaged + untracked<br/>ticket URL as context]
      R --> Q{Local quality gate<br/>factory/gate.yml}
      Q -->|valid High / Medium open| F[Agent triages each finding:<br/>valid · invalid with evidence · needs-human<br/>and fixes the valid ones]
      F --> G1
      Q -->|needs a product decision,<br/>stalled 2 rounds, or 3 rounds used| H1
      Q -->|pass| P[Runner commits, pushes,<br/>opens the PR with ticket, criteria evidence<br/>and the gate report]
    end

    P --> CI[CI: typecheck · lint · unit · puzzle proofs · build · e2e]
    P --> QR[Qodo PR review of the head commit]
    P --> AR[Arnica scan on every push<br/>secrets · SAST · SCA · IaC · licences]
    AR --> AT[[Maintainer triages findings<br/>in the Arnica dashboard]]
    AR -.->|planned: Arnica PR checks<br/>need a paid plan| RD
    QR --> WF{Qodo workflow<br/>no Medium+ findings?}
    WF -->|yes, and no approval guard| LBL[Qodo approved label<br/>review criteria only:<br/>CI and tests stay separate gates]
    WF -->|guard: puzzles/**/answer.json| HUM
    CI --> RD{Readiness<br/>factory/cli.ts readiness}
    QR --> RD
    LBL --> RD
    RD -->|checks running, no review yet,<br/>or review covers an older commit| WAIT[wait]
    RD -->|open High / Medium finding| FIX[fix: Review Resolver loop<br/>back to the agent]
    RD -->|failed required check| CIT[factory ci: the runner pulls the failed job's log<br/>agent: code · test · environment · needs-human<br/>fix pushed · job rerun · or a person]
    RD -->|review skipped or<br/>protected path changed| HUM[[human review required]]
    RD -->|every gate passed for this commit| OK[eligible]
    FIX --> CI
    CIT --> CI
    HUM --> M
    OK --> M([A person merges into main])
    M --> DEP[Vercel production deploy]
    DEP --> MON[Checkly every 10 min:<br/>today's PR is served, complete,<br/>without its answer]
    MON -->|a failed run| ALR[[email to the maintainer<br/>first look: Vercel function logs,<br/>last deploy, /api/puzzles/today]]
```

Solid arrows run today. Dotted arrows are planned and not wired.

## Gates

| Gate | Passes when | Evidence it uses | On failure |
|---|---|---|---|
| Intake | the ticket carries `ready-for-agent`, that label (as it stands now, not an earlier one that was removed) was added by someone with write access, and the ticket has acceptance criteria | issue timeline, collaborator permission, issue body | `agent-needs-help` + comment, nothing runs |
| Investigation | the plan says the ticket fits the project | Codebase Wisdom answers with `path:line` references, posted on the issue | stop for a person |
| Implementation | the agent reports every acceptance criterion met, with evidence | the agent's criteria report | stop for a person |
| Local gate (per round) | `npm run check` passes and no valid High or Medium finding is open | Qodo local review JSON, the agent's triage with evidence | fix and re-review; stop after a stall (same findings twice, matched by type, file and title since Qodo re-issues ids) or 3 rounds |
| CI | both required jobs pass on the head commit | GitHub check runs produced by GitHub Actions on that exact commit; any other app's check is ignored | `fix` |
| Qodo PR review | the latest completed review covers the head commit and leaves no open High or Medium finding | Qodo review comment, Review Resolver findings | `wait` (stale or running), `fix`, or `human` when the review was skipped or failed |
| Protected paths | the PR does not touch `puzzles/*/answer.json`, `factory/**`, `.github/workflows/**`, `.pr_agent.toml`, `REVIEW.md`, `AGENTS.md`, or what the required checks run (`package.json`, `package-lock.json`, `.npmrc`, `tsconfig*.json`, the eslint/vitest/vite/playwright configs, `scripts/**`), and every changed file could be listed | changed files | `human`, however clean the review is |
| Failed CI triage | the agent names one cause from the failed job's log: `code` or `test` (fixed, `npm run check` passes, pushed), `environment` (failed jobs rerun, nothing changed) or `needs-human` | the job log excerpt the runner fetched (the agent has no GitHub access) and the ticket the PR closes | label `agent-needs-help` and a comment with the evidence |
| Qodo workflow | Qodo's review of the head has no Medium-or-higher finding of any category or type, and no approval guard applies | Qodo workflow "Mothtape gate", guard on `puzzles/**/answer.json` | no `Qodo approved` label; the label is a review signal, never a substitute for CI or readiness |
| Supply chain | Arnica finds nothing new on the pushed branch | Arnica dashboard (secrets, SAST, SCA, IaC, licences) | the maintainer triages; workflows only install pinned, hash-checked tools (`factory/install-qodo.sh`, a test enforces it) |
| Merge | a person approves | GitHub review | — |
| Production | after deploy, Checkly's API check passes every 10 minutes from two regions | Checkly check "Today's PR is served, complete and without its answer" | email to the maintainer |

Low findings never block and never stop a run, whatever verdict they get. They are listed in the PR body and in the readiness comment for the maintainer.

Fork pull requests are out of scope: readiness routes them to `human` ("fork pull requests are reviewed by a person") without calling Qodo, and `resolve` refuses them.

If a run crashes after it took a ticket, the ticket moves to `agent-needs-help` with the error, never staying on `agent-working`. If the Qodo standards lookup fails, the issue and the PR say so. After every run that dealt with its ticket, the workflow queues another run while a ticket is still ready, because GitHub drops all but the newest waiting run.

## Run it

```sh
npx tsx factory/cli.ts pick                    # what would the factory take next?
npx tsx factory/cli.ts run --issue 12          # one ticket, in a separate git worktree
npx tsx factory/cli.ts readiness --pr 34       # print the route for a PR
npx tsx factory/cli.ts readiness --pr 34 --post  # also post the comment and commit status
npx tsx factory/cli.ts resolve --pr 34         # Review Resolver on the PR's open Qodo findings
npx tsx factory/cli.ts ci --pr 34              # triage a failed required check from its job log
```

`--in-place` (used in CI) works in the current checkout instead of a worktree and refuses to start unless the working tree is clean, so it never commits or discards someone's own changes.

Needs `gh` (logged in), `claude` (Claude Code) and the `qodo` CLI (logged in, or `QODO_API_KEY` + `QODO_BASE_URL`).

## Who can do what

- The **coding agent** reads and edits the worktree, runs the project's checks and asks Qodo read-only questions. It deletes only through git (`git rm`, `git clean -f -- <path>`), which refuses paths outside the repository. It never receives a GitHub token, so it cannot push, open PRs, approve or merge.
- The **token** is never on disk: CI checks out with `persist-credentials: false`, the runner passes it to each fetch and push for that one command, and the agent, `npm` scripts, the Qodo CLI and every local git command (`git status` included: all of them can run code or read config the agent wrote) start without it. The push names its URL itself and runs from a new, empty git directory that only borrows the object store, so the checkout's remotes, config, hooks and `.git` link are never read while the token is present; global config is skipped and only https is allowed.
- The **runner** does everything that leaves the machine, and only after the gates.
- The **readiness check** runs from the default branch (`pull_request_target`, never checking out the PR's code), so a pull request cannot change the rules it is judged by.
- A **person** labels tickets, answers `agent-needs-help`, reviews protected paths and merges.
