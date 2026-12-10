import { afterEach, describe, expect, it, vi } from 'vitest';
import { localContent } from '@portfolio/content';
import { classifyHref, parseInlineTokens } from '@/components/chat-markdown';
import { ChatRequestError, parseSseChunk, sendChatMessage } from '@/lib/chat-client';

function streamFrom(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

describe('parseSseChunk', () => {
  it('reconstructs deltas split across chunk boundaries and stops at [DONE]', () => {
    const first = parseSseChunk('', 'data: {"del');
    expect(first.deltas).toEqual([]);
    expect(first.done).toBe(false);

    const second = parseSseChunk(first.rest, 'ta":"Hello "}\n\ndata: {"delta":"Vahid"}\n\ndata: [DONE]\n\n');
    expect(second.deltas).toEqual(['Hello ', 'Vahid']);
    expect(second.done).toBe(true);
    expect(second.rest).toBe('');
  });
});

describe('sendChatMessage', () => {
  afterEach(() => vi.unstubAllGlobals());

  const base = {
    knowledge: { content: localContent },
    currentPath: '/',
    messages: [{ role: 'user' as const, content: 'Where is Vahid based?' }],
  };

  it('answers locally when no edge URL is configured', async () => {
    const deltas: string[] = [];
    const result = await sendChatMessage({ ...base, edgeUrl: null, onDelta: (d) => deltas.push(d) });
    expect(result.mode).toBe('local-fallback');
    expect(result.fallbackReason).toBe('not-configured');
    expect(result.text).toContain('Brisbane, Australia');
    expect(deltas.join('')).toBe(result.text);
  });

  it('streams replies from Workers AI when the edge Worker answers with SSE', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(streamFrom(['data: {"delta":"Vahid lives in "}\n\n', 'data: {"delta":"Brisbane."}\n\ndata: [DONE]\n\n']), {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream', 'X-Chat-Model': '@cf/google/gemma-4-26b-a4b-it' },
          }),
      ),
    );
    const deltas: string[] = [];
    const result = await sendChatMessage({ ...base, edgeUrl: 'https://edge.example', onDelta: (d) => deltas.push(d) });
    expect(result).toEqual({
      mode: 'workers-ai',
      text: 'Vahid lives in Brisbane.',
      model: '@cf/google/gemma-4-26b-a4b-it',
    });
    expect(deltas).toEqual(['Vahid lives in ', 'Brisbane.']);
  });

  it('falls back to site data when the daily Workers AI cap is hit', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'Daily limit reached', code: 'daily_limit' }, { status: 429 })),
    );
    const result = await sendChatMessage({ ...base, edgeUrl: 'https://edge.example' });
    expect(result.mode).toBe('local-fallback');
    expect(result.fallbackReason).toBe('daily-limit');
    expect(result.text).toContain('Brisbane');
  });

  it('surfaces per-IP burst rate limits as a ChatRequestError instead of bypassing them', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'Too many messages', code: 'rate_limited' }, { status: 429 })),
    );
    await expect(sendChatMessage({ ...base, edgeUrl: 'https://edge.example' })).rejects.toBeInstanceOf(ChatRequestError);
  });
});

describe('chat markdown sanitisation', () => {
  it('allows relative internal paths and https URLs while blocking unsafe schemes', () => {
    expect(classifyHref('/projects/kindred')).toEqual({ safe: true, href: '/projects/kindred', internal: true });
    expect(classifyHref('https://github.com/vmemphis1')).toEqual({
      safe: true,
      href: 'https://github.com/vmemphis1',
      internal: false,
    });
    expect(classifyHref('javascript:alert(1)')).toEqual({ safe: false });
    expect(classifyHref('//evil.example/phish')).toEqual({ safe: false });
    expect(classifyHref('http://insecure.example')).toEqual({ safe: false });
  });

  it('parses bold, code and safe links while downgrading unsafe links to plain text', () => {
    const tokens = parseInlineTokens('See **[Kindred](/projects/kindred)** and `Python` and [bad](javascript:void(0))');
    expect(tokens).toEqual([
      { kind: 'text', value: 'See ' },
      { kind: 'bold', value: '[Kindred](/projects/kindred)' },
      { kind: 'text', value: ' and ' },
      { kind: 'code', value: 'Python' },
      { kind: 'text', value: ' and ' },
      { kind: 'text', value: 'bad' },
    ]);
  });
});
