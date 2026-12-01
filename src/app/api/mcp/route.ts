import { RPC_ERROR, rpcError } from "@/core/mcp";
import { allowedOrigin, handleMcpMessage } from "@/server/mcp";

/**
 * POST /api/mcp: Mothtape over MCP, Streamable HTTP transport, stateless. One JSON-RPC message per
 * POST, one JSON response per request, no sessions. See src/server/mcp.ts for the tools.
 */
export async function POST(request: Request) {
  if (!allowedOrigin(request)) {
    return Response.json(rpcError(null, RPC_ERROR.invalidRequest, "Forbidden origin"), { status: 403 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json(rpcError(null, RPC_ERROR.parseError, "Parse error: body must be JSON"), { status: 400 });
  }

  const reply = handleMcpMessage(request, raw);
  if (reply.body === null) return new Response(null, { status: reply.status });
  const headers = reply.setCookie ? { "set-cookie": reply.setCookie } : undefined;
  return Response.json(reply.body, { status: reply.status, headers });
}

/** There is no server-to-client SSE stream to open, which the transport answers with 405. */
export function GET() {
  return Response.json(rpcError(null, RPC_ERROR.invalidRequest, "Method not allowed: POST JSON-RPC messages"), {
    status: 405,
    headers: { allow: "POST" },
  });
}
