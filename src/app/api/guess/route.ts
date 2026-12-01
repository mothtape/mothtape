import { playGuess } from "@/server/guess";
import { missingSecretResponse, triesSecret } from "@/server/tries";

export async function POST(request: Request) {
  const secret = triesSecret();
  if (!secret) return missingSecretResponse();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_body", issues: ["body must be JSON"] }, { status: 400 });
  }

  const outcome = playGuess(request, body, secret);
  const headers = outcome.setCookie ? { "set-cookie": outcome.setCookie } : undefined;
  return Response.json(outcome.body, { status: outcome.status, headers });
}
