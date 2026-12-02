import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { POST, GET } = await import("@/app/api/mcp/route");
const { POST: guessPOST } = await import("@/app/api/guess/route");
const { GET: searchGET } = await import("@/app/api/puzzles/route");
const { answerFor } = await import("@/server/puzzles");

const HIT = { puzzleId: "001", file: "src/export/handler.ts", line: 17, type: "requirement" };
const MISSES = [14, 15, 16].map((line) => ({ ...HIT, line }));
const BAD_GUESSES = [{}, { ...HIT, type: "style" }, { ...HIT, line: -1 }, { ...HIT, puzzleId: "1" }, { ...HIT, line: "17" }];
const COOKIE = "mt_tries_001";

type ToolResult = {
  content: { type: string; text: string }[];
  structuredContent: Record<string, unknown> & { error?: string };
  isError: boolean;
};

let nextId = 1;

function send(body: string, headers: Record<string, string> = {}, url = "http://test/api/mcp") {
  return POST(
    new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
      body,
    }),
  );
}

function cookieHeader(cookie?: string): Record<string, string> {
  return cookie ? { cookie: `${COOKIE}=${cookie}` } : {};
}

/** One JSON-RPC request, the way an MCP client sends it. */
function rpc(method: string, params?: unknown, opts: { cookie?: string; headers?: Record<string, string>; url?: string } = {}) {
  const message = { jsonrpc: "2.0", id: nextId++, method, ...(params === undefined ? {} : { params }) };
  return send(JSON.stringify(message), { ...cookieHeader(opts.cookie), ...opts.headers }, opts.url);
}

/** Calls a tool and checks the envelope every tool result shares: the text block is the structured content. */
async function call(name: string, args?: unknown, cookie?: string) {
  const res = await rpc("tools/call", { name, ...(args === undefined ? {} : { arguments: args }) }, { cookie });
  expect(res.status).toBe(200);
  const json = await res.json();
  expect(json.error).toBeUndefined();
  const result = json.result as ToolResult;
  expect(result.content).toHaveLength(1);
  expect(JSON.parse(result.content[0]!.text)).toEqual(result.structuredContent);
  return { res, json, result };
}

function httpGuess(body: unknown, cookie?: string) {
  return guessPOST(
    new Request("http://test/api/guess", {
      method: "POST",
      headers: { "content-type": "application/json", ...cookieHeader(cookie) },
      body: JSON.stringify(body),
    }),
  );
}

/** The tries cookie value a response sets. */
function cookieFrom(res: Response): string {
  const header = res.headers.get("set-cookie") ?? "";
  const match = header.match(new RegExp(`^${COOKIE}=([^;]+)`));
  if (!match?.[1]) throw new Error(`no ${COOKIE} in: ${header}`);
  return match[1];
}

/** Three misses through MCP, carrying the cookie like a client with a cookie jar. */
async function exhaust(): Promise<string> {
  let cookie: string | undefined;
  for (const miss of MISSES) cookie = cookieFrom((await call("submit_guess", miss, cookie)).res);
  return cookie!;
}

beforeEach(() => {
  process.env.MOTHTAPE_TODAY = "2026-12-01";
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/mcp: the JSON-RPC transport", () => {
  it("initializes with protocol 2025-06-18 and a tools capability, without a session", async () => {
    const res = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("mcp-session-id")).toBeNull();
    const json = await res.json();
    expect(json.jsonrpc).toBe("2.0");
    expect(json.result.protocolVersion).toBe("2025-06-18");
    expect(json.result.capabilities).toEqual({ tools: { listChanged: false } });
    expect(json.result.serverInfo.name).toBe("mothtape");
  });

  it("offers its own revision when the client asks for another one", async () => {
    const json = await (await rpc("initialize", { protocolVersion: "2099-01-01", capabilities: {} })).json();
    expect(json.result.protocolVersion).toBe("2025-06-18");
  });

  it("rejects initialize without a protocolVersion as invalid params", async () => {
    const json = await (await rpc("initialize", { capabilities: {} })).json();
    expect(json.error.code).toBe(-32602);
  });

  it("accepts notifications/initialized and client responses with 202 and no body", async () => {
    const note = await send(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }));
    expect(note.status).toBe(202);
    expect(await note.text()).toBe("");

    const replies = [
      { jsonrpc: "2.0", id: 7, result: {} },
      { jsonrpc: "2.0", id: "r1", result: { roots: [] } },
      { jsonrpc: "2.0", id: 8, error: { code: -32601, message: "Method not found" } },
      { jsonrpc: "2.0", id: 9, error: { code: -32603, message: "boom", data: { why: "x" } } },
    ];
    for (const reply of replies) {
      const response = await send(JSON.stringify(reply));
      expect(response.status).toBe(202);
      expect(await response.text()).toBe("");
    }
  });

  it("answers a malformed client response with 400 invalid request, not 202", async () => {
    const malformed = [
      { jsonrpc: "2.0", id: 7, result: {}, error: { code: -32603, message: "both" } },
      { jsonrpc: "2.0", id: 7, error: "nope" },
      { jsonrpc: "2.0", id: 7, error: {} },
      { jsonrpc: "2.0", id: 7, error: { code: "-32603", message: "x" } },
      { jsonrpc: "2.0", id: 7, error: { code: 1.5, message: "x" } },
      { jsonrpc: "2.0", id: 7, error: { code: -32603 } },
      { jsonrpc: "2.0", id: 7, error: null },
      { jsonrpc: "2.0", id: 7, result: null },
      { jsonrpc: "2.0", id: 7, result: 42 },
      { jsonrpc: "2.0", id: 7, result: [] },
      { jsonrpc: "2.0", id: 7, result: {}, params: {} },
      { jsonrpc: "2.0", id: null, result: {} },
      { jsonrpc: "2.0", result: {} },
      { jsonrpc: "1.0", id: 7, result: {} },
    ];
    for (const body of malformed) {
      const res = await send(JSON.stringify(body));
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await res.json()).error.code).toBe(-32600);
    }
  });

  it("refuses a message that is both a call and a reply, and judges nothing in it", async () => {
    const guess = { name: "submit_guess", arguments: HIT };
    const hybrids = [
      { jsonrpc: "2.0", id: 7, method: "tools/call", params: guess, result: {} },
      { jsonrpc: "2.0", id: 7, method: "tools/call", params: guess, error: { code: -32603, message: "x" } },
      { jsonrpc: "2.0", id: 7, method: "tools/call", params: guess, result: null },
      { jsonrpc: "2.0", method: "notifications/initialized", result: {} },
      { jsonrpc: "2.0", method: "notifications/initialized", error: { code: -32603, message: "x" } },
    ];
    for (const body of hybrids) {
      const res = await send(JSON.stringify(body));
      expect(res.status, JSON.stringify(body)).toBe(400);
      const json = await res.json();
      expect(json.error.code).toBe(-32600);
      expect(json.result).toBeUndefined();
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });

  it("answers ping with an empty result", async () => {
    const json = await (await rpc("ping")).json();
    expect(json.result).toEqual({});
  });

  it("lists exactly the three tools, each with an object input schema", async () => {
    const json = await (await rpc("tools/list")).json();
    const tools = json.result.tools as { name: string; description: string; inputSchema: Record<string, unknown> }[];
    expect(tools.map((t) => t.name)).toEqual(["get_today_puzzle", "submit_guess", "search_archive"]);
    for (const tool of tools) {
      expect(tool.description.length).toBeGreaterThan(0);
      expect(tool.inputSchema.type).toBe("object");
    }
    const guess = tools.find((t) => t.name === "submit_guess")!.inputSchema;
    expect(guess.required).toEqual(["puzzleId", "file", "line", "type"]);
    expect((guess.properties as Record<string, { enum?: string[] }>).type!.enum).toEqual(["bug", "rule", "requirement"]);
  });

  it("answers GET with 405: there is no SSE stream", async () => {
    const res = GET();
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });

  it("answers a body that is not JSON with 400 and a parse error, not a 500", async () => {
    for (const body of ["{not json", "", "]"]) {
      const res = await send(body);
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe(-32700);
    }
  });

  it("answers JSON that is not one JSON-RPC message with 400 invalid request", async () => {
    const garbage = [
      null,
      42,
      "tools/list",
      {},
      { jsonrpc: "1.0", id: 1, method: "tools/list" },
      { jsonrpc: "2.0", id: null, method: "tools/list" },
      { jsonrpc: "2.0", id: 1, method: 5 },
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: [1, 2] },
      { jsonrpc: "2.0", id: 1 },
    ];
    for (const body of garbage) {
      const res = await send(JSON.stringify(body));
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe(-32600);
    }
  });

  it("refuses a batch with 400 and judges nothing in it", async () => {
    const batch = MISSES.map((miss, i) => ({
      jsonrpc: "2.0",
      id: i + 1,
      method: "tools/call",
      params: { name: "submit_guess", arguments: miss },
    }));
    const res = await send(JSON.stringify(batch));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe(-32600);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("answers an unknown method with -32601 and the request's id", async () => {
    const res = await send(JSON.stringify({ jsonrpc: "2.0", id: "abc", method: "resources/list" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ jsonrpc: "2.0", id: "abc", error: { code: -32601 } });
  });

  it("answers an unknown tool, including inherited property names, with -32602", async () => {
    for (const name of ["reveal_answer", "constructor", "__proto__", "toString", ""]) {
      const res = await rpc("tools/call", { name, arguments: {} });
      expect(res.status).toBe(200);
      expect((await res.json()).error.code).toBe(-32602);
    }
  });

  it("answers malformed tools/call params with -32602", async () => {
    for (const params of [{}, { name: 5 }, { name: "submit_guess", arguments: 5 }, { name: "submit_guess", arguments: "x" }]) {
      const res = await rpc("tools/call", params);
      expect(res.status).toBe(200);
      expect((await res.json()).error.code).toBe(-32602);
    }
  });

  it("refuses an unsupported MCP-Protocol-Version header with 400 and accepts the negotiated one", async () => {
    const bad = await rpc("tools/list", undefined, { headers: { "mcp-protocol-version": "2024-11-05" } });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe(-32600);

    const good = await rpc("tools/list", undefined, { headers: { "mcp-protocol-version": "2025-06-18" } });
    expect(good.status).toBe(200);
    const note = await send(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }), {
      "mcp-protocol-version": "garbage",
    });
    expect(note.status).toBe(400);
  });

  it("refuses a browser page from another origin with 403", async () => {
    for (const origin of ["https://evil.example", "null", "http://test.evil.example"]) {
      const res = await rpc("tools/list", undefined, { headers: { origin } });
      expect(res.status).toBe(403);
    }
  });

  it("refuses a DNS-rebound page, whose Origin matches the host it asked for, and judges nothing", async () => {
    // After rebinding, attacker.example resolves to this server: the browser sends Origin and Host
    // http://attacker.example, and the request URL carries that host too (Next builds it from Host on
    // Vercel). A page on the server's own origin looks exactly the same, so it is refused as well.
    for (const host of ["attacker.example", "attacker.example:3000", "test"]) {
      const opts = { headers: { origin: `http://${host}` }, url: `http://${host}/api/mcp` };
      const list = await rpc("tools/list", undefined, opts);
      expect(list.status, host).toBe(403);
      expect((await list.json()).error.code).toBe(-32600);

      const guess = await rpc("tools/call", { name: "submit_guess", arguments: HIT }, opts);
      expect(guess.status, host).toBe(403);
      const json = await guess.json();
      expect(json.result).toBeUndefined();
      expect(JSON.stringify(json)).not.toContain(answerFor("001").fix);
      expect(guess.headers.get("set-cookie")).toBeNull();
    }
  });

  it("serves clients that send no Origin, as agents and CLIs do, on any host", async () => {
    for (const url of ["http://test/api/mcp", "https://mothtape.example/api/mcp"]) {
      const res = await rpc("tools/list", undefined, { url });
      expect(res.status, url).toBe(200);
    }
  });
});

describe("tools: one valid and one invalid call each", () => {
  it("get_today_puzzle returns today's puzzle with its diff", async () => {
    const { result } = await call("get_today_puzzle", {});
    expect(result.isError).toBe(false);
    const puzzle = result.structuredContent.puzzle as { id: string; diff: { path: string }[] };
    expect(puzzle.id).toBe("001");
    expect(puzzle.diff[0]!.path).toBe("src/export/handler.ts");
  });

  it("get_today_puzzle also works with no arguments at all", async () => {
    const { result } = await call("get_today_puzzle");
    expect(result.isError).toBe(false);
  });

  it("get_today_puzzle rejects unexpected arguments", async () => {
    const { result } = await call("get_today_puzzle", { foo: 1 });
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error).toBe("invalid_arguments");
  });

  it("submit_guess solves with the right guess and reveals the answer", async () => {
    const { res, result } = await call("submit_guess", HIT);
    expect(result.isError).toBe(false);
    expect(result.structuredContent).toMatchObject({
      verdict: { lineHit: true, typeHit: true, solved: true },
      triesLeft: 3,
      reveal: { answer: { file: "src/export/handler.ts", line: 17, type: "requirement" } },
    });
    expect(res.headers.get("set-cookie")).toMatch(/^mt_tries_001=[\w-]+\.[\w-]+;.*HttpOnly; SameSite=Lax/);
  });

  it("submit_guess rejects a malformed guess exactly like POST /api/guess", async () => {
    for (const bad of BAD_GUESSES) {
      const { res, result } = await call("submit_guess", bad);
      const http = await httpGuess(bad);
      expect(http.status).toBe(400);
      expect(result.isError).toBe(true);
      expect(result.structuredContent.error).toBe("invalid_body");
      expect(result.structuredContent).toEqual(await http.json());
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });

  it("submit_guess returns the same verdicts as POST /api/guess", async () => {
    const guesses = [HIT, { ...HIT, line: 16 }, { ...HIT, type: "bug" }, { ...HIT, line: 400 }, { ...HIT, puzzleId: "999" }];
    for (const guess of guesses) {
      const { result } = await call("submit_guess", guess);
      const http = await httpGuess(guess);
      expect(result.structuredContent).toEqual(await http.json());
      expect(result.isError).toBe(http.status !== 200);
    }
  });

  it("search_archive finds the export puzzle, like GET /api/puzzles", async () => {
    const { result } = await call("search_archive", { query: "rate limit" });
    expect(result.isError).toBe(false);
    const ids = (result.structuredContent.results as { id: string }[]).map((r) => r.id);
    expect(ids).toContain("001");
    const http = await (await searchGET(new Request("http://test/api/puzzles?q=rate+limit"))).json();
    expect(result.structuredContent).toEqual(http);

    const { result: byLanguage } = await call("search_archive", { language: "TypeScript" });
    expect((byLanguage.structuredContent.results as unknown[]).length).toBeGreaterThan(0);
  });

  it("search_archive rejects arguments of the wrong type, unknown names and oversized queries", async () => {
    for (const bad of [{ query: 123 }, { q: "rate" }, { query: "x".repeat(201) }]) {
      const { result } = await call("search_archive", bad);
      expect(result.isError).toBe(true);
      expect(result.structuredContent.error).toBe("invalid_arguments");
    }
  });
});

describe("submit_guess keeps the three tries, past the limit", () => {
  it("counts down triesLeft with each miss", async () => {
    let cookie: string | undefined;
    const left: number[] = [];
    for (const miss of MISSES) {
      const { res, result } = await call("submit_guess", miss, cookie);
      left.push(result.structuredContent.triesLeft as number);
      cookie = cookieFrom(res);
    }
    expect(left).toEqual([2, 1, 0]);
  });

  it("refuses a fourth guess, even the right answer, and reveals nothing", async () => {
    const cookie = await exhaust();
    for (const guess of [HIT, { ...HIT, type: "bug" }, { ...HIT, line: 400 }, ...MISSES]) {
      const { res, result } = await call("submit_guess", guess, cookie);
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toEqual({ error: "no_tries_left", triesLeft: 0, isToday: true });
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });

  it("shares one budget with POST /api/guess, both ways", async () => {
    let cookie: string | undefined;
    for (const miss of MISSES) cookie = cookieFrom(await httpGuess(miss, cookie));
    const { result } = await call("submit_guess", HIT, cookie);
    expect(result.structuredContent).toEqual({ error: "no_tries_left", triesLeft: 0, isToday: true });

    const spentOverMcp = await exhaust();
    expect((await httpGuess(HIT, spentOverMcp)).status).toBe(403);
  });

  it("does not spend a try on a line outside the diff", async () => {
    const { res, result } = await call("submit_guess", { ...HIT, line: 400 });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual({ error: "invalid_line", triesLeft: 3 });
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("treats a tampered cookie as no cookie", async () => {
    const cookie = await exhaust();
    const forged = Buffer.from(JSON.stringify({ puzzleId: "001", misses: 0, solved: false })).toString("base64url");
    const { result } = await call("submit_guess", MISSES[0], `${forged}.${cookie.split(".")[1]}`);
    expect(result.structuredContent.triesLeft).toBe(2);
  });

  it("refuses to judge in production without MOTHTAPE_SECRET, like POST /api/guess", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MOTHTAPE_SECRET", "");
    const res = await rpc("tools/call", { name: "submit_guess", arguments: HIT });
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toMatchObject({ code: -32603, message: "server_misconfigured" });
    expect(json.result).toBeUndefined();
    expect(res.headers.get("set-cookie")).toBeNull();

    // The tools that keep no tries do not need the secret.
    expect((await call("get_today_puzzle", {})).result.isError).toBe(false);
  });
});

describe("no spoilers and no future puzzles over MCP", () => {
  const answer = answerFor("001");
  const SPOILERS = [answer.explanation, answer.fix, '"reveal"', '"explanation"', '"fix"', "acceptanceIndex", "qodo"];

  function expectNoSpoilers(json: unknown) {
    const text = JSON.stringify(json).toLowerCase();
    for (const spoiler of SPOILERS) expect(text).not.toContain(spoiler.toLowerCase());
  }

  it("no tool or method returns the answer, explanation or review for an unsolved puzzle", async () => {
    const unsolved = [
      (await call("submit_guess", { ...HIT, line: 16 })).json,
      (await call("submit_guess", { ...HIT, type: "bug" })).json,
      (await call("submit_guess", { ...HIT, line: 400 })).json,
      (await call("submit_guess", { ...HIT, type: "style" })).json,
      (await call("submit_guess", HIT, await exhaust())).json,
      (await call("get_today_puzzle", {})).json,
      (await call("search_archive", {})).json,
      await (await rpc("tools/list")).json(),
      await (await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {} })).json(),
    ];
    for (const json of unsolved) expectNoSpoilers(json);
  });

  it("the spoiler check does see a solved answer, so it can fail", async () => {
    const solved = JSON.stringify((await call("submit_guess", HIT)).json);
    expect(solved).toContain(answer.fix);
    expect(solved).toContain('"explanation"');
  });

  type Hit = { id: string; title: string; date: string | null };

  function hits(result: ToolResult): Hit[] {
    expect(result.isError).toBe(false);
    return result.structuredContent.results as Hit[];
  }

  /** Before the first puzzle day the archive may hold practice puzzles (date null), never a dated one. */
  function expectOnlyPracticePuzzles(result: ToolResult) {
    const found = hits(result);
    for (const hit of found) expect(hit.date, `${hit.id} is dated`).toBeNull();
    expect(found.map((h) => h.id)).not.toContain("001");
  }

  it("treats a future puzzle exactly like an unknown id in every tool", async () => {
    // 2026-11-30 is the day before the first dated puzzle (001, "Rate-limit CSV exports").
    process.env.MOTHTAPE_TODAY = "2026-11-30";

    const future = await call("submit_guess", HIT);
    const unknown = await call("submit_guess", { ...HIT, puzzleId: "999" });
    expect(future.result).toEqual(unknown.result);
    expect(future.result.structuredContent).toEqual({ error: "not_found" });
    expect(future.res.headers.get("set-cookie")).toBeNull();

    // Practice puzzles are public on any day (next test), so the archive need not be empty;
    // what it must never list is a dated puzzle whose day has not come.
    const search = await call("search_archive", { query: "rate limit" });
    const archive = await call("search_archive", {});
    for (const { result } of [search, archive]) expectOnlyPracticePuzzles(result);

    const today = await call("get_today_puzzle", {});
    expect(today.result.isError).toBe(true);
    expect(today.result.structuredContent).toEqual({ error: "no_puzzle_today" });

    for (const json of [future.json, search.json, archive.json, today.json]) {
      expect(JSON.stringify(json)).not.toContain("Rate-limit CSV exports");
    }
  });

  it("lists practice puzzles (date: null) in search_archive on any day, and only them before the first puzzle day", async () => {
    async function archiveOn(day: string): Promise<Hit[]> {
      process.env.MOTHTAPE_TODAY = day;
      return hits((await call("search_archive", {})).result);
    }

    // Which puzzles are practice puzzles is data, not this test's business: take them from the response.
    const practice = await archiveOn("2026-11-30");
    expect(practice.length).toBeGreaterThan(0);
    for (const hit of practice) expect(hit.date, hit.id).toBeNull();
    expect(await (await searchGET(new Request("http://test/api/puzzles"))).json()).toEqual({ results: practice });

    // Later days add dated puzzles and keep the same practice puzzles, in the same order (last).
    for (const day of ["2026-12-01", "2027-06-01"]) {
      const later = await archiveOn(day);
      expect(later.some((h) => h.date !== null), day).toBe(true);
      expect(later.filter((h) => h.date === null), day).toEqual(practice);
    }
  });

  it("before the first puzzle day, a query matching a dated and a practice puzzle returns only the practice one", async () => {
    // On 001's day "rate" matches 001 ("Rate-limit CSV exports") and a practice puzzle; otherwise this test proves nothing.
    process.env.MOTHTAPE_TODAY = "2026-12-01";
    const onTheDay = hits((await call("search_archive", { query: "rate" })).result);
    expect(onTheDay.map((h) => h.id)).toContain("001");
    expect(onTheDay.some((h) => h.date === null), "no practice puzzle matches 'rate'").toBe(true);

    // The day before, the dated match is gone and the practice match stays: the filter is the date, not the text.
    process.env.MOTHTAPE_TODAY = "2026-11-30";
    const before = await call("search_archive", { query: "rate" });
    expectOnlyPracticePuzzles(before.result);
    expect(hits(before.result)).toEqual(onTheDay.filter((h) => h.date === null));
    expect(JSON.stringify(before.json)).not.toContain("Rate-limit CSV exports");
  });
});
