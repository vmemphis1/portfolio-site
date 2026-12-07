import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { runScheduled } from '../src/index';
import { GITHUB_KEY, commitCount, refreshGithub, type GithubCache } from '../src/github';
import { originMatcher } from '../src/http';
import { contentTypeFor } from '../src/media';
import { bundledRepos } from '../src/repos';
import { githubResponse, makeEnv } from './fakes';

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
    const { env, kv } = makeEnv();
    const response = await call('/github', {}, env);
    const body = (await response.json()) as GithubCache;
    expect(response.status).toBe(200);
    expect(Object.keys(body.repos).length).toBe(bundledRepos().length);
    expect(kv.writes).toBe(1);
    const kindred = body.repos['vmemphis1/kindred'];
    expect(kindred).toMatchObject({ commits: 42, stars: 3, license: 'MIT', latestCommit: { sha: 'f00dfac', message: 'Add tests' } });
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
