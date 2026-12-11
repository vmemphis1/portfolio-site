import type { Env } from './env';
import { json, originMatcher } from './http';

/**
 * A visit pass proves that a browser passed one Turnstile check. The site runs that check once per visit, in the
 * background, and the chat and the contact form both accept the pass instead of running checks of their own.
 * Pages themselves are never gated, so search engines and AI agents can still read the site.
 *
 * Format: `v1.<expiry in unix seconds>.<random nonce>.<HMAC-SHA256 signature>`, base64url without padding.
 *
 * The signing key is derived from the Turnstile secret, which the AWS contact function already holds, so the Lambda
 * can check a pass without another secret: key = HMAC-SHA256(turnstileSecret, "portfolio-visit-pass-v1").
 */
export const PASS_TTL_SECONDS = 12 * 60 * 60;
const KEY_LABEL = 'portfolio-visit-pass-v1';
const encoder = new TextEncoder();

const toBase64Url = (bytes: ArrayBuffer | Uint8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const fromBase64Url = (value: string): Uint8Array | null => {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  try {
    return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
};

async function signingKey(secret: string): Promise<CryptoKey> {
  const root = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const derived = await crypto.subtle.sign('HMAC', root, encoder.encode(KEY_LABEL));
  return crypto.subtle.importKey('raw', derived, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function issuePass(secret: string, nowSeconds: number, nonce?: string): Promise<{ pass: string; expiresAt: number }> {
  const expiresAt = nowSeconds + PASS_TTL_SECONDS;
  const payload = `v1.${expiresAt}.${nonce ?? toBase64Url(crypto.getRandomValues(new Uint8Array(12)))}`;
  const signature = await crypto.subtle.sign('HMAC', await signingKey(secret), encoder.encode(payload));
  return { pass: `${payload}.${toBase64Url(signature)}`, expiresAt };
}

export async function verifyPass(secret: string, pass: unknown, nowSeconds: number): Promise<boolean> {
  if (typeof pass !== 'string' || pass.length > 200) return false;
  const parts = pass.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return false;
  const expiresAt = Number(parts[1]);
  if (!Number.isInteger(expiresAt) || expiresAt <= nowSeconds || expiresAt > nowSeconds + PASS_TTL_SECONDS + 60) return false;
  const signature = fromBase64Url(parts[3]!);
  if (!signature) return false;
  const payload = parts.slice(0, 3).join('.');
  // crypto.subtle.verify compares in constant time.
  return crypto.subtle.verify('HMAC', await signingKey(secret), signature, encoder.encode(payload));
}

export function clientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP')?.trim() ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

/** Asks Cloudflare whether the token is genuine and was issued for the site-wide visit check. */
export async function verifyTurnstile(secret: string, token: string, ip: string): Promise<boolean> {
  const form = new URLSearchParams({ secret, response: token });
  if (ip !== 'unknown') form.set('remoteip', ip);
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return false;
  const result = (await response.json().catch(() => null)) as { success?: boolean; action?: string | null } | null;
  // Turnstile's test keys return no action, so only a different action fails.
  return result?.success === true && (result.action ?? 'visit') === 'visit';
}

/** POST /pass with `{ token }`: swaps one Turnstile token for a visit pass. */
export async function handlePass(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const origin = request.headers.get('Origin');
  if (env.ALLOWED_ORIGINS && (!origin || !originMatcher(env.ALLOWED_ORIGINS)(origin))) {
    return json({ error: 'Passes are only issued to the portfolio site.', code: 'forbidden_origin' }, 403, cors);
  }
  if (!env.TURNSTILE_SECRET) {
    return json({ error: 'Visit checks are not enabled on this Worker.', code: 'pass_unavailable' }, 503, cors);
  }
  const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!token || token.length > 2048) {
    return json({ error: 'The security check is missing.', code: 'token_required' }, 400, cors);
  }
  const verified = await verifyTurnstile(env.TURNSTILE_SECRET, token, clientIp(request)).catch(() => false);
  if (!verified) {
    return json({ error: 'The security check failed. Please refresh the page.', code: 'token_failed' }, 400, cors);
  }
  const issued = await issuePass(env.TURNSTILE_SECRET, Math.floor(Date.now() / 1000));
  return json(issued, 200, { ...cors, 'Cache-Control': 'no-store' });
}
