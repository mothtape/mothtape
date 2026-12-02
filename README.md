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

## Three tries

A player gets three tries per puzzle, and the server enforces them: `POST /api/guess` keeps the count in a signed, httpOnly cookie per puzzle (`mt_tries_<puzzleId>`) and answers `403 no_tries_left` after the third miss, without judging. A judged guess and that refusal also carry `isToday`, whether the puzzle is today's (UTC) at that moment, so a board left open across midnight knows yesterday's answer can be revealed. `GET /api/attempts?puzzleId=NNN` returns `{ triesLeft, solved }`, so the board shows the real budget after a reload.

The cookie is signed with HMAC-SHA256 using `MOTHTAPE_SECRET`. Set it in production; without it the guess and attempts routes answer 500. Outside production a development-only secret is used.

Accepted limitation: clearing cookies starts a new budget. Mothtape has no accounts and no leaderboard by design, so this only affects the person doing it. There is no per-IP limiting, because the deployment is stateless.

## Play over MCP

Coding agents can play at `/api/mcp`: MCP over Streamable HTTP, protocol `2025-06-18`, stateless (one JSON-RPC message per `POST`, one JSON reply, no sessions, no batches, `GET` answers 405). Three tools:

| Tool | Arguments | Same as |
|---|---|---|
| `get_today_puzzle` | none | `GET /api/puzzles/today` |
| `submit_guess` | `{ puzzleId, file, line, type }` | `POST /api/guess`: same validation, verdicts, tries and reveal |
| `search_archive` | `{ query?, language? }` | `GET /api/puzzles` |

Each result carries the JSON both as text and as `structuredContent`; a refused call (`invalid_body`, `no_tries_left`, `not_found`, …) has `isError: true`. The tries live in the same `mt_tries_<puzzleId>` cookie as on the web, so a client has to send back the cookie `submit_guess` sets. A client without a cookie jar starts a fresh budget on every call, the same accepted limitation as clearing cookies.

The endpoint is for agents, not browser pages: any request with an `Origin` header gets 403, the same origin included. That is the transport's DNS-rebinding check: a rebound page sends an `Origin` that matches the host it asked for, so it can't be told apart from a page on the site itself.

```sh
curl -s localhost:3000/api/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_today_puzzle","arguments":{}}}'
```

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

## The factory

Puzzles and features are built by a ticket-to-PR factory: a GitHub issue with acceptance criteria goes in, a pull request that passed a local Qodo review gate comes out, and a person merges. How it works, the diagram and every gate: [`factory/README.md`](factory/README.md).

### Set up the factory

What you need, from a clean checkout:

| Tool | Why | How |
|---|---|---|
| Node 22.13+ and `npm ci` | the project and the runner (`npx tsx factory/cli.ts`) | `npm ci` may warn that `esbuild`'s install script is not in `allowScripts`; that is harmless here |
| GitHub CLI `gh`, logged in with write access to the repository | reads tickets, opens PRs, posts readiness | `gh auth login` with the `repo` and `workflow` scopes; check with `gh auth status`. Then `gh auth setup-git`: the runner fetches and pushes with plain `git` over `https://github.com/…`, using `GH_TOKEN` (or `GITHUB_TOKEN`) when one is set and git's own credentials otherwise. Without either, the run takes the ticket, spends agent and Qodo credits, then stops at the push. In a fork, also `gh repo set-default` |
| Claude Code CLI `claude` | the coding agent, run headless | `npm install -g @anthropic-ai/claude-code@2.1.333` (the version CI pins; newer ones are untested), then run `claude` once to log in, or set `CLAUDE_CODE_OAUTH_TOKEN`. **Uses your Claude plan or API credit.** |
| Qodo CLI `qodo` 2.9.1 | local review, standards, Codebase Wisdom, PR findings | `sh factory/install-qodo.sh` (downloads the pinned release, checks its sha256 with `sha256sum`, or `shasum` on macOS, and writes `~/.qodo/bin/qodo.mjs` plus a `qodo` launcher), then add `~/.qodo/bin` to `PATH`. **Windows:** run the same script in Git Bash, the shell the coding agent's `Bash` tool uses: the runner starts `qodo.mjs` with `node` by itself, but the agent calls `qodo read …`, which only resolves through that `qodo` launcher. For PowerShell and cmd, also save `@node "%~dp0qodo.mjs" %*` as `%USERPROFILE%\.qodo\bin\qodo.cmd` and add that folder to your user `PATH`. Then `qodo login`, or set `QODO_API_KEY` (Qodo portal → API keys) and `QODO_BASE_URL=https://sdk.qodo.ai`. **Needs a Qodo account; the trial has 100 reviews a day.** |

Check it without changing anything. Run these in order (on Windows, in Git Bash, so `qodo` is checked where the agent will call it); each comment shows what success looks like:

```sh
gh auth status                               # "Logged in to github.com account …"
claude --version                             # "2.1.333 (Claude Code)"
qodo --version                               # "2.9.1"; "command not found" means ~/.qodo/bin is not on PATH yet
qodo whoami                                  # your Qodo account and https://sdk.qodo.ai
npm run check                                # ends with "✓" for every puzzle in verify:puzzles
npx tsx factory/cli.ts pick                  # "nothing to do", or the ticket it would take and its intake result
npx tsx factory/cli.ts readiness --pr 16     # JSON with "route"; nothing is posted without --post. In a fork, use one of your PR numbers
```

A safe first run: write an issue with the **Ticket** form (it has an *Acceptance criteria* section), add the `ready-for-agent` label yourself (the label must come from someone with write access), then `npx tsx factory/cli.ts run --issue <N>`. The run creates a branch and a PR, comments on the issue, and spends agent and Qodo credits. It never merges.

### Run it on GitHub Actions

`.github/workflows/factory.yml` runs the same command when a maintainer adds `ready-for-agent`, every night at 02:10 UTC, or from the Actions tab. It needs:

| Name | Kind | What |
|---|---|---|
| `FACTORY_GH_TOKEN` | secret | fine-grained token for this repository: contents, issues and pull requests read/write. The runner pushes and opens PRs with it; the agent never sees it |
| `QODO_API_KEY` | secret | Qodo API key |
| `CLAUDE_CODE_OAUTH_TOKEN` | secret | from `claude setup-token` |
| `QODO_BASE_URL` | variable | `https://sdk.qodo.ai` |

`readiness.yml` re-routes every PR when CI finishes, Qodo comments or commits arrive, using the workflow's own token. Qodo's GitHub app must be installed on the repository, and `.pr_agent.toml` keeps `ignore_bot_pr = false` so the factory's PRs get reviewed.
