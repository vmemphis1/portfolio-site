import { DatabaseSync } from 'node:sqlite';
import type { Env } from '../src/env';
import { ChatGate, type AdmitRequest } from '../src/gate';

/** A Durable Object's SQL storage, backed by Node's built-in SQLite, which runs the same SQL. */
function sqliteState(): { state: DurableObjectState; query: (sql: string, ...bindings: (string | number)[]) => unknown[] } {
  const db = new DatabaseSync(':memory:');
  const query = (sql: string, ...bindings: (string | number)[]) => db.prepare(sql).all(...bindings);
  const exec = (sql: string, ...bindings: (string | number)[]) => {
    let rows: unknown[] = [];
    if (sql.split(';').filter((statement) => statement.trim()).length > 1) db.exec(sql);
    else rows = query(sql, ...bindings);
    return {
      toArray: () => rows,
      one: () => {
        if (rows.length !== 1) throw new Error(`Expected exactly one row, got ${rows.length}`);
        return rows[0];
      },
    };
  };
  return { state: { storage: { sql: { exec } } } as unknown as DurableObjectState, query };
}

/**
 * The CHAT_GATE binding: one ChatGate behind async calls that copy their arguments and results,
 * like the calls a Worker makes to a Durable Object.
 */
export class FakeChatGateNamespace {
  private readonly storage = sqliteState();
  private gate = new ChatGate(this.storage.state, {} as Env);
  calls: string[] = [];
  unavailable = false;

  /** Starts a fresh instance on the same storage, as happens when the object leaves memory. */
  restart(): void {
    this.gate = new ChatGate(this.storage.state, {} as Env);
  }

  storedAddressHashes(): string[] {
    return (this.storage.query('SELECT ip FROM ip_hits ORDER BY at') as { ip: string }[]).map((row) => row.ip);
  }

  usedOn(day: string): number {
    const row = this.storage.query('SELECT used FROM daily_use WHERE day = ?', day)[0] as { used: number } | undefined;
    return row?.used ?? 0;
  }

  getByName(_name: string) {
    const call = async <T>(method: string, run: () => T): Promise<T> => {
      this.calls.push(method);
      if (this.unavailable) throw new Error('Durable Object is unavailable');
      return structuredClone(run());
    };
    return {
      admit: (request: AdmitRequest) => call('admit', () => this.gate.admit(structuredClone(request))),
      refund: (day: string) => call('refund', () => this.gate.refund(day)),
      remember: (replyHash: string) => call('remember', () => this.gate.remember(replyHash)),
    };
  }
}

/** In-memory stand-ins for the KV and R2 bindings, enough for the Worker's own calls. */
export class FakeKV {
  store = new Map<string, string>();
  writes = 0;

  async get(key: string, options?: string | { type?: string }) {
    const value = this.store.get(key);
    if (value === undefined) return null;
    const type = typeof options === 'string' ? options : options?.type;
    return type === 'json' ? JSON.parse(value) : value;
  }

  async put(key: string, value: string) {
    this.writes += 1;
    this.store.set(key, value);
  }
}

interface StoredObject {
  body: string;
  contentType?: string;
  etag: string;
}

export function fakeR2(objects: Record<string, StoredObject>) {
  const meta = (key: string, object: StoredObject) => ({
    key,
    size: object.body.length,
    httpEtag: `"${object.etag}"`,
    writeHttpMetadata(headers: Headers) {
      if (object.contentType) headers.set('Content-Type', object.contentType);
    },
  });
  return {
    objects,
    puts: [] as string[],
    async head(key: string) {
      const object = objects[key];
      return object ? meta(key, object) : null;
    },
    async get(key: string, options?: { onlyIf?: Headers }) {
      const object = objects[key];
      if (!object) return null;
      if (options?.onlyIf?.get('If-None-Match') === `"${object.etag}"`) return meta(key, object);
      return { ...meta(key, object), body: new Response(object.body).body };
    },
    async put(key: string, value: ArrayBuffer | string, options?: { httpMetadata?: { contentType?: string } }) {
      const body = typeof value === 'string' ? value : new TextDecoder().decode(value);
      objects[key] = { body, contentType: options?.httpMetadata?.contentType, etag: `copied-${this.puts.length + 1}` };
      this.puts.push(key);
      return meta(key, objects[key]);
    },
  };
}

export class FakeAI {
  calls: { model: string; input: Record<string, unknown> }[] = [];
  handler: (model: string, input: Record<string, unknown>) => Promise<unknown> | unknown;

  constructor(handler?: (model: string, input: Record<string, unknown>) => Promise<unknown> | unknown) {
    this.handler =
      handler ??
      (() =>
        sseStream([
          'data: {"choices":[{"delta":{"reasoning":"internal thought","content":""}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"Vahid is based in "}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"Brisbane."}}]}\n\n',
          'data: [DONE]\n\n',
        ]));
  }

  async run(model: string, input: Record<string, unknown>) {
    this.calls.push({ model, input });
    return await this.handler(model, input);
  }
}

export function sseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

export function makeEnv(overrides: Partial<Record<keyof Env, unknown>> = {}) {
  const kv = new FakeKV();
  const media = fakeR2({ 'kindred/discover.webp': { body: 'RIFF....WEBP', contentType: 'image/webp', etag: 'abc123' } });
  const ai = new FakeAI();
  const gate = new FakeChatGateNamespace();
  const env = {
    AI: ai,
    CACHE: kv,
    MEDIA: media,
    CHAT_GATE: gate,
    ALLOWED_ORIGINS: 'https://example.com, https://portfolio-*.vercel.app/',
    ...overrides,
  } as unknown as Env;
  return { env, kv, media, ai, gate };
}

/** A GitHub API answer for one repository and its newest commit. */
export function githubResponse(url: string): Response {
  const match = url.match(/repos\/([^/]+\/[^/?]+)(\/commits)?/);
  const name = match?.[1] ?? 'unknown/unknown';
  if (name.endsWith('/private-repo')) return new Response('{"message":"Not Found"}', { status: 404 });
  if (match?.[2]) {
    return Response.json(
      [{ sha: 'f00dfacecafebeef', commit: { message: 'Add tests\n\nLonger body', author: null, committer: { date: '2026-12-01T00:00:00Z' } } }],
      { headers: { Link: `<https://api.github.com/x?per_page=1&page=2>; rel="next", <https://api.github.com/x?per_page=1&page=42>; rel="last"` } },
    );
  }
  return Response.json({
    full_name: name,
    html_url: `https://github.com/${name}`,
    stargazers_count: 3,
    forks_count: 1,
    open_issues_count: 0,
    license: { spdx_id: 'MIT' },
    pushed_at: '2026-12-01T00:00:00Z',
  });
}
