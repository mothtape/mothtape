import { z } from "zod";

/*
 * The JSON-RPC side of Mothtape's MCP endpoint: a minimal, stateless Streamable HTTP server.
 * Every POST carries exactly one JSON-RPC message and every request is answered with one JSON
 * object. No SSE streams, no sessions, no batches. Pure: the route does the I/O.
 */

/** The only MCP revision this server speaks. */
export const PROTOCOL_VERSION = "2025-06-18";

export const SERVER_INFO = { name: "mothtape", version: "0.1.0" } as const;

export const RPC_ERROR = {
  parseError: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internalError: -32603,
} as const;

/** MCP forbids a null id on requests. */
export const RequestId = z.union([z.string(), z.number()]);
export type RequestId = z.infer<typeof RequestId>;

/**
 * A request (with an id) or a notification (without one). A message that also carries `result` or
 * `error` is a reply and a call at once, which JSON-RPC does not allow, so it is never dispatched.
 */
const Call = z.object({
  jsonrpc: z.literal("2.0"),
  id: RequestId.optional(),
  method: z.string().min(1),
  params: z.record(z.string(), z.unknown()).optional(),
  result: z.never().optional(),
  error: z.never().optional(),
});

/**
 * A client's reply to a server request: exactly one of `result` (an MCP Result, always an object) or
 * `error` (an integer code and a message), with the id of the request it answers and nothing else.
 */
const Reply = z.union([
  z.strictObject({ jsonrpc: z.literal("2.0"), id: RequestId, result: z.record(z.string(), z.unknown()) }),
  z.strictObject({
    jsonrpc: z.literal("2.0"),
    id: RequestId,
    error: z.object({ code: z.number().int(), message: z.string(), data: z.unknown().optional() }),
  }),
]);

export type Incoming =
  | { kind: "request"; id: RequestId; method: string; params: Record<string, unknown> }
  | { kind: "notification"; method: string }
  | { kind: "response" }
  | { kind: "invalid"; id: RequestId | null };

/** The id of a message, when it has a usable one, so an error can still be matched to its request. */
function idOf(raw: unknown): RequestId | null {
  if (typeof raw !== "object" || raw === null || !("id" in raw)) return null;
  const id = RequestId.safeParse(raw.id);
  return id.success ? id.data : null;
}

/** Sorts one parsed JSON body into a request, a notification, a response, or something that is not JSON-RPC. */
export function classifyMessage(raw: unknown): Incoming {
  const call = Call.safeParse(raw);
  if (call.success) {
    const { id, method, params } = call.data;
    return id === undefined ? { kind: "notification", method } : { kind: "request", id, method, params: params ?? {} };
  }
  return Reply.safeParse(raw).success ? { kind: "response" } : { kind: "invalid", id: idOf(raw) };
}

export type RpcResult = { jsonrpc: "2.0"; id: RequestId; result: unknown };
export type RpcError = { jsonrpc: "2.0"; id: RequestId | null; error: { code: number; message: string; data?: unknown } };

export function rpcResult(id: RequestId, result: unknown): RpcResult {
  return { jsonrpc: "2.0", id, result };
}

export function rpcError(id: RequestId | null, code: number, message: string, data?: unknown): RpcError {
  return { jsonrpc: "2.0", id, error: data === undefined ? { code, message } : { code, message, data } };
}

export const InitializeParams = z.object({ protocolVersion: z.string() });

export const ToolCallParams = z.object({
  name: z.string(),
  arguments: z.record(z.string(), z.unknown()).optional(),
});

/** The answer to `initialize`. Only one revision is supported, so it is the answer to any requested one. */
export function initializeResult() {
  return {
    protocolVersion: PROTOCOL_VERSION,
    capabilities: { tools: { listChanged: false } },
    serverInfo: SERVER_INFO,
    instructions:
      "Mothtape is a daily code-review game. Call get_today_puzzle, find the one line of the diff that hides " +
      "the problem, then call submit_guess with that line and its kind (bug, rule or requirement). Three tries " +
      "per puzzle; only misses spend one. The answer is revealed only once the puzzle is solved.",
  };
}

/** A tool's answer: the JSON as text for older clients, and the same object as structured content. */
export function toolResult(content: object, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(content) }],
    structuredContent: content,
    isError,
  };
}
