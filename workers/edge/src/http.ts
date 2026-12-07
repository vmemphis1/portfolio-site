/** Turns "https://*.vercel.app" style entries into a test. A * stands for one hostname label. */
export function originMatcher(list: string | undefined): (origin: string) => boolean {
  const patterns = (list ?? '')
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .map((entry) => new RegExp(`^${entry.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+')}$`, 'i'));
  return (origin) => patterns.some((pattern) => pattern.test(origin));
}

export function corsHeaders(origin: string | null, allowed: string | undefined): Record<string, string> {
  if (!origin || !originMatcher(allowed)(origin)) return { Vary: 'Origin' };
  return {
    'Access-Control-Allow-Origin': origin,
    // Lets the browser's Resource Timing API see the full timings of each request.
    'Timing-Allow-Origin': origin,
    Vary: 'Origin',
  };
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}
