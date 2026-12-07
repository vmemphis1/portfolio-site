/** Statistics for the latency test. Kept free of React so they can be unit tested. */
export interface ProbeSample {
  ms: number;
  ok: boolean;
}

export interface ProbeSummary {
  firstMs: number | null;
  warmMedianMs: number | null;
  minMs: number | null;
  failures: number;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The first request pays for DNS, the TLS handshake and any cold start, so it is reported on its own.
 * The median of the rest shows the steady state.
 */
export function summarise(samples: ProbeSample[]): ProbeSummary {
  const ok = samples.filter((s) => s.ok).map((s) => s.ms);
  const first = samples[0]?.ok ? samples[0].ms : null;
  const warm = samples.slice(1).filter((s) => s.ok).map((s) => s.ms);
  return {
    firstMs: first,
    warmMedianMs: median(warm),
    minMs: ok.length ? Math.min(...ok) : null,
    failures: samples.length - ok.length,
  };
}

export const roundMs = (ms: number | null): string => (ms === null ? '–' : `${Math.round(ms)} ms`);

/** The smallest round number at or above the largest value, so the chart's scale reads cleanly. */
export function niceMax(values: number[]): number {
  const top = Math.max(0, ...values);
  const steps = [50, 100, 200, 300, 500, 1000, 2000, 5000, 10000];
  return steps.find((step) => step >= top) ?? Math.ceil(top / 10000) * 10000;
}
