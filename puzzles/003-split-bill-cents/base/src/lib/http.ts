export type HttpResult = {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
};

export function httpError(status: number, code: string, headers?: Record<string, string>): HttpResult {
  return { status, body: { error: code }, headers };
}
