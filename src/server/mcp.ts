import "server-only";
import { z } from "zod";
import {
  classifyMessage,
  initializeResult,
  InitializeParams,
  PROTOCOL_VERSION,
  RPC_ERROR,
  rpcError,
  rpcResult,
  ToolCallParams,
  toolResult,
  type RequestId,
  type RpcError,
  type RpcResult,
} from "@/core/mcp";
import { formatIssues, Guess } from "@/core/puzzle";
import { playGuess } from "@/server/guess";
import { dailyPuzzle, searchArchive } from "@/server/puzzles";
import { reportMissingSecret, triesSecret } from "@/server/tries";

/*
 * The three MCP tools. Each one goes through the same server modules as the HTTP API (dailyPuzzle,
 * playGuess, searchArchive), so the game's rules hold whichever door a player comes in by: the
 * tries live in the same signed per-puzzle cookie, a future puzzle is an unknown one, and an answer
 * is revealed only by a solving guess.
 */

const NoArgs = z.object({}).strict();

export const SearchArgs = z
  .object({
    query: z.string().max(200).optional().describe("Words that must all appear in the title, ticket title, language or tags"),
    language: z.string().max(40).optional().describe('Only puzzles in this language, e.g. "typescript"'),
  })
  .strict();

type ToolRun = { content: object; isError: boolean; setCookie?: string };

type Tool = {
  title: string;
  description: string;
  /** Advertised in tools/list. Each tool validates its own arguments in `run`. */
  input: z.ZodType;
  /** "server_misconfigured" when the tool cannot keep the game's limits and so refuses to run. */
  run(args: Record<string, unknown>, request: Request): ToolRun | "server_misconfigured";
};

function invalidArguments(error: z.ZodError): ToolRun {
  return { content: { error: "invalid_arguments", issues: formatIssues(error, "arguments") }, isError: true };
}

/** A Map, so a tool name like "constructor" or "__proto__" is just an unknown tool. */
const TOOLS = new Map<string, Tool>([
  [
    "get_today_puzzle",
    {
      title: "Today's pull request",
      description:
        "Today's pull request: the ticket with its acceptance criteria, the team's house rules and the parsed diff. " +
        "Exactly one line on the new side of the diff hides one problem: a bug, a house-rule violation or an unmet " +
        "acceptance criterion. Takes no arguments.",
      input: NoArgs,
      run(args) {
        const parsed = NoArgs.safeParse(args);
        if (!parsed.success) return invalidArguments(parsed.error);
        const puzzle = dailyPuzzle();
        return puzzle ? { content: { puzzle }, isError: false } : { content: { error: "no_puzzle_today" }, isError: true };
      },
    },
  ],
  [
    "submit_guess",
    {
      title: "Submit a guess",
      description:
        "Guess the line and the kind of problem in a puzzle. The same rules and verdicts as POST /api/guess: three " +
        "tries per puzzle, only misses spend one, a line outside the diff spends nothing, and the answer, explanation " +
        "and fix are revealed only by a solving guess. The tries are kept in the mt_tries_<puzzleId> cookie the " +
        "response sets.",
      input: Guess,
      run(args, request) {
        const secret = triesSecret();
        if (!secret) return "server_misconfigured";
        // The arguments are the body of POST /api/guess, so they are validated and judged by the same code.
        const outcome = playGuess(request, args, secret);
        return { content: outcome.body, isError: outcome.status !== 200, setCookie: outcome.setCookie };
      },
    },
  ],
  [
    "search_archive",
    {
      title: "Search the archive",
      description:
        "Search the puzzles published so far by words in the title, ticket title, language or tags, newest first. " +
        "Returns ids and titles, never answers.",
      input: SearchArgs,
      run(args) {
        const parsed = SearchArgs.safeParse(args);
        if (!parsed.success) return invalidArguments(parsed.error);
        return { content: { results: searchArchive({ text: parsed.data.query, language: parsed.data.language }) }, isError: false };
      },
    },
  ],
]);

function toolList() {
  return {
    tools: [...TOOLS].map(([name, tool]) => ({
      name,
      title: tool.title,
      description: tool.description,
      inputSchema: z.toJSONSchema(tool.input, { io: "input" }),
    })),
  };
}

/** The HTTP answer to one MCP message. A null body means 202 Accepted with nothing to say. */
export type McpReply = { status: number; body: RpcResult | RpcError | null; setCookie?: string };

function callTool(id: RequestId, params: Record<string, unknown>, request: Request): McpReply {
  const call = ToolCallParams.safeParse(params);
  if (!call.success) {
    return { status: 200, body: rpcError(id, RPC_ERROR.invalidParams, "Invalid params", formatIssues(call.error, "params")) };
  }
  const tool = TOOLS.get(call.data.name);
  if (!tool) return { status: 200, body: rpcError(id, RPC_ERROR.invalidParams, `Unknown tool: ${call.data.name}`) };

  const run = tool.run(call.data.arguments ?? {}, request);
  if (run === "server_misconfigured") {
    reportMissingSecret();
    return { status: 500, body: rpcError(id, RPC_ERROR.internalError, "server_misconfigured") };
  }
  return { status: 200, body: rpcResult(id, toolResult(run.content, run.isError)), setCookie: run.setCookie };
}

/**
 * Answers one JSON-RPC message posted to /api/mcp. Requests get a JSON-RPC response; notifications and
 * responses get 202 with no body; anything that is not one JSON-RPC message, a batch included, gets 400.
 */
export function handleMcpMessage(request: Request, raw: unknown): McpReply {
  if (Array.isArray(raw)) {
    return { status: 400, body: rpcError(null, RPC_ERROR.invalidRequest, "Invalid Request: batches are not supported") };
  }
  const message = classifyMessage(raw);
  if (message.kind === "invalid") {
    return { status: 400, body: rpcError(message.id, RPC_ERROR.invalidRequest, "Invalid Request: expected one JSON-RPC 2.0 message") };
  }

  // Clients send the negotiated revision on every message after initialize; an unknown one is refused.
  const version = request.headers.get("mcp-protocol-version");
  const initializing = message.kind === "request" && message.method === "initialize";
  if (version !== null && version !== PROTOCOL_VERSION && !initializing) {
    const id = message.kind === "request" ? message.id : null;
    return { status: 400, body: rpcError(id, RPC_ERROR.invalidRequest, `Unsupported MCP-Protocol-Version: ${version}`) };
  }

  if (message.kind !== "request") return { status: 202, body: null };

  const { id, method, params } = message;
  switch (method) {
    case "initialize": {
      const init = InitializeParams.safeParse(params);
      if (!init.success) {
        return { status: 200, body: rpcError(id, RPC_ERROR.invalidParams, "Invalid params", formatIssues(init.error, "params")) };
      }
      return { status: 200, body: rpcResult(id, initializeResult()) };
    }
    case "ping":
      return { status: 200, body: rpcResult(id, {}) };
    case "tools/list":
      return { status: 200, body: rpcResult(id, toolList()) };
    case "tools/call":
      return callTool(id, params, request);
    default:
      return { status: 200, body: rpcError(id, RPC_ERROR.methodNotFound, `Method not found: ${method}`) };
  }
}

/**
 * Whether a request may reach the MCP endpoint. The transport requires servers to check Origin
 * against DNS rebinding, and the check is: no browser at all. Browsers send Origin on every POST,
 * and a rebound page is same-origin to the browser: its Origin, its Host and (on Vercel) the
 * request URL all name the attacker's host, so comparing Origin with the request's own host cannot
 * tell it from a real same-origin page. No Mothtape page calls this endpoint, so any Origin is
 * refused. Clients that send none (agents, CLIs) are not browsers and pass.
 */
export function allowedOrigin(request: Request): boolean {
  return request.headers.get("origin") === null;
}
