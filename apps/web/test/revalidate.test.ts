import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const revalidateTag = vi.fn();
vi.mock('next/cache', () => ({ revalidateTag }));

const { POST } = await import('@/app/api/revalidate/route');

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
  });
  afterEach(() => vi.unstubAllEnvs());

  it('refuses requests without the shared secret', async () => {
    expect((await call({ tag: 'content' })).status).toBe(401);
    expect((await call({ tag: 'content' }, 'wrong')).status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('is turned off when no secret is configured', async () => {
    vi.stubEnv('REVALIDATE_SECRET', '');
    expect((await call({ tag: 'content' }, 'anything')).status).toBe(503);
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
