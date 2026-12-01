import { NetworkError, type HttpClient } from "../lib/http-client";

export type CurrencyPair = { base: string; quote: string };

export type RatesDeps = {
  http: HttpClient;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
};

const MAX_RETRIES = 4;
const BASE_DELAY_MS = 200;
const MAX_DELAY_MS = 1_000;

export class RatesHttpError extends Error {
  readonly status: number;
  readonly retryAfter: string | undefined;

  constructor(status: number, retryAfter?: string) {
    super(`rates provider answered ${status}`);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export async function getRate(pair: CurrencyPair, deps: RatesDeps): Promise<number> {
  for (let retry = 0; ; retry++) {
    try {
      return await fetchRate(pair, deps.http);
    } catch (err) {
      if (retry === MAX_RETRIES || !isTransient(err)) throw err;
      await deps.sleep(retryDelay(retry, err, deps.random));
    }
  }
}

async function fetchRate(pair: CurrencyPair, http: HttpClient): Promise<number> {
  const res = await http.get(`/v1/rates/${pair.base}/${pair.quote}`);
  if (res.status !== 200) throw new RatesHttpError(res.status, res.headers["retry-after"]);
  return (res.body as { rate: number }).rate;
}

function isTransient(err: unknown): boolean {
  if (err instanceof NetworkError) return true;
  return err instanceof RatesHttpError && (err.status === 429 || (err.status >= 500 && err.status <= 599));
}

function retryDelay(retry: number, err: unknown, random: () => number): number {
  const backoff = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** retry);
  const jittered = Math.round(random() * backoff);
  const floor = err instanceof RatesHttpError ? retryAfterMs(err.retryAfter) : 0;
  return Math.max(jittered, floor);
}

function retryAfterMs(header: string | undefined): number {
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
}
