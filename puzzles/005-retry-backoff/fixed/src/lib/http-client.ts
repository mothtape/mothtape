export type HttpResponse = {
  status: number;
  /** Header names are lower-cased. */
  headers: Record<string, string>;
  body: unknown;
};

/** Thrown when a request gets no response at all: DNS failure, reset, timeout. */
export class NetworkError extends Error {
  override name = "NetworkError";
}

export type HttpClient = {
  get(path: string): Promise<HttpResponse>;
};
