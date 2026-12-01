import type { HttpClient } from "../lib/http-client";

export type CurrencyPair = { base: string; quote: string };

export type RatesDeps = {
  http: HttpClient;
};

export class RatesHttpError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`rates provider answered ${status}`);
    this.status = status;
  }
}

export async function getRate(pair: CurrencyPair, deps: RatesDeps): Promise<number> {
  const res = await deps.http.get(`/v1/rates/${pair.base}/${pair.quote}`);
  if (res.status !== 200) throw new RatesHttpError(res.status);
  return (res.body as { rate: number }).rate;
}
