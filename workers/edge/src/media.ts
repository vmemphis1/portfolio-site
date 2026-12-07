import type { Env } from './env';
import { json } from './http';

const types: Record<string, string> = {
  avif: 'image/avif',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  mp4: 'video/mp4',
  png: 'image/png',
  svg: 'image/svg+xml',
  webm: 'video/webm',
  webp: 'image/webp',
};

export const contentTypeFor = (key: string): string =>
  types[key.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';

const hasBody = (object: R2Object): object is R2ObjectBody => 'body' in object;

/** Folders and file names made of letters, digits, dots, dashes and underscores. */
const SAFE_KEY = /^[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)*$/i;

/** The largest file the Worker copies from the site into R2. */
export const MAX_COPY_BYTES = 10 * 1024 * 1024;

/**
 * Copies a screenshot from the site's own /media folder into R2 the first time it is requested, so a
 * new screenshot needs no separate upload step. Only known image and video types are copied.
 */
async function copyFromSite(env: Env, key: string): Promise<boolean> {
  const contentType = contentTypeFor(key);
  if (!env.SITE_URL || contentType === 'application/octet-stream') return false;
  const response = await fetch(`${env.SITE_URL.replace(/\/+$/, '')}/media/${key}`, {
    signal: AbortSignal.timeout(10_000),
  });
  const served = response.headers.get('Content-Type') ?? '';
  const tooBig = Number(response.headers.get('Content-Length')) > MAX_COPY_BYTES;
  if (!response.ok || !/^(image|video)\//.test(served) || tooBig) {
    await response.body?.cancel();
    return false;
  }
  const body = await response.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_COPY_BYTES) return false;
  await env.MEDIA.put(key, body, { httpMetadata: { contentType } });
  return true;
}

const lookup = (request: Request, env: Env, key: string): Promise<R2Object | null> =>
  request.method === 'HEAD' ? env.MEDIA.head(key) : env.MEDIA.get(key, { onlyIf: request.headers });

/** Serves screenshots from R2. R2 has no egress fees, and browsers keep each file for a week. */
export async function serveMedia(request: Request, env: Env, key: string): Promise<Response> {
  if (!SAFE_KEY.test(key) || key.includes('..')) return json({ error: 'Not found' }, 404);

  let object = await lookup(request, env, key);
  if (object === null) {
    const copied = await copyFromSite(env, key).catch((error: unknown) => {
      console.warn(`Could not copy ${key} from the site:`, error instanceof Error ? error.message : error);
      return false;
    });
    if (copied) object = await lookup(request, env, key);
  }
  if (object === null) return json({ error: 'Not found' }, 404);

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('ETag', object.httpEtag);
  if (!headers.get('Content-Type')) headers.set('Content-Type', contentTypeFor(key));
  headers.set('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  headers.set('Access-Control-Allow-Origin', '*');
  // Even an SVG opened on its own cannot run script.
  headers.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");

  if (request.method === 'HEAD') {
    headers.set('Content-Length', String(object.size));
    return new Response(null, { headers });
  }
  // Without a body, R2 is saying the browser's copy is still current.
  if (!hasBody(object)) return new Response(null, { status: 304, headers });
  return new Response(object.body, { headers });
}
