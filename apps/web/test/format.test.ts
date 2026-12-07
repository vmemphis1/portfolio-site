import { describe, expect, it } from 'vitest';
import { formatDate, plural, timeAgo } from '@/lib/format';

describe('timeAgo', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  it('describes recent and older dates in words', () => {
    expect(timeAgo('2026-12-07T08:00:00Z', now)).toBe('today');
    expect(timeAgo('2026-12-06T08:00:00Z', now)).toBe('yesterday');
    expect(timeAgo('2026-11-30T12:00:00Z', now)).toBe('7 days ago');
    expect(timeAgo('2026-10-01T12:00:00Z', now)).toBe('2 months ago');
    expect(timeAgo('2024-12-01T12:00:00Z', now)).toBe('2 years ago');
  });
});

describe('formatting', () => {
  it('uses Australian conventions', () => {
    expect(formatDate('2026-12-07T00:00:00Z')).toBe('7 Dec 2026');
    expect(plural(1, 'project')).toBe('1 project');
    expect(plural(1200, 'commit')).toBe('1,200 commits');
  });
});
