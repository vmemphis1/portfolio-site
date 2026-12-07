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

/** Serves screenshots from R2. R2 has no egress fees, and browsers keep each file for a week. */
export async function serveMedia(request: Request, env: Env, key: string): Promise<Response> {
  if (!SAFE_KEY.test(key) || key.includes('..')) return json({ error: 'Not found' }, 404);

  const object =
    request.method === 'HEAD' ? await env.MEDIA.head(key) : await env.MEDIA.get(key, { onlyIf: request.headers });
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
