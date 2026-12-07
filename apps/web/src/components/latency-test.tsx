'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProviderId } from '@portfolio/content';
import { config } from '@/lib/config';
import { awsRegionName, cloudflareColoName, vercelRegionName } from '@/lib/locations';
import { niceMax, roundMs, summarise, type ProbeSample, type ProbeSummary } from '@/lib/probe';
import { ChevronDown } from './icons';
import { ProviderDot } from './provider';
import { cx } from './ui';

/** One request opens the connection, then these many more give the typical time. */
const FOLLOW_UPS = 5;
const TIMEOUT_MS = 6000;

interface Target {
  id: ProviderId;
  name: string;
  service: string;
  url: string | null;
  headers?: Record<string, string>;
  /** Reads where the answer came from, and whether it needed a cold start, out of the response body. */
  locate: (body: Record<string, unknown> | null) => { where: string | null; cold: boolean | null };
}

const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const flag = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

const targets: Target[] = [
  {
    id: 'vercel',
    name: 'Vercel',
    service: 'Vercel Function',
    url: '/api/ping',
    locate: (b) => ({ where: vercelRegionName(text(b?.region)) ?? 'Local server', cold: flag(b?.cold) }),
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    service: 'Worker',
    url: config.edgeUrl ? `${config.edgeUrl}/ping` : null,
    locate: (b) => ({ where: cloudflareColoName(text(b?.colo)), cold: null }),
  },
  {
    id: 'supabase',
    name: 'Supabase',
    service: 'Postgres through the Data API',
    url: config.supabaseUrl ? `${config.supabaseUrl}/rest/v1/rpc/ping` : null,
    headers: config.supabaseKey ? { apikey: config.supabaseKey } : undefined,
    locate: () => ({ where: awsRegionName(config.supabaseRegion), cold: null }),
  },
  {
    id: 'aws',
    name: 'AWS',
    service: 'Lambda function URL',
    url: config.contactUrl ? `${config.contactUrl}/ping` : null,
    locate: (b) => ({ where: awsRegionName(text(b?.region)), cold: flag(b?.cold) }),
  },
];

type Result =
  | { state: 'off' }
  | { state: 'waiting' }
  | { state: 'running' | 'done'; samples: ProbeSample[]; summary: ProbeSummary; where: string | null; cold: boolean | null };

const initial = (): Record<ProviderId, Result> =>
  Object.fromEntries(targets.map((t) => [t.id, t.url ? { state: 'waiting' } : { state: 'off' }])) as Record<ProviderId, Result>;

async function timeRequest(target: Target): Promise<{ sample: ProbeSample; body: Record<string, unknown> | null }> {
  const start = performance.now();
  try {
    const response = await fetch(target.url!, {
      cache: 'no-store',
      headers: target.headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    return { sample: { ms: performance.now() - start, ok: response.ok }, body };
  } catch {
    return { sample: { ms: performance.now() - start, ok: false }, body: null };
  }
}

export function LatencyTest() {
  const [results, setResults] = useState<Record<ProviderId, Result>>(initial);
  const [running, setRunning] = useState<ProviderId | null>(null);
  const [runs, setRuns] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const busy = useRef(false);

  const run = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setResults(initial());
    // One platform at a time, so the requests do not compete with each other for the connection.
    for (const target of targets) {
      if (!target.url) continue;
      setRunning(target.id);
      const samples: ProbeSample[] = [];
      let where: string | null = null;
      let cold: boolean | null = null;
      for (let i = 0; i <= FOLLOW_UPS; i++) {
        const { sample, body } = await timeRequest(target);
        samples.push(sample);
        if (sample.ok && where === null) {
          const found = target.locate(body);
          where = found.where;
          if (i === 0) cold = found.cold;
        }
        const state = i === FOLLOW_UPS ? 'done' : 'running';
        const snapshot = [...samples];
        setResults((prev) => ({ ...prev, [target.id]: { state, samples: snapshot, summary: summarise(snapshot), where, cold } }));
      }
    }
    setRunning(null);
    setRuns((n) => n + 1);
    busy.current = false;
  }, []);

  // Start the first run when the test scrolls into view.
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          void run();
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [run]);

  const typical = (r: Result): number | null => (r.state === 'running' || r.state === 'done' ? r.summary.warmMedianMs : null);
  const scaleMax = niceMax(targets.map((t) => typical(results[t.id])).filter((v): v is number => v !== null));
  const ticks = [0, scaleMax / 2, scaleMax];
  const runningName = targets.find((t) => t.id === running)?.name;

  return (
    <div ref={root} className="rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <p className="text-sm text-ink-2" aria-live="polite">
          {runningName ? `Testing ${runningName}…` : runs > 0 ? 'Finished. Times are from your browser.' : 'Ready to test'}
        </p>
        <button
          type="button"
          onClick={() => void run()}
          disabled={running !== null}
          className="inline-flex h-9 items-center rounded-lg border border-line-strong px-3.5 text-sm font-medium transition-colors hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-50"
        >
          {runs > 0 ? 'Run again' : 'Run test'}
        </button>
      </div>

      <div className="px-5 pt-5 pb-4">
        <ul className="space-y-1">
          {targets.map((target) => {
            const result = results[target.id];
            const value = typical(result);
            const measured = result.state === 'running' || result.state === 'done' ? result : null;
            return (
              <li
                key={target.id}
                tabIndex={measured ? 0 : undefined}
                className="group relative grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_4.5rem] items-center gap-x-3 rounded-lg py-2 sm:grid-cols-[10rem_minmax(0,1fr)_5rem]"
              >
                <div className="min-w-0">
                  <span className="flex items-center gap-2 text-[15px] font-medium">
                    <ProviderDot id={target.id} />
                    {target.name}
                  </span>
                  <span className="mt-0.5 block truncate pl-[18px] text-[13px] text-ink-3">
                    {result.state === 'off' ? 'Not connected' : measured?.where ?? ' '}
                  </span>
                </div>

                <div className="relative h-8">
                  {ticks.map((tick) => (
                    <span
                      key={tick}
                      aria-hidden
                      className="absolute inset-y-0 w-px bg-grid"
                      style={{ left: `${(tick / scaleMax) * 100}%` }}
                    />
                  ))}
                  {value !== null ? (
                    <span
                      aria-hidden
                      className="absolute top-1/2 left-0 h-3.5 -translate-y-1/2 rounded-r-[4px] transition-[width] duration-300"
                      style={{ width: `${Math.max((value / scaleMax) * 100, 0.8)}%`, background: `var(--${target.id})` }}
                    />
                  ) : result.state === 'running' || (result.state === 'waiting' && running === target.id) ? (
                    <span aria-hidden className="absolute top-1/2 left-0 h-3.5 w-10 -translate-y-1/2 animate-pulse rounded-r-[4px] bg-sunken" />
                  ) : null}
                </div>

                <span className="text-right font-mono text-sm text-ink tabular">
                  {result.state === 'off' ? '–' : value !== null ? roundMs(value) : measured ? '…' : ''}
                </span>

                {measured ? (
                  <div
                    role="tooltip"
                    className="pointer-events-none absolute right-0 bottom-full z-10 mb-1 w-64 rounded-lg border border-line-strong bg-surface p-3 text-[13px] opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                  >
                    <p className="font-medium">
                      {target.name} {target.service}
                    </p>
                    <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-ink-2">
                      <dt>Answered from</dt>
                      <dd className="text-right text-ink">{measured.where ?? 'Unknown'}</dd>
                      <dt>First request</dt>
                      <dd className="text-right font-mono text-ink tabular">{roundMs(measured.summary.firstMs)}</dd>
                      <dt>Typical, next {FOLLOW_UPS}</dt>
                      <dd className="text-right font-mono text-ink tabular">{roundMs(measured.summary.warmMedianMs)}</dd>
                      <dt>Fastest</dt>
                      <dd className="text-right font-mono text-ink tabular">{roundMs(measured.summary.minMs)}</dd>
                    </dl>
                    {measured.cold ? <p className="mt-2 text-ink-2">The first request started a new instance, a cold start.</p> : null}
                    {measured.summary.failures > 0 ? (
                      <p className="mt-2 text-ink-2">
                        {measured.summary.failures} of {measured.samples.length} requests failed.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>

        <div aria-hidden className="mt-1 grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_4.5rem] gap-x-3 sm:grid-cols-[10rem_minmax(0,1fr)_5rem]">
          <span />
          <div className="relative h-5 font-mono text-[11px] text-ink-3 tabular">
            {ticks.map((tick, i) => (
              <span
                key={tick}
                className={cx('absolute top-1 whitespace-nowrap', i === 0 ? '' : i === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2')}
                style={{ left: `${(tick / scaleMax) * 100}%` }}
              >
                {tick} ms
              </span>
            ))}
          </div>
        </div>
      </div>

      <details className="group border-t border-line">
        <summary className="flex items-center justify-between px-5 py-3 text-sm text-ink-2 hover:text-ink">
          Show as a table
          <ChevronDown size={16} className="transition-transform group-open:rotate-180" />
        </summary>
        <div className="overflow-x-auto px-5 pb-4">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead className="text-ink-2">
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-4 font-medium">Platform</th>
                <th scope="col" className="py-2 pr-4 font-medium">Answered from</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">First request</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">Typical</th>
                <th scope="col" className="py-2 text-right font-medium">Fastest</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular">
              {targets.map((target) => {
                const result = results[target.id];
                const m = result.state === 'running' || result.state === 'done' ? result : null;
                return (
                  <tr key={target.id} className="border-b border-line last:border-b-0">
                    <th scope="row" className="py-2 pr-4 font-sans font-medium">{target.name}</th>
                    <td className="py-2 pr-4 font-sans text-ink-2">
                      {result.state === 'off' ? 'Not connected' : m?.where ?? '–'}
                    </td>
                    <td className="py-2 pr-4 text-right">
                      {roundMs(m?.summary.firstMs ?? null)}
                      {m?.cold ? <span className="font-sans text-ink-3"> cold</span> : null}
                    </td>
                    <td className="py-2 pr-4 text-right">{roundMs(m?.summary.warmMedianMs ?? null)}</td>
                    <td className="py-2 text-right">{roundMs(m?.summary.minMs ?? null)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
