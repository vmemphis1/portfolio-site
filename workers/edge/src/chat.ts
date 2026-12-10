import { buildSystemPrompt, providers, type ChatMessage } from '@portfolio/content';
import { loadWorkerContent, resetContentCache } from './content';
import type { Env } from './env';
import type { Admission } from './gate';
import { GITHUB_KEY, type GithubCache } from './github';
import { json, originMatcher } from './http';

export const DEFAULT_CHAT_MODEL = '@cf/google/gemma-4-26b-a4b-it';
export const DEFAULT_DAILY_LIMIT = 250;
export const MAX_BODY_BYTES = 16 * 1024;
export const MAX_MESSAGES = 8;
export const MAX_USER_CHARS = 600;
/** Every Worker location asks the same ChatGate instance, so the limits hold everywhere. */
const GATE_NAME = 'global';

export function resetChatState(): void {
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

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Asks Cloudflare whether the token is genuine and was issued for the chat rather than another form on the site. */
async function verifyTurnstile(secret: string, token: string, ip: string): Promise<boolean> {
  const form = new URLSearchParams({ secret, response: token });
  if (ip !== 'unknown') form.set('remoteip', ip);
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return false;
  const result = (await response.json().catch(() => null)) as { success?: boolean; action?: string | null } | null;
  // Turnstile's test keys return no action, so only a different action fails, as in the contact form's check.
  return result?.success === true && (result.action ?? 'chat') === 'chat';
}

/**
 * Keeps the latest question and every earlier exchange whose reply this Worker wrote. A browser can send any
 * text as an "assistant" message, so a reply the Worker does not recognise is dropped together with the
 * question before it. What is left still alternates between question and reply, as chat models expect.
 *
 * `replyHashes[i]` is the SHA-256 of `messages[i]` when that message is a reply.
 */
export function trustedHistory(
  messages: ChatMessage[],
  replyHashes: (string | null)[],
  knownReplies: ReadonlySet<string>,
): ChatMessage[] {
  const kept: ChatMessage[] = [];
  let i = 0;
  while (i < messages.length - 2) {
    const question = messages[i];
    const reply = messages[i + 1];
    const hash = replyHashes[i + 1];
    if (question?.role === 'user' && reply?.role === 'assistant' && hash && knownReplies.has(hash)) {
      kept.push(question, reply);
      i += 2;
    } else {
      i += 1;
    }
  }
  const latest = messages[messages.length - 1];
  if (latest) kept.push(latest);
  return kept;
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
    // Replies need no length limit of their own: only replies this Worker wrote are kept, and the body size is capped.
    if (role === 'user' && clean.length > MAX_USER_CHARS) {
      return { ok: false, error: `Message is too long (maximum ${MAX_USER_CHARS} characters).` };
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

/**
 * Normalises any Workers AI text stream into compact `data: {"delta":"..."}` SSE events. When the model has
 * finished, `onComplete` receives the whole reply before the final `[DONE]` event. It must not throw.
 */
export function normalizeSseStream(
  source: ReadableStream<Uint8Array>,
  onComplete?: (reply: string) => Promise<void> | void,
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  let reply = '';
  let finished = false;

  const finish = async (controller: TransformStreamDefaultController<Uint8Array>) => {
    if (finished) return;
    finished = true;
    await onComplete?.(reply);
    controller.enqueue(encoder.encode('data: [DONE]\n\n'));
  };

  /** Sends one event on and reports whether it was the model's own `[DONE]`. */
  const emitLine = (line: string, controller: TransformStreamDefaultController<Uint8Array>): boolean => {
    // Anything after [DONE] is ignored, so `reply` holds exactly the text the browser keeps.
    if (finished) return false;
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return false;
    const payload = trimmed.slice(5).trim();
    if (!payload) return false;
    if (payload === '[DONE]') return true;
    const delta = extractSseDelta(payload);
    if (delta) {
      reply += delta;
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta })}\n\n`));
    }
    return false;
  };

  return source.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      async transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (emitLine(line, controller)) await finish(controller);
        }
      },
      async flush(controller) {
        buffer += decoder.decode();
        if (buffer) {
          for (const line of buffer.split(/\r?\n/)) {
            if (emitLine(line, controller)) await finish(controller);
          }
        }
        await finish(controller);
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

  const { messages, currentPath } = validated.value;
  const replyHashes = await Promise.all(messages.map((m) => (m.role === 'assistant' ? hashText(m.content) : null)));
  const gate = env.CHAT_GATE.getByName(GATE_NAME);

  let admission: Admission;
  try {
    admission = await gate.admit({
      ipHash: await hashText(clientIp(request)),
      replyHashes: [...new Set(replyHashes.filter((hash): hash is string => hash !== null))],
      dailyLimit: dailyLimitFor(env),
    });
  } catch (error) {
    // Without the gate there is no way to enforce the limits, so the browser answers from site data instead.
    console.warn(JSON.stringify({ job: 'chat', status: 503, ms: Date.now() - started, error: errorText(error) }));
    return json({ error: 'The AI assistant is unavailable right now.', code: 'limits_unavailable' }, 503, cors);
  }

  if (!admission.ok) {
    if (admission.code === 'rate_limited') {
      return json(
        { error: 'Too many messages in a short time. Please wait a few minutes and try again.', code: 'rate_limited' },
        429,
        { ...cors, 'Retry-After': String(admission.retryAfter) },
      );
    }
    return json(
      { error: 'The daily free AI chat limit has been reached. It resets at midnight UTC.', code: 'daily_limit' },
      429,
      cors,
    );
  }

  const history = trustedHistory(messages, replyHashes, new Set(admission.knownReplies));

  const [{ content, source: contentSource }, github] = await Promise.all([
    loadWorkerContent(env),
    env.CACHE.get<GithubCache>(GITHUB_KEY, { type: 'json', cacheTtl: 300 }).catch(() => null),
  ]);

  const systemPrompt = buildSystemPrompt({ content, providers, github: github?.repos, messages: history, currentPath });

  /** Lets the browser send this reply back as history. A failure only means the reply is left out next time. */
  const rememberReply = async (text: string) => {
    const reply = text.trim();
    if (!reply) return;
    try {
      await gate.remember(await hashText(reply));
    } catch (error) {
      console.warn(JSON.stringify({ job: 'chat', step: 'remember', error: errorText(error) }));
    }
  };

  const model = chatModel(env);
  try {
    // Pass chat_template_kwargs.enable_thinking = false so reasoning-capable models answer directly
    // without spending free-tier output neurons on hidden chain-of-thought.
    const aiResult = await (
      env.AI.run as (model: string, input: Record<string, unknown>) => Promise<unknown>
    )(model, {
      messages: [{ role: 'system', content: systemPrompt }, ...history],
      max_completion_tokens: 600,
      max_tokens: 600,
      temperature: 0.2,
      stream: true,
      chat_template_kwargs: { enable_thinking: false },
    });

    const sseHeaders: Record<string, string> = {
      ...cors,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Chat-Model': model,
    };

    console.log(
      JSON.stringify({
        job: 'chat',
        model,
        status: 200,
        ms: Date.now() - started,
        contentSource,
        droppedMessages: messages.length - history.length,
      }),
    );

    if (aiResult instanceof ReadableStream) {
      return new Response(normalizeSseStream(aiResult as ReadableStream<Uint8Array>, rememberReply), {
        status: 200,
        headers: sseHeaders,
      });
    }

    const fallbackText = extractSseDelta(JSON.stringify(aiResult));
    if (!fallbackText) {
      return json({ error: 'The AI model returned an empty reply. Please try again.', code: 'empty_response' }, 502, cors);
    }
    await rememberReply(fallbackText);
    const singleEvent = `data: ${JSON.stringify({ delta: fallbackText })}\n\ndata: [DONE]\n\n`;
    return new Response(singleEvent, { status: 200, headers: sseHeaders });
  } catch (error) {
    // Workers AI did not take this chat, so it does not count against the daily limit.
    await gate.refund(admission.day).catch(() => undefined);
    const quota = isQuotaError(error);
    const status = quota ? 429 : 502;
    console.warn(
      JSON.stringify({
        job: 'chat',
        model,
        status,
        ms: Date.now() - started,
        contentSource,
        error: errorText(error),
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
