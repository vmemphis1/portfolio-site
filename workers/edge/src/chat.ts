import { buildSystemPrompt, providers, type ChatMessage } from '@portfolio/content';
import { loadWorkerContent, resetContentCache } from './content';
import type { Env } from './env';
import { GITHUB_KEY, type GithubCache } from './github';
import { json, originMatcher } from './http';

export const DEFAULT_CHAT_MODEL = '@cf/google/gemma-4-26b-a4b-it';
export const DEFAULT_DAILY_LIMIT = 250;
export const IP_WINDOW_MS = 10 * 60 * 1000;
export const IP_MAX_REQUESTS = 12;
export const MAX_BODY_BYTES = 16 * 1024;
export const MAX_MESSAGES = 8;
export const MAX_USER_CHARS = 600;
export const MAX_ASSISTANT_CHARS = 1500;
const DAILY_KV_TTL_SECONDS = 48 * 60 * 60;
const MAX_TRACKED_IPS = 2000;

const ipWindows = new Map<string, number[]>();

export function resetChatState(): void {
  ipWindows.clear();
  resetContentCache();
}

export function chatModel(env: Env): string {
  const configured = env.CHAT_MODEL?.trim();
  return configured || DEFAULT_CHAT_MODEL;
}

export function dailyLimitFor(env: Env): number {
  const parsed = Number.parseInt(env.CHAT_DAILY_LIMIT ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_DAILY_LIMIT;
}

export function dailyCounterKey(now = new Date()): string {
  return `chat:daily:${now.toISOString().slice(0, 10)}`;
}

async function hashText(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function clientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP')?.trim() ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

/** In-isolate sliding window rate limiter keyed on a SHA-256 hash of the network address (0 KV writes). */
async function checkIpRateLimit(request: Request, now = Date.now()): Promise<{ ok: true } | { ok: false; retryAfter: number }> {
  const key = await hashText(clientIp(request));
  const cutoff = now - IP_WINDOW_MS;
  const recent = (ipWindows.get(key) ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= IP_MAX_REQUESTS) {
    const oldest = recent[0] ?? now;
    const retryAfter = Math.max(1, Math.ceil((oldest + IP_WINDOW_MS - now) / 1000));
    ipWindows.set(key, recent);
    return { ok: false, retryAfter };
  }

  recent.push(now);
  ipWindows.set(key, recent);

  if (ipWindows.size > MAX_TRACKED_IPS) {
    for (const [entryKey, timestamps] of ipWindows) {
      if (!timestamps.some((ts) => ts > cutoff)) ipWindows.delete(entryKey);
    }
  }
  return { ok: true };
}

async function verifyTurnstile(secret: string, token: string, ip: string): Promise<boolean> {
  const form = new URLSearchParams({ secret, response: token });
  if (ip !== 'unknown') form.set('remoteip', ip);
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return false;
  const result = (await response.json().catch(() => null)) as { success?: boolean } | null;
  return result?.success === true;
}

interface ParsedChatRequest {
  messages: ChatMessage[];
  currentPath: string | null;
  turnstileToken: string | null;
}

function validatePayload(body: unknown): { ok: true; value: ParsedChatRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = body as Record<string, unknown>;
  if (!Array.isArray(record.messages) || record.messages.length === 0) {
    return { ok: false, error: 'At least one message is required.' };
  }

  const trimmedSlice = record.messages.slice(-MAX_MESSAGES);
  const messages: ChatMessage[] = [];
  for (const item of trimmedSlice) {
    if (!item || typeof item !== 'object') return { ok: false, error: 'Each message must be an object.' };
    const role = (item as Record<string, unknown>).role;
    const content = (item as Record<string, unknown>).content;
    if (role !== 'user' && role !== 'assistant') {
      return { ok: false, error: 'Message role must be "user" or "assistant".' };
    }
    if (typeof content !== 'string') {
      return { ok: false, error: 'Message content must be text.' };
    }
    const clean = content.trim();
    if (!clean) return { ok: false, error: 'Messages cannot be empty.' };
    const maxLen = role === 'user' ? MAX_USER_CHARS : MAX_ASSISTANT_CHARS;
    if (clean.length > maxLen) {
      return { ok: false, error: `Message is too long (maximum ${maxLen} characters).` };
    }
    messages.push({ role, content: clean });
  }

  if (messages[messages.length - 1]?.role !== 'user') {
    return { ok: false, error: 'The latest message must come from the user.' };
  }

  const rawPath = record.currentPath;
  const currentPath =
    typeof rawPath === 'string' && rawPath.startsWith('/') && rawPath.length <= 120 ? rawPath : null;

  const rawToken = record.turnstileToken;
  const turnstileToken = typeof rawToken === 'string' && rawToken.trim().length > 0 ? rawToken.trim() : null;

  return { ok: true, value: { messages, currentPath, turnstileToken } };
}

/** Extracts text deltas from both OpenAI-compatible and legacy Workers AI SSE payloads. */
export function extractSseDelta(payload: string): string | null {
  try {
    const parsed = JSON.parse(payload) as {
      response?: unknown;
      choices?: { delta?: { content?: unknown }; message?: { content?: unknown } }[];
    };
    const openaiDelta = parsed.choices?.[0]?.delta?.content;
    if (typeof openaiDelta === 'string' && openaiDelta.length > 0) return openaiDelta;
    const openaiMessage = parsed.choices?.[0]?.message?.content;
    if (typeof openaiMessage === 'string' && openaiMessage.length > 0) return openaiMessage;
    if (typeof parsed.response === 'string' && parsed.response.length > 0) return parsed.response;
    return null;
  } catch {
    return null;
  }
}

/** Normalises any Workers AI text stream into compact `data: {"delta":"..."}` SSE events. */
export function normalizeSseStream(source: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  let doneSent = false;

  const emitLine = (line: string, controller: TransformStreamDefaultController<Uint8Array>) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (!payload) return;
    if (payload === '[DONE]') {
      if (!doneSent) {
        doneSent = true;
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      }
      return;
    }
    const delta = extractSseDelta(payload);
    if (delta) {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta })}\n\n`));
    }
  };

  return source.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) emitLine(line, controller);
      },
      flush(controller) {
        buffer += decoder.decode();
        if (buffer) {
          for (const line of buffer.split(/\r?\n/)) emitLine(line, controller);
        }
        if (!doneSent) {
          doneSent = true;
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        }
      },
    }),
  );
}

function isQuotaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /neuron|quota|limit|429|capacity|rate/i.test(message);
}

export function chatStatus(env: Env, cors: Record<string, string>): Response {
  return json(
    {
      ready: Boolean(env.AI),
      model: chatModel(env),
      requiresTurnstile: Boolean(env.TURNSTILE_SECRET),
      dailyLimit: dailyLimitFor(env),
    },
    200,
    { ...cors, 'Cache-Control': 'no-store' },
  );
}

export async function handleChat(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const started = Date.now();
  const origin = request.headers.get('Origin');
  if (env.ALLOWED_ORIGINS && (!origin || !originMatcher(env.ALLOWED_ORIGINS)(origin))) {
    return json({ error: 'Chat requests are only accepted from the portfolio site.', code: 'forbidden_origin' }, 403, cors);
  }

  if (!env.AI) {
    return json({ error: 'AI chat is not enabled on this Worker yet.', code: 'ai_unavailable' }, 503, cors);
  }

  const contentLength = Number.parseInt(request.headers.get('Content-Length') ?? '', 10);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json({ error: 'Request payload is too large.', code: 'payload_too_large' }, 413, cors);
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return json({ error: 'Request payload is too large.', code: 'payload_too_large' }, 413, cors);
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return json({ error: 'Request body must be valid JSON.', code: 'invalid_json' }, 400, cors);
  }

  const validated = validatePayload(parsedBody);
  if (!validated.ok) {
    return json({ error: validated.error, code: 'invalid_request' }, 400, cors);
  }

  if (env.TURNSTILE_SECRET) {
    if (!validated.value.turnstileToken) {
      return json({ error: 'Please complete the security check before chatting.', code: 'turnstile_required' }, 400, cors);
    }
    const verified = await verifyTurnstile(env.TURNSTILE_SECRET, validated.value.turnstileToken, clientIp(request)).catch(
      () => false,
    );
    if (!verified) {
      return json({ error: 'The security check failed. Please try again.', code: 'turnstile_failed' }, 400, cors);
    }
  }

  const ipCheck = await checkIpRateLimit(request);
  if (!ipCheck.ok) {
    return json(
      { error: 'Too many messages in a short time. Please wait a few minutes and try again.', code: 'rate_limited' },
      429,
      { ...cors, 'Retry-After': String(ipCheck.retryAfter) },
    );
  }

  const dailyLimit = dailyLimitFor(env);
  const dailyKey = dailyCounterKey();
  const currentDailyCount = Number.parseInt((await env.CACHE.get(dailyKey)) ?? '0', 10) || 0;
  if (currentDailyCount >= dailyLimit) {
    return json(
      { error: 'The daily free AI chat limit has been reached. It resets at midnight UTC.', code: 'daily_limit' },
      429,
      cors,
    );
  }

  const [{ content, source: contentSource }, github] = await Promise.all([
    loadWorkerContent(env),
    env.CACHE.get<GithubCache>(GITHUB_KEY, { type: 'json', cacheTtl: 300 }).catch(() => null),
  ]);

  const systemPrompt = buildSystemPrompt({
    content,
    providers,
    github: github?.repos,
    messages: validated.value.messages,
    currentPath: validated.value.currentPath,
  });

  const model = chatModel(env);
  try {
    // Pass chat_template_kwargs.enable_thinking = false so reasoning-capable models answer directly
    // without spending free-tier output neurons on hidden chain-of-thought.
    const aiResult = await (
      env.AI.run as (model: string, input: Record<string, unknown>) => Promise<unknown>
    )(model, {
      messages: [{ role: 'system', content: systemPrompt }, ...validated.value.messages],
      max_completion_tokens: 600,
      max_tokens: 600,
      temperature: 0.2,
      stream: true,
      chat_template_kwargs: { enable_thinking: false },
    });

    await env.CACHE.put(dailyKey, String(currentDailyCount + 1), { expirationTtl: DAILY_KV_TTL_SECONDS }).catch(
      () => undefined,
    );

    const sseHeaders: Record<string, string> = {
      ...cors,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Chat-Model': model,
    };

    console.log(JSON.stringify({ job: 'chat', model, status: 200, ms: Date.now() - started, contentSource }));

    if (aiResult instanceof ReadableStream) {
      return new Response(normalizeSseStream(aiResult as ReadableStream<Uint8Array>), { status: 200, headers: sseHeaders });
    }

    const fallbackText = extractSseDelta(JSON.stringify(aiResult));
    if (!fallbackText) {
      return json({ error: 'The AI model returned an empty reply. Please try again.', code: 'empty_response' }, 502, cors);
    }
    const singleEvent = `data: ${JSON.stringify({ delta: fallbackText })}\n\ndata: [DONE]\n\n`;
    return new Response(singleEvent, { status: 200, headers: sseHeaders });
  } catch (error) {
    const quota = isQuotaError(error);
    const status = quota ? 429 : 502;
    console.warn(
      JSON.stringify({
        job: 'chat',
        model,
        status,
        ms: Date.now() - started,
        contentSource,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    if (quota) {
      return json(
        { error: 'The daily free AI allowance has been reached. It resets at midnight UTC.', code: 'daily_limit' },
        429,
        cors,
      );
    }
    return json({ error: 'The AI service could not answer right now. Please try again.', code: 'ai_error' }, 502, cors);
  }
}
