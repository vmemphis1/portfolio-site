// Answers the live response test on the Stack page. It never caches, so every request reaches the function.
export const dynamic = 'force-dynamic';

const startedAt = Date.now();
let served = 0;

export function GET() {
  served += 1;
  return Response.json(
    {
      provider: 'vercel',
      // Set by Vercel at runtime, for example "syd1". Missing when running locally.
      region: process.env.VERCEL_REGION ?? null,
      // The first request an instance serves is the one that paid for its cold start.
      cold: served === 1,
      instanceAgeSeconds: Math.round((Date.now() - startedAt) / 1000),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
