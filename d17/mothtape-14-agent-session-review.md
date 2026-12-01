# Agent Session Review: Let agents play: MCP endpoint (mothtape/mothtape#14)

> Markdown rendering of the saved package. The Agent Session Review launcher has no Markdown export (its `export` writes HTML only); this file prints the package's stored, validated widget data, followed by the launcher's own Markdown Merge Risk Report and reading plan. Local review only: nothing was posted.

- Session: `20261201-201936-fd3a`
- PR: https://github.com/mothtape/mothtape/pull/14 (agent/8-let-agents-play-mcp-endpoint -> main), merged; head `8899ce5f47d482f1f9892150cd13197a6af48231`, base `69bdc8739d0aa7a8d4e1d8ce79cecec975a08bbe`
- Qodo review: status completed, review_complete=True, run 2253910 at `8899ce5f47d482f1f9892150cd13197a6af48231` (matches the head)
- CI at head: build and e2e: success; typecheck, lint, unit, puzzles: success; factory/readiness: success

## What to settle
- **Every browser is turned away** (decision): Any request carrying an Origin header now gets 403, a same-site page included, so no browser-based client can reach the tools.
- **Cookieless agents reset their tries** (risk): Batches are refused, but tries live in a client-held cookie: an agent that drops or replays it gets a fresh budget on every call.
- **The description lags the fix** (gap): The pull request text still says only other-host origins are refused; the code and the readme now refuse every origin.

## Product summary
_Coding agents get an MCP endpoint with three tools that play today's puzzle under the same rules, limits and spoiler guards as people._

**Today.** Before this change only people in a browser could play: the web board calls the guess and archive APIs, the server keeps three tries per puzzle in a signed cookie, and nothing speaks MCP.

**Why.** The ticket asks that coding agents can play today's puzzle through MCP with the same rules as people. Its five acceptance criteria: the three tools, identical validation and verdicts, no spoilers, future puzzles treated as unknown, and one valid plus one invalid call per tool in tests.

**What.** A stateless MCP endpoint answers initialize, ping, tools/list and tools/call, refuses batches, unsupported protocol versions and any request with an Origin header, and exposes today's puzzle, guessing and archive search. All five criteria are met in code with named tests; end-to-end and live smoke runs were left to CI.

**How.** The web guess route's body moved unchanged into one shared function that both doors call, archive search moved into a server helper, and a small hand-written JSON-RPC layer sorts each message before dispatch. Tries ride in the existing signed per-puzzle cookie, shared with the web.

- Asset (tickets): [Let agents play: MCP endpoint (issue 8)](https://github.com/mothtape/mothtape/issues/8)

## Primary behaviors
- **How does an agent play?** It posts one JSON-RPC message per request: initialize, then tools/list, then tools/call with get_today_puzzle, submit_guess or search_archive. Replies are plain JSON; there are no sessions or event streams.
- **Are the limits the same as on the web?** Yes. A guess runs through the very function the web guess uses, against the same signed per-puzzle cookie, so three misses end the puzzle on either door. An agent must send the cookie back; one that doesn't starts fresh.
- **What does it refuse?** Batches, malformed messages, unknown tools or methods, unsupported protocol versions and any request carrying an Origin header. Each refusal returns before anything is judged, so it never spends a try or reveals an answer.

## Requirements: Ticket criteria against the code
Each acceptance criterion of the ticket, the code that meets it and the tests that pin it.

| Acceptance criterion (issue 8) | Status | Source |
|---|---|---|
| **AC1** `/api/mcp` serves MCP over Streamable HTTP with tools `get_today_puzzle`, `submit_guess`, `search_archive`. **Code:** `src/app/api/mcp/route.ts:8-32`, `src/server/mcp.ts:54-179`, `src/core/mcp.ts:10-113`. **Tests:** `tests/api/mcp.test.ts:89-99` initialize 2025-06-18, `:111-127` 202 for notifications and replies, `:177-188` exactly three tools with schemas, `:190-194` GET 405, `:223-234` batch 400, `:242-248` unknown tool -32602, `:258-269` protocol header, `:271-302` Origin. | mothtape/mothtape#14: done | issue 8 AC1; ticket notes: protocol 2025-06-18, GET may answer 405 |
| **AC2** `submit_guess` validates input exactly like `POST /api/guess` and returns the same verdicts. **Code:** one `playGuess` (`src/server/guess.ts:30-62`) called by `src/app/api/guess/route.ts:15-17` and `src/server/mcp.ts:82-88`. **Tests:** `tests/api/mcp.test.ts:336-346` malformed-guess parity (5 bodies, deep-equal to HTTP), `:348-356` verdict parity (hit, miss, wrong type, invalid_line, unknown id), `:380-423` tries past the limit and shared budget, `:425-438` no secret gives 500; `tests/api/guess.test.ts` and `tests/api/tries.test.ts` unchanged. | mothtape/mothtape#14: done | issue 8 AC2; notes: tries enforced like the HTTP API (house rule 1) |
| **AC3** No tool returns an answer, explanation or Qodo review for an unsolved puzzle. **Code:** reveal only on a solve `src/server/guess.ts:48-61`; `get_today_puzzle` returns the public puzzle `src/server/mcp.ts:64-69`; `search_archive` returns metadata only `src/server/puzzles.ts:37-48`. **Tests:** `tests/api/mcp.test.ts:450-463` (miss, wrong type, invalid_line, invalid body, no_tries_left with the right guess, every tool, tools/list, initialize) and the control `:465-469`. | mothtape/mothtape#14: done | issue 8 AC3; house rule 2 |
| **AC4** A future puzzle id behaves like an unknown id in every tool. **Code:** every tool goes through the `today()`-scoped `publicPuzzle`, `dailyPuzzle` and `searchArchive` (`src/server/guess.ts:35-36`, `src/server/mcp.ts:67`, `src/server/puzzles.ts:37-48`). **Tests:** `tests/api/mcp.test.ts:471-491` with MOTHTAPE_TODAY=2026-11-30: future 001 deep-equals unknown 999, no cookie, empty search, no_puzzle_today, title never appears. | mothtape/mothtape#14: done | issue 8 AC4; house rule 3 |
| **AC5** Tests call each tool once with valid input and once with invalid input. **Tests:** `tests/api/mcp.test.ts:306-323` get_today_puzzle (valid `{}` and none; invalid `{foo:1}`), `:325-346` submit_guess (solving guess; 5 bad bodies), `:358-376` search_archive (`rate limit`, language; `{query:123}`, `{q}`, 201-char query). | mothtape/mothtape#14: done | issue 8 AC5 |
| **Extra, unrequested:** any request with an `Origin` header is refused (403), added after Qodo's DNS-rebinding finding; the PR description's Decisions section still says only other hosts are refused. **Code:** `src/server/mcp.ts:181-191`, `src/app/api/mcp/route.ts:9-11`. **Tests:** `tests/api/mcp.test.ts:271-302`. | mothtape/mothtape#14: done | Qodo finding 4e38470e; Review Resolver commit 8899ce5 |

## Agent decisions (against the plan)
### Refuse any request that carries an Origin header with HTTP 403 / -32600 before the body is read, the site's own origin included; only clients that send no Origin (agents, CLIs) reach the tools.
- Status: **changed** · source: pr · kind: technical · effects: security, contract
- Plan: PR description, written for the first head d408aa1 and not updated: "A request with an Origin header from another host gets 403, as the transport spec requires. Agents and CLIs send no Origin, so they are not affected." The first head compared the Origin host with the request URL's host. Qodo's finding 'Rebound browser origins reach the tools' (medium, security) showed a DNS-rebound host passes that comparison; the Review Resolver's commit 8899ce5 replaced it.
- Evidence and why: src/server/mcp.ts:189-191: allowedOrigin is true only when request.headers.get('origin') is null (rationale in :181-188); src/app/api/mcp/route.ts:9-11 answers 403 rpcError(null, -32600, 'Forbidden origin') before JSON parse or dispatch. Pinned by tests/api/mcp.test.ts:271-276 (other origins and 'null'), :278-295 (attacker.example, attacker.example:3000 and the server's own host: 403 for tools/list and submit_guess, no result, no answer, no Set-Cookie) and :297-302 (no Origin on any host: 200). README:38.
- How it shows / residual: Any browser page, including a future Mothtape page, and any browser-hosted MCP client gets 403. No caller of /api/mcp in src/app, src/components or e2e at 8899ce5, nor in open PR 15's head (checked by grep).
- Against the existing pattern: Not an allow-list: Origin is never compared with a configured site origin, so a real same-site page is refused too. It is DNS-rebinding defence only, not authentication: a non-browser client can always omit Origin.
- Linked Qodo finding: `q-mothtape-mothtape-14-4e38470e-bba4-4524-8e1a-8e18bef159f8`
- Changed lines cited: `src/server/mcp.ts:181-191`, `src/app/api/mcp/route.ts:9-11`, `tests/api/mcp.test.ts:271-302`, `README.md:38`
- Ref: [Review Resolver comment on PR 14](https://github.com/mothtape/mothtape/pull/14#issuecomment-7321574320)
- Ref: [MCP 2025-06-18 transports (cited by Qodo)](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports)
- Ref: [Fix commit 8899ce5](https://github.com/mothtape/mothtape/commit/8899ce5f47d482f1f9892150cd13197a6af48231)

### Treat as a 202 reply only a well-formed JSON-RPC response (exactly one of an object result or an integer-coded error, non-null id); call+reply hybrids and malformed replies get 400 -32600.
- Status: **changed** · source: pr · kind: technical · effects: contract, security
- Plan: Factory plan step 5: "A JSON-RPC notification or response, including notifications/initialized, gets 202 with an empty body."
- Evidence and why: Narrowed during the factory's local Qodo gate (rounds 1-2 in the PR body's run record, findings 72a098c4 and b7691e2d, each reproduced by a failing test first): Call forbids result/error (src/core/mcp.ts:26-37) and Reply is a strict union (:39-50), applied in classifyMessage (:65-73). Pinned by tests/api/mcp.test.ts:129-151 (14 malformed replies) and :153-170 (5 hybrids, nothing judged, no Set-Cookie).
- Changed lines cited: `src/core/mcp.ts:26-73`, `tests/api/mcp.test.ts:129-170`

### Refuse every JSON-RPC batch with HTTP 400 / -32600 before any message in it is classified, version-checked or dispatched, so a batch never judges a guess or sets a tries cookie.
- Status: **planned** · source: pr · kind: technical · effects: security, contract, volume
- Plan: Factory plan, published in the PR body: step 5 "An array gets 400 with -32600 (no batching)"; step 6 "a batch array returns 400 and nothing is judged (the edge case)". Ticket notes: "Tries stay enforced per puzzle the same way as the HTTP API (house rule 1)." The factory's investigation comment on the issue, which raised batching as a tries bypass, was not readable through managed reads.
- Evidence and why: src/server/mcp.ts:143-145 returns 400 rpcError(null, -32600, 'Invalid Request: batches are not supported') for any array body, ahead of classifyMessage (:146), the protocol-version check (:151-157) and dispatch (:161-178); it runs after the Origin gate and JSON parse (src/app/api/mcp/route.ts:9-18). Pinned by tests/api/mcp.test.ts:223-234: three submit_guess misses in one batch give 400, -32600 and no Set-Cookie. Not processed serially: no per-message cookie threading exists.
- How it shows / residual: Seen as HTTP 400 -32600 for any array body. Inferred: a served batch would judge every guess against the one cookie the request carried. Residual: dropping or replaying the cookie still resets tries (src/server/tries.ts:12-14, README:36).
- Against the existing pattern: POST /api/guess judges one guess per request with one cookie read and one Set-Cookie; refusing batches keeps the MCP door on that one-guess-per-request shape instead of threading the cookie through a batch.
- Changed lines cited: `src/server/mcp.ts:138-149`, `tests/api/mcp.test.ts:223-234`, `src/core/mcp.ts:3-7`
- Ref: [Issue 8 (ticket)](https://github.com/mothtape/mothtape/issues/8)
- Ref: [PR 14 body: Plan steps 5-6](https://github.com/mothtape/mothtape/pull/14)

### Keep MCP tries in the same signed mt_tries_<puzzleId> cookie as the web: an MCP client must store and resend it, and one without a cookie jar starts a fresh budget on every call.
- Status: **planned** · source: ticket · kind: product · effects: security, ux, volume
- Plan: Issue 8 notes: "Reuse the existing judge, schedule, search and tries modules instead of duplicating logic. Tries stay enforced per puzzle the same way as the HTTP API (house rule 1)."
- Evidence and why: submit_guess passes the incoming Request to playGuess (src/server/mcp.ts:82-88), which reads the cookie before judging (src/server/guess.ts:38-40) and returns the next Set-Cookie (:46-48), forwarded by src/app/api/mcp/route.ts:22-23. Pinned by tests/api/mcp.test.ts:380-409 (countdown 2,1,0; fourth guess refused even when right; budget shared with POST /api/guess both ways) and :418-423 (tampered cookie counts as none). README:36 documents the fresh-budget limitation.
- How it shows / residual: House rule 1 says a direct API call must not get around a limit; for an agent that ignores Set-Cookie it does. Same accepted limitation as clearing cookies, but agents are the callers most likely to hit it.
- Changed lines cited: `src/server/mcp.ts:72-90`, `README.md:36`, `tests/api/mcp.test.ts:379-423`
- Ref: [Issue 8 notes](https://github.com/mothtape/mothtape/issues/8)

### Report game refusals (invalid_body, no_tries_left, not_found, invalid_line, invalid_arguments) as tool results with isError: true and the exact HTTP body as structuredContent; protocol faults stay JSON-RPC errors.
- Status: **planned** · source: pr · kind: technical · effects: contract
- Plan: Factory plan step 4: submit_guess "returns structuredContent equal to the HTTP body, with isError when the status is not 200"; step 5: "An unknown method gets -32601; an unknown tool name or non-object arguments get -32602."
- Evidence and why: src/server/mcp.ts:86-87 maps playGuess's status to isError; callTool (:122-136) returns -32602 for bad params or unknown tools (TOOLS is a Map, :53-54, so constructor and __proto__ are unknown); :177 returns -32601. Pinned by tests/api/mcp.test.ts:336-356 (deep-equal parity with POST /api/guess) and :236-256.
- Changed lines cited: `src/server/mcp.ts:122-136`, `tests/api/mcp.test.ts:336-356`

### Without MOTHTAPE_SECRET in production, submit_guess answers HTTP 500 with JSON-RPC -32603 server_misconfigured and judges nothing; get_today_puzzle and search_archive keep working.
- Status: **planned** · source: pr · kind: technical · effects: security, ux
- Plan: Factory plan step 5: "If submit_guess has no secret in production, answer 500 server_misconfigured, the same as /api/guess."
- Evidence and why: src/server/mcp.ts:83-84 returns 'server_misconfigured' before playGuess; :130-134 logs through reportMissingSecret (src/server/tries.ts:39-42) and answers 500. Pinned by tests/api/mcp.test.ts:425-438, which also shows get_today_puzzle still works.
- Changed lines cited: `src/server/mcp.ts:130-134`, `src/server/tries.ts:39-45`, `tests/api/mcp.test.ts:425-438`

### Accept a missing MCP-Protocol-Version header, refuse any other value than 2025-06-18 with 400 (initialize exempt), and answer initialize with 2025-06-18 whatever revision the client asks for.
- Status: **planned** · source: pr · kind: technical · effects: contract
- Plan: Factory plan step 5: "Suggested: if an MCP-Protocol-Version header is present but unsupported, answer 400; if it is absent, accept the request." Step 3: PROTOCOL_VERSION '2025-06-18'.
- Evidence and why: src/server/mcp.ts:151-157 and src/core/mcp.ts:93-104. Pinned by tests/api/mcp.test.ts:258-269 and :101-104.
- Changed lines cited: `src/server/mcp.ts:151-157`, `src/core/mcp.ts:93-104`, `tests/api/mcp.test.ts:258-269`

### Move the body of POST /api/guess unchanged into playGuess, so the web route and submit_guess share validation, tries, judging and reveal.
- Status: **planned** · source: pr · kind: technical · effects: contract
- Plan: Factory plan step 1: "Refactor with no change in behaviour. Move src/app/api/guess/route.ts:8-50 into src/server/guess.ts as playGuess ... keeping the exact check order ... Proof: tests/api/guess.test.ts and tests/api/tries.test.ts pass unchanged."
- Evidence and why: src/server/guess.ts:30-62 keeps the old order (parse, publicPuzzle, tries checked before judging, judge, record, reveal only on a solve; old src/app/api/guess/route.ts:18-50); the route is now a thin wrapper (new :4-18). Issue formatting moved to formatIssues (src/core/puzzle.ts:66-70). Behaviour held per the unchanged guess and tries suites (green in CI at 8899ce5) and parity tests tests/api/mcp.test.ts:336-356.
- Changed lines cited: `src/server/guess.ts:30-62`, `src/app/api/guess/route.ts:15-17`, `src/app/api/guess/route.ts:18-50` (old)

## Human decisions (from the ticket)
- **Hand-write a minimal stateless transport** instead of the official MCP SDK, or a server that keeps sessions and event streams. The ticket rules out new dependencies and asks for a stateless transport, matching a deployment that keeps no server-side state. (source: Issue 8: Let agents play: MCP endpoint; implemented: True; `src/core/mcp.ts:3-10`, `src/app/api/mcp/route.ts:4-8`)
- **Reuse the existing judge, schedule, search and tries code** instead of a separate guess path written for agents. One code path keeps validation, limits, verdicts and reveals identical on both doors, which is what the parity criterion asks for. (source: Issue 8: Let agents play: MCP endpoint; implemented: True; `src/server/guess.ts:30-62`, `src/app/api/guess/route.ts:15-17`, `src/server/puzzles.ts:37-48`)
- **Enforce tries per puzzle exactly as the web does** instead of a separate or per-connection budget for agents. The house rule says the server owns the limits; sharing the signed cookie means a budget spent on one door is spent on the other. (source: Issue 8 notes and house rule 1; implemented: True; `src/server/mcp.ts:82-88`, `tests/api/mcp.test.ts:401-409`)
- **Answer GET with 405** instead of opening a server-to-client event stream. A stateless server has nothing to push, and the ticket allows a 405. (source: Issue 8: Let agents play: MCP endpoint; implemented: True; `src/app/api/mcp/route.ts:26-32`, `tests/api/mcp.test.ts:190-194`)

## Contract changes
- **POST /api/mcp: MCP Streamable HTTP, protocol 2025-06-18**: added: initialize, ping, tools/list, tools/call; notifications and well-formed replies get 202; GET answers 405 (reaches: new)
- **Origin admission on /api/mcp**: added: any request with an Origin header gets 403 -32600 before the body is read, the site's own origin included (reaches: browser pages and browser-hosted MCP clients (no caller in the repo today))
- **JSON-RPC batches on /api/mcp**: added: a JSON array body gets 400 -32600; nothing in it is judged and no cookie is set (reaches: new)
- **mt_tries_<puzzleId> signed cookie**: changed: also written by MCP submit_guess; one budget shared with POST /api/guess both ways (reaches: MCP clients with a cookie jar; web players' cookie format unchanged)
- **POST /api/guess**: changed internally: body moved into the shared playGuess, responses intended unchanged; existing guess and tries tests untouched (reaches: all)
- **GET /api/puzzles**: changed internally: result shaping moved into searchArchive, same fields (reaches: all)
- **Guess input schema**: added field descriptions, published as submit_guess's inputSchema; validation unchanged (reaches: new)

## Questions for the reviewer
- **Is an agents-only endpoint the policy you want, given that it also locks out browser-hosted MCP clients and any future page of the site?** Options: Keep it: no page calls the endpoint, and agents send no Origin; Replace it with an allow-list of configured site origins before any page needs it; Keep it, and correct the pull request description that still says other hosts only
- **Is the cookie-only budget acceptable for agents, the audience least likely to keep a cookie jar?** Options: Accept it, as the readme documents for people clearing cookies; Ask for a follow-up ticket on server-side limiting for agents

## Qodo findings
- [medium/security] **Rebound browser origins reach the tools** (Qodo id `4e38470e-bba4-4524-8e1a-8e18bef159f8`, raised on `d408aa1` at `src/server/mcp.ts:189`): status resolved, closed as implemented. `allowedOrigin` compares only the host in `Origin` with the host in `request.url`, rather than checking the full origin against a trusted server origin. If a deployment accepts an attacker-controlled hostname after DNS rebinding, both values contain that hostname and the browser request reaches MCP dispatch; a different scheme on the same host also passes.
  - Local stance: **agree**. Valid on the first head: allowedOrigin compared new URL(origin).host with new URL(request.url).host, and after DNS rebinding both carry the attacker's hostname, so the check passed. Fixed in 8899ce5 by refusing every Origin (src/server/mcp.ts:189-191) with tests at tests/api/mcp.test.ts:278-295. Qodo's run 2253910 at 8899ce5 is complete and marks it implemented. Practical damage was low for this game (no accounts; a rebound page carries no Mothtape cookies), but the transport spec requires the check.

## Sources
- [Issue 8: Let agents play: MCP endpoint](https://github.com/mothtape/mothtape/issues/8): Goal and five acceptance criteria (MCP tools at /api/mcp, parity with POST /api/guess, no spoilers, future equals unknown, one valid and one invalid call per tool in tests); notes: no new dependencies, hand-written stateless Streamable HTTP, protocol 2025-06-18, GET may answer 405, reuse existing modules, tries enforced like the HTTP API. Read via qodo read codebase get-issue.
- Issue 8 comments: the factory's investigation and plan **[unavailable]**: Unavailable: the managed catalog has no issue-comment read (get-issue returns the body only; get-change-context answers MT-NOT-FOUND for an issue). The plan as republished in the PR body was used instead; the investigation's batching concern is known only from that plan's 'the edge case' wording.
- [PR 14 description: AC table, plan, local gate rounds, run record](https://github.com/mothtape/mothtape/pull/14): Written by the factory at the first head; its Decisions section predates the Origin fix. Contains the plan (steps 1-10), the AC-to-test table, three local Qodo gate rounds (M, M, pass) and the run record.
- [Qodo PR summary with Merge Risk for 8899ce5](https://github.com/mothtape/mothtape/pull/14#issuecomment-7320503684): Merge Risk Medium (blast radius, behavioral complexity and potential damage each Medium), assessed on commit 8899ce5; alternative approach noted: the official MCP SDK, excluded by the ticket.
- [Review Resolver comment: Origin fix](https://github.com/mothtape/mothtape/pull/14#issuecomment-7321574320): Fixed the medium finding by refusing any Origin; tests and README updated; 78 of 78 unit tests; e2e left to CI.
- [MCP 2025-06-18: transports](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports) **[not fetched]**: Cited by Qodo's finding for the Origin requirement; not fetched in this review.
- Issue 8 comments: the factory's investigation and plan **[unavailable]**: Unavailable: the managed catalog has no issue-comment read (get-issue returns the body only; get-change-context answers MT-NOT-FOUND for an issue). The plan as republished in the PR body was used instead; the investigation's batching concern is known only from that plan's 'the edge case' wording.

---

## Merge Risk Report: Agents can play the daily puzzle

Merge Risk: Medium
A wrong verdict or a mis-spent budget is recoverable by clearing the cookie; an early reveal would be a spoiler for that player.
Medium because a failure in the shared guess path would be recoverable and would reach one subsystem.
Review effort: Complete review, aimed by the factors.
Rules: er-v1 (two tables; findings never feed the factors).

## Shared guess path · Medium
PRs: mothtape/mothtape#14
- Blast radius: Medium. One subsystem, guessing, but it is the core path every web player and every agent uses.
- Potential damage: Medium. A wrong verdict or a mis-spent budget is recoverable by clearing the cookie; an early reveal would be a spoiler for that player.
- Complexity: Medium. Ordered checks with signed cookie state: secret, parse, public puzzle, budget before judging, judge, record, reveal only on a solve.
- Decided by: er-v1.T1.medium-medium → er-v1.T2.medium-medium
- Reaches: every web guess; every MCP submit_guess
- To lower it: close the gap — no e2e or live smoke run locally by the factory; CI e2e passed

## Answers and future puzzles on the new door · Medium
PRs: mothtape/mothtape#14
- Blast radius: Medium. The answer of the day is shared by every player, but the exposure is limited to the three tools.
- Potential damage: Medium. A leaked answer or tomorrow's ticket spoils that day's game for anyone who sees it; the game has no accounts, money or personal data, and a spoiled day is recovered by moving on or swapping the puzzle.
- Complexity: Low. One reveal branch on a solve, and every tool reads through the same today-scoped helpers.
- Decided by: er-v1.T1.medium-medium → er-v1.T2.medium-low
- Reaches: daily puzzle answer; future puzzle titles

## Tries budget for agents · Low
PRs: mothtape/mothtape#14
- Blast radius: Small. Only the agent doing it; there are no accounts or leaderboard to distort.
- Potential damage: Low. Unfair play for that one caller; no data, money or other players are touched.
- Complexity: Low. One cookie read and one cookie write per request, with batches refused up front.
- Decided by: er-v1.T1.small-low → er-v1.T2.low-low
- Reaches: MCP clients without a cookie jar
- To lower it: close the gap — no server-side limit for cookieless clients

## Origin admission · Low
PRs: mothtape/mothtape#14
- Blast radius: Small. One endpoint, used today only by agents and command-line clients.
- Potential damage: Low. A rebound page carries no Mothtape cookies and an answer needs a solve, so the worst case is playing from the victim's network.
- Complexity: Low. A single header presence check before the body is read.
- Decided by: er-v1.T1.small-low → er-v1.T2.low-low
- Reaches: browser pages; browser-hosted MCP clients
- To lower it: close the gap — no allow-list if a page ever needs the endpoint

## Reading plan (launcher `plan` output)
```text
mothtape/mothtape#14: deep-read 43, read 405 of 1005 changed lines
  deep  src/app/api/mcp/route.ts:1-32  32 lines  the story points here  [Transport edge: Origin, batches, versions]
  deep  src/app/api/guess/route.ts:15-17  3 lines  the story points here  [One guess engine for both doors]
  deep  src/server/puzzles.ts:11-49  8 lines  the story points here  [Archive search moved to the server]
  read  src/app/api/guess/route.ts:18-50 (old)  25 lines  code  [One guess engine for both doors]
  read  src/core/puzzle.ts:59-70  9 lines  code  [One guess engine for both doors]
  read  src/core/puzzle.ts:59-61 (old)  3 lines  code  [One guess engine for both doors]
  read  src/server/guess.ts:1-62  54 lines  code  [One guess engine for both doors]
  read  src/server/tries.ts:39-45  6 lines  code  [One guess engine for both doors]
  read  src/app/api/puzzles/route.ts:7-7  1 lines  code  [Archive search moved to the server]
  read  src/app/api/puzzles/route.ts:8-18 (old)  3 lines  code  [Archive search moved to the server]
  read  src/core/mcp.ts:1-113  113 lines  code  [JSON-RPC wire format]
  read  src/server/mcp.ts:1-137  137 lines  code  [Tools and dispatch]
  read  src/server/mcp.ts:138-191  54 lines  code  [Transport edge: Origin, batches, versions]
  skim     19 lines  docs  (documentation only)
  skip    492 lines  tests, additive  (only new test lines · 3 check(s) ran and passed · the walkthrough lists them by name)
  skip     32 lines  moved, unchanged  (identical after normalization (guess.ts:52))
  skip     12 lines  imports, comments, docstrings  (a run of changed lines with no code in it)
  skip      2 lines  old side of a rewrite  (the new side has its rewritten version; read that)
```
