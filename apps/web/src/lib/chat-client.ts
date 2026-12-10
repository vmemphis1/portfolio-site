import { answerLocally, type ChatKnowledge, type ChatMessage } from '@portfolio/content';

export type ChatReplyMode = 'workers-ai' | 'local-fallback';
export type ChatFallbackReason = 'not-configured' | 'daily-limit' | 'unavailable';

export interface ChatStatusInfo {
  ready: boolean;
  model: string | null;
  requiresTurnstile: boolean;
}

export interface ChatReplyResult {
  mode: ChatReplyMode;
  text: string;
  model?: string | null;
  fallbackReason?: ChatFallbackReason;
}

export class ChatRequestError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'ChatRequestError';
    this.code = code;
    this.status = status;
  }
}

/** Parses an incremental SSE buffer into text deltas, preserving any trailing partial line. */
export function parseSseChunk(buffer: string, chunk: string): { deltas: string[]; done: boolean; rest: string } {
  const combined = buffer + chunk;
  const lines = combined.split(/\r?\n/);
  const rest = lines.pop() ?? '';
  const deltas: string[] = [];
  let done = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload) continue;
    if (payload === '[DONE]') {
      done = true;
      continue;
    }
    try {
      const parsed = JSON.parse(payload) as {
        delta?: unknown;
        response?: unknown;
        choices?: { delta?: { content?: unknown } }[];
      };
      const piece =
        typeof parsed.delta === 'string'
          ? parsed.delta
          : typeof parsed.choices?.[0]?.delta?.content === 'string'
            ? parsed.choices[0].delta.content
            : typeof parsed.response === 'string'
              ? parsed.response
              : null;
      if (piece) deltas.push(piece);
    } catch {
      // Ignore malformed SSE lines from intermediary proxies.
    }
  }

  return { deltas, done, rest };
}

export async function fetchChatStatus(edgeUrl: string | null): Promise<ChatStatusInfo> {
  if (!edgeUrl) return { ready: false, model: null, requiresTurnstile: false };
  try {
    const response = await fetch(`${edgeUrl}/chat/status`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return { ready: false, model: null, requiresTurnstile: false };
    const body = (await response.json()) as { ready?: unknown; model?: unknown; requiresTurnstile?: unknown };
    return {
      ready: body.ready === true,
      model: typeof body.model === 'string' ? body.model : null,
      requiresTurnstile: body.requiresTurnstile === true,
    };
  } catch {
    return { ready: false, model: null, requiresTurnstile: false };
  }
}

export interface SendChatOptions {
  messages: ChatMessage[];
  currentPath: string;
  knowledge: ChatKnowledge;
  edgeUrl: string | null;
  turnstileToken?: string | null;
  signal?: AbortSignal;
  onDelta?: (delta: string) => void;
}

/**
 * Calls the Cloudflare Workers AI `/chat` stream when connected, and transparently falls back
 * to the zero-cost grounded local lookup if running locally, offline, or past the daily free cap.
 */
export async function sendChatMessage(options: SendChatOptions): Promise<ChatReplyResult> {
  const { messages, currentPath, knowledge, edgeUrl, turnstileToken, signal, onDelta } = options;

  const localFallback = (reason: ChatFallbackReason): ChatReplyResult => {
    const text = answerLocally({ ...knowledge, messages, currentPath });
    onDelta?.(text);
    return { mode: 'local-fallback', text, fallbackReason: reason };
  };

  if (!edgeUrl) {
    return localFallback('not-configured');
  }

  let response: Response;
  try {
    response = await fetch(`${edgeUrl}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: messages.slice(-8),
        currentPath,
        ...(turnstileToken ? { turnstileToken } : {}),
      }),
      signal,
    });
  } catch (error) {
    if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw error;
    }
    return localFallback('unavailable');
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
    const code = body.code ?? 'error';
    const message = body.error ?? 'The AI assistant could not answer right now.';

    if (code === 'daily_limit') {
      return localFallback('daily-limit');
    }
    if (code === 'ai_unavailable' || code === 'ai_error' || response.status >= 500 || response.status === 404) {
      return localFallback('unavailable');
    }
    throw new ChatRequestError(message, code, response.status);
  }

  const contentType = response.headers.get('Content-Type') ?? '';
  const model = response.headers.get('X-Chat-Model');

  if (!response.body || !contentType.includes('text/event-stream')) {
    const text = (await response.text()).trim();
    if (!text) return localFallback('unavailable');
    onDelta?.(text);
    return { mode: 'workers-ai', text, model };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const decoded = decoder.decode(value, { stream: true });
      const parsed = parseSseChunk(buffer, decoded);
      buffer = parsed.rest;
      for (const delta of parsed.deltas) {
        fullText += delta;
        onDelta?.(delta);
      }
      if (parsed.done) break;
    }
    const trailing = decoder.decode();
    if (buffer || trailing) {
      const parsed = parseSseChunk(buffer, `${trailing}\n`);
      for (const delta of parsed.deltas) {
        fullText += delta;
        onDelta?.(delta);
      }
    }
  } catch (error) {
    if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      if (fullText) return { mode: 'workers-ai', text: fullText, model };
      throw error;
    }
    if (!fullText) return localFallback('unavailable');
  } finally {
    reader.releaseLock();
  }

  if (!fullText.trim()) {
    return localFallback('unavailable');
  }

  return { mode: 'workers-ai', text: fullText, model };
}
