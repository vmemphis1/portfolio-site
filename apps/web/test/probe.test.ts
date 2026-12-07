import { describe, expect, it } from 'vitest';
import { median, niceMax, roundMs, summarise } from '@/lib/probe';

describe('median', () => {
  it('handles empty, odd and even lists', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe('summarise', () => {
  it('reports the first request on its own and the median of the rest', () => {
    const summary = summarise([
      { ms: 300, ok: true },
      { ms: 40, ok: true },
      { ms: 60, ok: true },
      { ms: 50, ok: true },
    ]);
    expect(summary).toEqual({ firstMs: 300, warmMedianMs: 50, minMs: 40, failures: 0 });
  });

  it('leaves failed requests out of the timings and counts them', () => {
    const summary = summarise([
      { ms: 6000, ok: false },
      { ms: 45, ok: true },
      { ms: 999, ok: false },
    ]);
    expect(summary).toEqual({ firstMs: null, warmMedianMs: 45, minMs: 45, failures: 2 });
  });

  it('copes with no samples', () => {
    expect(summarise([])).toEqual({ firstMs: null, warmMedianMs: null, minMs: null, failures: 0 });
  });
});

describe('roundMs', () => {
  it('rounds and labels milliseconds', () => {
    expect(roundMs(41.6)).toBe('42 ms');
    expect(roundMs(null)).toBe('–');
  });
});

describe('niceMax', () => {
  it('picks the next round number for the chart scale', () => {
    expect(niceMax([])).toBe(50);
    expect(niceMax([12, 38])).toBe(50);
    expect(niceMax([51])).toBe(100);
    expect(niceMax([240])).toBe(300);
    expect(niceMax([12_500])).toBe(20_000);
  });
});
