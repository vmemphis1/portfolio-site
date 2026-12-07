import { createHash, timingSafeEqual } from 'node:crypto';
import { revalidateTag } from 'next/cache';
import { CONTENT_TAG } from '@/lib/content';
import { GITHUB_TAG } from '@/lib/github';

/**
 * Called by the Supabase trigger when content changes and by the Cloudflare Worker after it refreshes
 * GitHub data. Both send the shared secret as a bearer token and name the cache tag to expire.
 */
const TAGS = new Set([CONTENT_TAG, GITHUB_TAG]);

const digest = (value: string) => createHash('sha256').update(value).digest();

function authorised(header: string | null, secret: string): boolean {
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  // Hashing first gives both sides the same length, so the comparison takes the same time for any token.
  return token.length > 0 && timingSafeEqual(digest(token), digest(secret));
}

const noStore = { 'Cache-Control': 'no-store' };

export async function POST(request: Request) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) return Response.json({ error: 'Revalidation is not configured' }, { status: 503, headers: noStore });
  if (!authorised(request.headers.get('authorization'), secret)) {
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
