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
    CI --> RD{Readiness<br/>factory/cli.ts readiness}
    QR --> RD
    RD -->|checks running, no review yet,<br/>or review covers an older commit| WAIT[wait]
    RD -->|failed check or<br/>open High / Medium finding| FIX[fix: Review Resolver loop<br/>back to the agent]
    RD -->|review skipped or<br/>protected path changed| HUM[[human review required]]
    RD -->|every gate passed for this commit| OK[eligible]
    FIX --> CI
    HUM --> M
    OK --> M([A person merges into main])
```

## Gates

| Gate | Passes when | Evidence it uses | On failure |
|---|---|---|---|
| Intake | the `ready-for-agent` label was added by someone with write access, and the ticket has acceptance criteria | issue timeline, collaborator permission, issue body | `agent-needs-help` + comment, nothing runs |
| Investigation | the plan says the ticket fits the project | Codebase Wisdom answers with `path:line` references, posted on the issue | stop for a person |
| Local gate (per round) | `npm run check` passes and no valid High or Medium finding is open | Qodo local review JSON, the agent's triage with evidence | fix and re-review; stop after a stall (same findings twice) or 3 rounds |
| CI | both required jobs pass on the head commit | GitHub check runs | `fix` |
| Qodo PR review | the latest completed review covers the head commit and leaves no open High or Medium finding | Qodo review comment, Review Resolver findings | `wait` (stale or running) or `fix` |
| Protected paths | the PR does not touch `puzzles/*/answer.json`, `factory/**`, `.github/workflows/**`, `.pr_agent.toml`, `REVIEW.md` or `AGENTS.md` | changed files | `human`, however clean the review is |
| Merge | a person approves | GitHub review | — |

Low findings never block. They are listed in the PR body and in the readiness comment for the maintainer.

## Run it

```sh
npx tsx factory/cli.ts pick                    # what would the factory take next?
npx tsx factory/cli.ts run --issue 12          # one ticket, in a separate git worktree
npx tsx factory/cli.ts readiness --pr 34       # print the route for a PR
npx tsx factory/cli.ts readiness --pr 34 --post  # also post the comment and commit status
```

Needs `gh` (logged in), `claude` (Claude Code) and the `qodo` CLI (logged in, or `QODO_API_KEY` + `QODO_BASE_URL`).

## Who can do what

- The **coding agent** reads and edits the worktree, runs the project's checks and asks Qodo read-only questions. It never receives a GitHub token, so it cannot push, open PRs, approve or merge.
- The **runner** does everything that leaves the machine, and only after the gates.
- The **readiness check** runs from the default branch, so a pull request cannot change the rules it is judged by.
- A **person** labels tickets, answers `agent-needs-help`, reviews protected paths and merges.
