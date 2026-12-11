import { chatStatus, handleChat } from './chat';
import type { Env } from './env';
import { GITHUB_KEY, refreshGithub, type GithubCache } from './github';
import { corsHeaders, json } from './http';
import { serveMedia } from './media';
import { handlePass } from './pass';
import { repoList } from './repos';

export type { Env };
// Wrangler looks for Durable Object classes among the main module's exports.
export { ChatGate } from './gate';

async function revalidateSite(env: Env, tag: string): Promise<string> {
  if (!env.SITE_URL || !env.REVALIDATE_SECRET) return 'skipped';
  const response = await fetch(`${env.SITE_URL.replace(/\/+$/, '')}/api/revalidate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.REVALIDATE_SECRET}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tag }),
    signal: AbortSignal.timeout(10_000),
  });
  return response.ok ? 'ok' : `failed with ${response.status}`;
}

/** The cron job: read the repository list from Supabase, refresh GitHub data into KV, then tell the site. */
export async function runScheduled(env: Env): Promise<void> {
  const { repos, source } = await repoList(env);
  const result = await refreshGithub(env, repos);
  const revalidated = result.value
    ? await revalidateSite(env, 'github').catch((error: unknown) => `failed: ${error instanceof Error ? error.message : error}`)
    : 'skipped';
  console.log(
    JSON.stringify({ job: 'refresh', repoSource: source, updated: result.updated.length, failed: result.failed, revalidated }),
  );
}

async function githubData(env: Env): Promise<GithubCache | null> {
  const cached = await env.CACHE.get<GithubCache>(GITHUB_KEY, { type: 'json', cacheTtl: 300 });
  if (cached) return cached;
  // Only before the first cron run after a new deploy: fill the cache now.
  const { repos } = await repoList(env);
  return (await refreshGithub(env, repos)).value;
}

const endpoints = {
  '/ping': 'Answers at once with the Cloudflare location that served the request. Used by the latency test.',
  '/github': 'Repository activity for every project, refreshed from GitHub every six hours.',
  '/media/<path>': 'Project screenshots stored in R2.',
  '/chat': 'Streaming portfolio Q&A assistant backed by Cloudflare Workers AI (POST).',
  '/chat/status': 'Reports whether Workers AI chat is enabled and which model it runs.',
  '/pass': 'Swaps one Turnstile token for a 12-hour visit pass that the chat and contact form accept (POST).',
};

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const cors = corsHeaders(request.headers.get('Origin'), env.ALLOWED_ORIGINS);

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    if (url.pathname === '/chat') {
      if (request.method !== 'POST') {
        return json({ error: 'Method not allowed' }, 405, { ...cors, Allow: 'POST, OPTIONS' });
      }
      return handleChat(request, env, cors);
    }

    if (url.pathname === '/pass') {
      if (request.method !== 'POST') {
        return json({ error: 'Method not allowed' }, 405, { ...cors, Allow: 'POST, OPTIONS' });
      }
      return handlePass(request, env, cors);
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return json({ error: 'Method not allowed' }, 405, { ...cors, Allow: 'GET, HEAD, OPTIONS' });
    }

    if (url.pathname === '/chat/status') {
      return chatStatus(env, cors);
    }

    if (url.pathname === '/ping') {
      return json(
        { provider: 'cloudflare', colo: request.cf?.colo ?? null, at: new Date().toISOString() },
        200,
        { ...cors, 'Cache-Control': 'no-store' },
      );
    }

    if (url.pathname === '/github') {
      const data = await githubData(env);
      if (!data) return json({ error: 'GitHub data is not available yet' }, 503, { ...cors, 'Retry-After': '300' });
      return json(data, 200, { ...cors, 'Cache-Control': 'public, max-age=300' });
    }

    if (url.pathname.startsWith('/media/')) {
      return serveMedia(request, env, decodeURIComponent(url.pathname.slice('/media/'.length)));
    }

    if (url.pathname === '/') return json({ name: 'portfolio-edge', endpoints }, 200, cors);

    return json({ error: 'Not found' }, 404, cors);
  },

  async scheduled(_controller, env, ctx): Promise<void> {
    ctx.waitUntil(runScheduled(env));
  },
} satisfies ExportedHandler<Env>;
