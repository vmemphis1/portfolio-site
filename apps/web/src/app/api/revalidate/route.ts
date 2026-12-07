import { createHash, timingSafeEqual } from 'node:crypto';
import { revalidateTag } from 'next/cache';
import { CONTENT_TAG } from '@/lib/content';
import { GITHUB_TAG } from '@/lib/github';

/**
 * Called by the Supabase trigger when content changes and by the Cloudflare Worker after it refreshes
 * GitHub data. Each caller sends its own token as a bearer token and names the cache tag to expire.
 */
const TAGS = new Set([CONTENT_TAG, GITHUB_TAG]);

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * The SHA-256 digests of the accepted tokens. REVALIDATE_TOKEN_HASHES lists them as hex, separated by
 * commas, so Vercel never holds a token that could call this route. REVALIDATE_SECRET is a plain token
 * for local development.
 */
function acceptedDigests(): Buffer[] {
  const hashes = (process.env.REVALIDATE_TOKEN_HASHES ?? '')
    .split(',')
    .map((hash) => hash.trim().toLowerCase())
    .filter((hash) => /^[0-9a-f]{64}$/.test(hash))
    .map((hash) => Buffer.from(hash, 'hex'));
  const secret = process.env.REVALIDATE_SECRET?.trim();
  return secret ? [...hashes, digest(secret)] : hashes;
}

function authorised(header: string | null, accepted: Buffer[]): boolean {
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return false;
  // Digests all have the same length, and every one is compared, so the time taken says nothing about the token.
  const presented = digest(token);
  return accepted.reduce((match, expected) => timingSafeEqual(presented, expected) || match, false);
}

const noStore = { 'Cache-Control': 'no-store' };

export async function POST(request: Request) {
  const accepted = acceptedDigests();
  if (accepted.length === 0) {
    return Response.json({ error: 'Revalidation is not configured' }, { status: 503, headers: noStore });
  }
  if (!authorised(request.headers.get('authorization'), accepted)) {
    return Response.json({ error: 'Unauthorised' }, { status: 401, headers: noStore });
  }

  const body = (await request.json().catch(() => ({}))) as { tag?: unknown };
  const tag = body.tag ?? CONTENT_TAG;
  if (typeof tag !== 'string' || !TAGS.has(tag)) {
    return Response.json({ error: `tag must be one of: ${[...TAGS].join(', ')}` }, { status: 400, headers: noStore });
  }

  // Expire at once, so the next visitor gets the new content rather than the old page.
  revalidateTag(tag, { expire: 0 });
  return Response.json({ revalidated: tag, at: new Date().toISOString() }, { headers: noStore });
}
