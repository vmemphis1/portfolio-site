import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { runScheduled } from '../src/index';
import {
  DEFAULT_CHAT_MODEL,
  IP_MAX_REQUESTS,
  dailyCounterKey,
  normalizeSseStream,
  resetChatState,
} from '../src/chat';
import { GITHUB_KEY, commitCount, refreshGithub, type GithubCache } from '../src/github';
import { originMatcher } from '../src/http';
import { MAX_COPY_BYTES, contentTypeFor } from '../src/media';
import { repoList } from '../src/repos';
import { FakeAI, githubResponse, makeEnv, sseStream } from './fakes';

const call = (path: string, init: RequestInit = {}, env = makeEnv().env) =>
  worker.fetch(new Request(`https://edge.example${path}`, init) as never, env);

describe('originMatcher', () => {
  const allowed = originMatcher('https://example.com, https://portfolio-*.vercel.app/');
  it('accepts listed origins and wildcard labels', () => {
    expect(allowed('https://example.com')).toBe(true);
    expect(allowed('https://portfolio-git-main-someone.vercel.app')).toBe(true);
  });
  it('rejects everything else', () => {
    expect(allowed('https://example.com.evil.test')).toBe(false);
    expect(allowed('https://portfolio-a.b.vercel.app')).toBe(false);
    expect(allowed('http://example.com')).toBe(false);
    expect(originMatcher(undefined)('https://example.com')).toBe(false);
  });
});

describe('commitCount', () => {
  it('reads the last page number from the Link header', () => {
    expect(commitCount('<https://x?per_page=1&page=2>; rel="next", <https://x?per_page=1&page=314>; rel="last"', 1)).toBe(314);
  });
  it('falls back to the items on the page when there is only one page', () => {
    expect(commitCount(null, 1)).toBe(1);
    expect(commitCount(null, 0)).toBe(0);
  });
});

describe('fetch handler', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => githubResponse(String(input)))));
  afterEach(() => vi.unstubAllGlobals());

  it('answers /ping with CORS for allowed origins only', async () => {
    const allowed = await call('/ping', { headers: { Origin: 'https://example.com' } });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe('https://example.com');
    expect(allowed.headers.get('Cache-Control')).toBe('no-store');
    expect(await allowed.json()).toMatchObject({ provider: 'cloudflare' });

    const other = await call('/ping', { headers: { Origin: 'https://elsewhere.test' } });
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('answers preflight requests and refuses other methods', async () => {
    const preflight = await call('/ping', { method: 'OPTIONS', headers: { Origin: 'https://example.com' } });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Methods')).toContain('GET');
    expect((await call('/ping', { method: 'POST' })).status).toBe(405);
  });

  it('serves GitHub data from KV without calling GitHub', async () => {
    const { env, kv } = makeEnv();
    const cached: GithubCache = { refreshedAt: '2026-12-07T00:00:00Z', repos: {} };
    kv.store.set(GITHUB_KEY, JSON.stringify(cached));
    const response = await call('/github', {}, env);
    expect(await response.json()).toEqual(cached);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('fills an empty cache on the first request', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('https://db.example/')) return Response.json([{ repo_owner: 'vmemphis1', repo_name: 'kindred' }]);
        return githubResponse(url);
      }),
    );
    const { env, kv } = makeEnv({ SUPABASE_URL: 'https://db.example', SUPABASE_KEY: 'sb_publishable_test' });
    const response = await call('/github', {}, env);
    const body = (await response.json()) as GithubCache;
    expect(response.status).toBe(200);
    expect(Object.keys(body.repos)).toEqual(['vmemphis1/kindred']);
    expect(kv.writes).toBe(1);
    const kindred = body.repos['vmemphis1/kindred'];
    expect(kindred).toMatchObject({ commits: 42, stars: 3, license: 'MIT', latestCommit: { sha: 'f00dfac', message: 'Add tests' } });
  });

  it('says so when there is no data yet and no repository list', async () => {
    const response = await call('/github');
    expect(response.status).toBe(503);
    expect(response.headers.get('Retry-After')).toBe('300');
  });

  it('serves media with caching headers and honours If-None-Match', async () => {
    const response = await call('/media/kindred/discover.webp');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/webp');
    expect(response.headers.get('ETag')).toBe('"abc123"');
    expect(response.headers.get('Cache-Control')).toContain('max-age=604800');
    expect(await response.text()).toBe('RIFF....WEBP');

    const again = await call('/media/kindred/discover.webp', { headers: { 'If-None-Match': '"abc123"' } });
    expect(again.status).toBe(304);
  });

  it('refuses missing files and unsafe paths', async () => {
    expect((await call('/media/kindred/missing.webp')).status).toBe(404);
    expect((await call('/media/..%2Fsecret')).status).toBe(404);
    expect((await call('/nowhere')).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('media copied from the site', () => {
  afterEach(() => vi.unstubAllGlobals());

  const site = (response: () => Response) => {
    const stub = vi.fn(async () => response());
    vi.stubGlobal('fetch', stub);
    return stub;
  };

  it('copies a missing screenshot into R2 once, then serves it from R2', async () => {
    const stub = site(() => new Response('PNG-BYTES', { headers: { 'Content-Type': 'image/png' } }));
    const { env, media } = makeEnv({ SITE_URL: 'https://site.example/' });

    const first = await call('/media/new/shot.png', {}, env);
    expect(first.status).toBe(200);
    expect(first.headers.get('Content-Type')).toBe('image/png');
    expect(await first.text()).toBe('PNG-BYTES');
    expect(stub).toHaveBeenCalledWith('https://site.example/media/new/shot.png', expect.anything());
    expect(media.puts).toEqual(['new/shot.png']);

    const second = await call('/media/new/shot.png', {}, env);
    expect(await second.text()).toBe('PNG-BYTES');
    expect(stub).toHaveBeenCalledTimes(1);
  });

  it('answers HEAD requests for a copied file with its size', async () => {
    site(() => new Response('PNG-BYTES', { headers: { 'Content-Type': 'image/png' } }));
    const { env } = makeEnv({ SITE_URL: 'https://site.example' });
    const response = await call('/media/new/shot.png', { method: 'HEAD' }, env);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Length')).toBe('9');
  });

  it('copies nothing that is missing, not an image or too large', async () => {
    const { env, media } = makeEnv({ SITE_URL: 'https://site.example' });

    site(() => new Response('<html>Not found</html>', { status: 404, headers: { 'Content-Type': 'text/html' } }));
    expect((await call('/media/new/missing.png', {}, env)).status).toBe(404);

    site(() => new Response('<html>A page</html>', { headers: { 'Content-Type': 'text/html' } }));
    expect((await call('/media/new/page.png', {}, env)).status).toBe(404);

    site(() => new Response('big', { headers: { 'Content-Type': 'image/png', 'Content-Length': String(MAX_COPY_BYTES + 1) } }));
    expect((await call('/media/new/huge.png', {}, env)).status).toBe(404);

    site(() => {
      throw new Error('timed out');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await call('/media/new/slow.png', {}, env)).status).toBe(404);

    expect(media.puts).toEqual([]);
  });

  it('does not ask the site for unknown file types or when no site is set', async () => {
    const stub = site(() => new Response('x', { headers: { 'Content-Type': 'image/png' } }));
    const withSite = makeEnv({ SITE_URL: 'https://site.example' }).env;
    expect((await call('/media/new/notes.txt', {}, withSite)).status).toBe(404);
    expect((await call('/media/new/shot.png')).status).toBe(404);
    expect(stub).not.toHaveBeenCalled();
  });
});

describe('repoList', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps tracking the repositories in the last snapshot when Supabase fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { env, kv } = makeEnv({ SUPABASE_URL: 'https://db.example', SUPABASE_KEY: 'sb_publishable_test' });
    const entry = { repo: 'Someone/One', url: '', stars: 1, forks: 0, openIssues: 0, license: null, pushedAt: null, commits: 3, latestCommit: null };
    kv.store.set(GITHUB_KEY, JSON.stringify({ refreshedAt: '2026-12-01T00:00:00Z', repos: { 'someone/one': entry } }));

    expect(await repoList(env)).toEqual({ repos: ['Someone/One'], source: 'snapshot' });
  });

  it('returns an empty list when there is neither Supabase nor a snapshot', async () => {
    expect(await repoList(makeEnv().env)).toEqual({ repos: [], source: 'snapshot' });
  });
});

describe('refreshGithub', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the previous entry for a repository that fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => githubResponse(String(input))));
    const { env, kv } = makeEnv();
    const old = { repo: 'someone/private-repo', url: 'https://github.com/someone/private-repo', stars: null, forks: null, openIssues: null, license: null, pushedAt: null, commits: 7, latestCommit: null };
    kv.store.set(GITHUB_KEY, JSON.stringify({ refreshedAt: '2026-01-01T00:00:00Z', repos: { 'someone/private-repo': old } }));

    const result = await refreshGithub(env, ['someone/public-repo', 'someone/private-repo']);
    expect(result.updated).toEqual(['someone/public-repo']);
    expect(result.failed).toEqual(['someone/private-repo']);
    expect(result.value?.repos['someone/private-repo']).toEqual(old);
    expect(result.value?.repos['someone/public-repo']?.commits).toBe(42);
  });

  it('does not write when every repository fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    const { env, kv } = makeEnv();
    const result = await refreshGithub(env, ['a/b']);
    expect(result.value).toBeNull();
    expect(kv.writes).toBe(0);
  });
});

describe('scheduled job', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads repositories from Supabase, refreshes KV and asks the site to rebuild', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.startsWith('https://db.example/rest/v1/projects')) {
          return Response.json([{ repo_owner: 'someone', repo_name: 'one' }, { repo_owner: null, repo_name: null }]);
        }
        if (url === 'https://site.example/api/revalidate') return Response.json({ revalidated: 'github' });
        return githubResponse(url);
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { env, kv } = makeEnv({
      SUPABASE_URL: 'https://db.example',
      SUPABASE_KEY: 'sb_publishable_test',
      SITE_URL: 'https://site.example/',
      REVALIDATE_SECRET: 's3cret',
    });

    await runScheduled(env);

    const supabase = calls.find((c) => c.url.startsWith('https://db.example'));
    expect(new Headers(supabase?.init?.headers).get('apikey')).toBe('sb_publishable_test');
    const stored = JSON.parse(kv.store.get(GITHUB_KEY)!) as GithubCache;
    expect(Object.keys(stored.repos)).toEqual(['someone/one']);
    const revalidate = calls.find((c) => c.url === 'https://site.example/api/revalidate');
    expect(new Headers(revalidate?.init?.headers).get('Authorization')).toBe('Bearer s3cret');
    expect(JSON.parse(String(revalidate?.init?.body))).toEqual({ tag: 'github' });
  });
});

describe('contentTypeFor', () => {
  it('maps common extensions', () => {
    expect(contentTypeFor('a/b.WEBP')).toBe('image/webp');
    expect(contentTypeFor('a/b.unknown')).toBe('application/octet-stream');
  });
});

describe('/chat and /chat/status', () => {
  beforeEach(() => {
    resetChatState();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const postChat = (body: unknown, env = makeEnv().env, headers: Record<string, string> = {}) =>
    call(
      '/chat',
      {
        method: 'POST',
        headers: {
          Origin: 'https://example.com',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '203.0.113.10',
          ...headers,
        },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      },
      env,
    );

  it('reports AI chat readiness on /chat/status', async () => {
    const { env } = makeEnv();
    const res = await call('/chat/status', { headers: { Origin: 'https://example.com' } }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ready: true,
      model: DEFAULT_CHAT_MODEL,
      requiresTurnstile: false,
      dailyLimit: 250,
    });

    const withoutAi = makeEnv({ AI: undefined, TURNSTILE_SECRET: 'ts-secret', CHAT_DAILY_LIMIT: '100' }).env;
    const res2 = await call('/chat/status', {}, withoutAi);
    expect(await res2.json()).toMatchObject({ ready: false, requiresTurnstile: true, dailyLimit: 100 });
  });

  it('rejects non-POST methods on /chat and disallowed origins', async () => {
    expect((await call('/chat')).status).toBe(405);
    const forbidden = await postChat({ messages: [{ role: 'user', content: 'Hi' }] }, makeEnv().env, {
      Origin: 'https://evil.test',
    });
    expect(forbidden.status).toBe(403);
  });

  it('streams normalized deltas, strips reasoning, and passes enable_thinking: false', async () => {
    const { env, ai, kv } = makeEnv();
    const response = await postChat(
      { messages: [{ role: 'user', content: 'Where is Vahid based?' }], currentPath: '/projects/kindred' },
      env,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/event-stream');
    const text = await response.text();
    expect(text).toContain('data: {"delta":"Vahid is based in "}');
    expect(text).toContain('data: {"delta":"Brisbane."}');
    expect(text).not.toContain('internal thought');
    expect(text).toContain('data: [DONE]');

    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]?.model).toBe(DEFAULT_CHAT_MODEL);
    expect(ai.calls[0]?.input.chat_template_kwargs).toEqual({ enable_thinking: false });
    const sentMessages = ai.calls[0]?.input.messages as { role: string; content: string }[];
    expect(sentMessages[0]?.role).toBe('system');
    expect(sentMessages[0]?.content).toContain('Vahid Teunisse');
    expect(sentMessages[0]?.content).toContain('/projects/kindred');
    expect(kv.store.get(dailyCounterKey())).toBe('1');
  });

  it('normalizes legacy Workers AI response chunks split across stream boundaries', async () => {
    const raw = sseStream(['data: {"respo', 'nse":"Hello "}\n\ndata: {"response":"world"}\n\n']);
    const normalized = await new Response(normalizeSseStream(raw)).text();
    expect(normalized).toBe('data: {"delta":"Hello "}\n\ndata: {"delta":"world"}\n\ndata: [DONE]\n\n');
  });

  it('validates payloads and enforces the daily KV cap before calling AI', async () => {
    const { env, ai, kv } = makeEnv({ CHAT_DAILY_LIMIT: '2' });
    expect((await postChat('not-json', env)).status).toBe(400);
    expect((await postChat({ messages: [] }, env)).status).toBe(400);
    expect((await postChat({ messages: [{ role: 'assistant', content: 'hi' }] }, env)).status).toBe(400);
    expect((await postChat({ messages: [{ role: 'user', content: 'a'.repeat(700) }] }, env)).status).toBe(400);
    expect(ai.calls).toHaveLength(0);

    kv.store.set(dailyCounterKey(), '2');
    const capped = await postChat({ messages: [{ role: 'user', content: 'Hi' }] }, env);
    expect(capped.status).toBe(429);
    expect(await capped.json()).toMatchObject({ code: 'daily_limit' });
    expect(ai.calls).toHaveLength(0);
  });

  it('rate limits bursts per IP without touching KV', async () => {
    const { env, kv } = makeEnv({ CHAT_DAILY_LIMIT: '100' });
    for (let i = 0; i < IP_MAX_REQUESTS; i += 1) {
      const res = await postChat({ messages: [{ role: 'user', content: `Q ${i}` }] }, env);
      expect(res.status).toBe(200);
    }
    const writesBefore = kv.writes;
    const limited = await postChat({ messages: [{ role: 'user', content: 'One more' }] }, env);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBeTruthy();
    expect(kv.writes).toBe(writesBefore);
  });

  it('enforces Turnstile only when TURNSTILE_SECRET is set', async () => {
    const fetchStub = vi.fn(async () => Response.json({ success: true }));
    vi.stubGlobal('fetch', fetchStub);
    const { env } = makeEnv({ TURNSTILE_SECRET: 'ts-secret' });

    const missing = await postChat({ messages: [{ role: 'user', content: 'Hi' }] }, env);
    expect(missing.status).toBe(400);
    expect(await missing.json()).toMatchObject({ code: 'turnstile_required' });

    const allowed = await postChat({ messages: [{ role: 'user', content: 'Hi' }], turnstileToken: 'tok-ok' }, env);
    expect(allowed.status).toBe(200);
    expect(fetchStub).toHaveBeenCalledWith(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('maps Workers AI neuron exhaustion errors to 429 daily_limit', async () => {
    const ai = new FakeAI(() => {
      throw new Error('Daily free neuron quota limit exceeded');
    });
    const { env } = makeEnv({ AI: ai });
    const res = await postChat({ messages: [{ role: 'user', content: 'Hi' }] }, env);
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: 'daily_limit' });
  });
});
