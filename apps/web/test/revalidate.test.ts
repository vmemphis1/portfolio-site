import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const revalidateTag = vi.fn();
vi.mock('next/cache', () => ({ revalidateTag }));

const { POST } = await import('@/app/api/revalidate/route');

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const call = (body: unknown, token?: string) =>
  POST(
    new Request('http://localhost/api/revalidate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    }),
  );

describe('POST /api/revalidate', () => {
  beforeEach(() => {
    revalidateTag.mockClear();
    vi.stubEnv('REVALIDATE_SECRET', 'correct-horse-battery-staple');
    vi.stubEnv('REVALIDATE_TOKEN_HASHES', '');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('refuses requests without a valid token', async () => {
    expect((await call({ tag: 'content' })).status).toBe(401);
    expect((await call({ tag: 'content' }, 'wrong')).status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('is turned off when no token is configured', async () => {
    vi.stubEnv('REVALIDATE_SECRET', '');
    expect((await call({ tag: 'content' }, 'anything')).status).toBe(503);
  });

  it('accepts any token whose SHA-256 digest is listed', async () => {
    vi.stubEnv('REVALIDATE_SECRET', '');
    vi.stubEnv('REVALIDATE_TOKEN_HASHES', ` ${sha256('database-token').toUpperCase()} ,${sha256('worker-token')}`);
    expect((await call({ tag: 'content' }, 'database-token')).status).toBe(200);
    expect((await call({ tag: 'github' }, 'worker-token')).status).toBe(200);
    expect((await call({ tag: 'github' }, 'correct-horse-battery-staple')).status).toBe(401);
    expect((await call({ tag: 'github' }, sha256('worker-token'))).status).toBe(401);
    expect(revalidateTag).toHaveBeenCalledTimes(2);
  });

  it('ignores malformed digests', async () => {
    vi.stubEnv('REVALIDATE_SECRET', '');
    vi.stubEnv('REVALIDATE_TOKEN_HASHES', 'not-a-digest,,abc123');
    expect((await call({ tag: 'content' }, 'not-a-digest')).status).toBe(503);
  });

  it('accepts listed digests and the local secret together', async () => {
    vi.stubEnv('REVALIDATE_TOKEN_HASHES', sha256('worker-token'));
    expect((await call({ tag: 'github' }, 'worker-token')).status).toBe(200);
    expect((await call({ tag: 'github' }, 'correct-horse-battery-staple')).status).toBe(200);
  });

  it('rejects unknown tags', async () => {
    expect((await call({ tag: 'everything' }, 'correct-horse-battery-staple')).status).toBe(400);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('expires the named tag straight away', async () => {
    const response = await call({ tag: 'github' }, 'correct-horse-battery-staple');
    expect(response.status).toBe(200);
    expect(revalidateTag).toHaveBeenCalledWith('github', { expire: 0 });
  });

  it('defaults to the content tag', async () => {
    await call({}, 'correct-horse-battery-staple');
    expect(revalidateTag).toHaveBeenCalledWith('content', { expire: 0 });
  });
});
