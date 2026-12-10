import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IP_MAX_REQUESTS, IP_WINDOW_MS, REPLY_TTL_MS, utcDay } from '../src/gate';
import { FakeChatGateNamespace } from './fakes';

const START = Date.parse('2026-12-10T10:00:00Z');

describe('ChatGate', () => {
  let namespace: FakeChatGateNamespace;
  const gate = () => namespace.getByName('global');
  const admit = (ipHash: string, dailyLimit = 100, replyHashes: string[] = []) =>
    gate().admit({ ipHash, replyHashes, dailyLimit });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(START);
    namespace = new FakeChatGateNamespace();
  });
  afterEach(() => vi.useRealTimers());

  it('allows each address a fixed number of chats in a sliding ten-minute window', async () => {
    for (let i = 0; i < IP_MAX_REQUESTS; i += 1) {
      expect(await admit('ip-a')).toMatchObject({ ok: true });
      vi.setSystemTime(START + (i + 1) * 1000);
    }

    const limited = await admit('ip-a');
    expect(limited).toMatchObject({ ok: false, code: 'rate_limited' });
    // The oldest chat was at START, so a place opens ten minutes after it.
    expect(limited.ok === false && limited.code === 'rate_limited' && limited.retryAfter).toBe(IP_WINDOW_MS / 1000 - IP_MAX_REQUESTS);

    expect(await admit('ip-b')).toMatchObject({ ok: true });

    vi.setSystemTime(START + IP_WINDOW_MS + 1);
    expect(await admit('ip-a')).toMatchObject({ ok: true });
  });

  it('caps chats per UTC day across all addresses and gives a place back on refund', async () => {
    const first = await admit('ip-a', 2);
    expect(first).toEqual({ ok: true, day: '2026-12-10', knownReplies: [] });
    expect(await admit('ip-b', 2)).toMatchObject({ ok: true });
    expect(await admit('ip-c', 2)).toEqual({ ok: false, code: 'daily_limit' });
    // Refused chats are not counted.
    expect(namespace.usedOn('2026-12-10')).toBe(2);

    await gate().refund('2026-12-10');
    expect(await admit('ip-c', 2)).toMatchObject({ ok: true });

    vi.setSystemTime(Date.parse('2026-12-11T00:00:00Z'));
    expect(await admit('ip-d', 2)).toMatchObject({ ok: true, day: '2026-12-11' });
    expect(namespace.usedOn('2026-12-11')).toBe(1);
  });

  it('clears address hashes older than the window on every request, even one it refuses', async () => {
    await admit('ip-a', 1);
    expect(namespace.storedAddressHashes()).toEqual(['ip-a']);

    vi.setSystemTime(START + IP_WINDOW_MS + 1);
    // The daily cap of one is used up, so this chat is refused, but the old hash still goes.
    expect(await admit('ip-b', 1)).toEqual({ ok: false, code: 'daily_limit' });
    expect(namespace.storedAddressHashes()).toEqual([]);
  });

  it('keeps both limits when the object restarts', async () => {
    for (let i = 0; i < IP_MAX_REQUESTS; i += 1) await admit('ip-a');
    namespace.restart();
    expect(await admit('ip-a')).toMatchObject({ ok: false, code: 'rate_limited' });
    expect(namespace.usedOn(utcDay(START))).toBe(IP_MAX_REQUESTS);
  });

  it('recognises only replies it remembered in the last 24 hours', async () => {
    await gate().remember('reply-1');
    vi.setSystemTime(START + REPLY_TTL_MS - 1000);
    await gate().remember('reply-2');
    // Now reply-1 is just over 24 hours old and reply-2 is a second old.
    vi.setSystemTime(START + REPLY_TTL_MS + 1);

    const admission = await admit('ip-a', 100, ['reply-1', 'reply-2', 'forged']);
    expect(admission).toMatchObject({ ok: true, knownReplies: ['reply-2'] });
  });
});
