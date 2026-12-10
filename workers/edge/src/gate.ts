import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';

/** Each network address may start this many chats in any ten-minute window. */
export const IP_WINDOW_MS = 10 * 60 * 1000;
export const IP_MAX_REQUESTS = 12;
/** How long the Worker accepts one of its own replies back as conversation history. */
export const REPLY_TTL_MS = 24 * 60 * 60 * 1000;

export interface AdmitRequest {
  /** SHA-256 of the visitor's network address. The address itself is never sent or stored. */
  ipHash: string;
  /** SHA-256 of each assistant message the browser sent back as history. */
  replyHashes: string[];
  dailyLimit: number;
}

export type Admission =
  | { ok: true; day: string; knownReplies: string[] }
  | { ok: false; code: 'rate_limited'; retryAfter: number }
  | { ok: false; code: 'daily_limit' };

export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Decides whether a chat may go ahead. The Worker uses one instance for every location, and a Durable Object
 * handles one call at a time, so the per-address window and the daily count are the same everywhere and two
 * chats arriving together cannot both take the last place. SQLite storage keeps both through restarts.
 *
 * It also keeps a fingerprint of each reply the Worker sent, so the Worker can tell its own replies apart from
 * text a browser presents as one.
 *
 * Every method runs without awaiting anything, so each call is atomic.
 */
export class ChatGate extends DurableObject<Env> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS ip_hits (ip TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS ip_hits_by_ip ON ip_hits (ip, at);
      CREATE TABLE IF NOT EXISTS daily_use (day TEXT PRIMARY KEY, used INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS replies (hash TEXT PRIMARY KEY, at INTEGER NOT NULL);
    `);
  }

  /** Checks both limits and, when neither is reached, counts this chat against them. */
  admit({ ipHash, replyHashes, dailyLimit }: AdmitRequest): Admission {
    const now = Date.now();
    const day = utcDay(now);
    const windowStart = now - IP_WINDOW_MS;
    // Hashes older than the window no longer count, so every request clears them out first.
    this.sql.exec('DELETE FROM ip_hits WHERE at <= ?', windowStart);

    const recent = this.sql
      .exec<{ hits: number; oldest: number | null }>(
        'SELECT count(*) AS hits, min(at) AS oldest FROM ip_hits WHERE ip = ? AND at > ?',
        ipHash,
        windowStart,
      )
      .one();
    if (recent.hits >= IP_MAX_REQUESTS) {
      const retryAfter = Math.max(1, Math.ceil(((recent.oldest ?? now) + IP_WINDOW_MS - now) / 1000));
      return { ok: false, code: 'rate_limited', retryAfter };
    }

    const used = this.sql.exec<{ used: number }>('SELECT used FROM daily_use WHERE day = ?', day).toArray()[0]?.used ?? 0;
    if (used >= dailyLimit) return { ok: false, code: 'daily_limit' };

    this.sql.exec('INSERT INTO ip_hits (ip, at) VALUES (?, ?)', ipHash, now);
    this.sql.exec('DELETE FROM daily_use WHERE day < ?', day);
    this.sql.exec('INSERT INTO daily_use (day, used) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET used = used + 1', day);

    const knownReplies =
      replyHashes.length === 0
        ? []
        : this.sql
            .exec<{ hash: string }>(
              'SELECT hash FROM replies WHERE at > ? AND hash IN (SELECT value FROM json_each(?))',
              now - REPLY_TTL_MS,
              JSON.stringify(replyHashes),
            )
            .toArray()
            .map((row) => row.hash);

    return { ok: true, day, knownReplies };
  }

  /** Gives back a chat that admit() counted, when Workers AI could not take it. */
  refund(day: string): void {
    this.sql.exec('UPDATE daily_use SET used = max(used - 1, 0) WHERE day = ?', day);
  }

  /** Remembers a reply the Worker sent, so the browser can send it back as history. */
  remember(replyHash: string): void {
    const now = Date.now();
    this.sql.exec('DELETE FROM replies WHERE at <= ?', now - REPLY_TTL_MS);
    this.sql.exec(
      'INSERT INTO replies (hash, at) VALUES (?, ?) ON CONFLICT (hash) DO UPDATE SET at = excluded.at',
      replyHash,
      now,
    );
  }
}
