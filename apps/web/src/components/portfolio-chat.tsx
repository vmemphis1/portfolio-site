'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { ChatKnowledge, ChatMessage } from '@portfolio/content';
import {
  ChatRequestError,
  fetchChatStatus,
  sendChatMessage,
  type ChatFallbackReason,
  type ChatReplyMode,
  type ChatStatusInfo,
} from '@/lib/chat-client';
import { config } from '@/lib/config';
import { ChatMarkdown } from './chat-markdown';
import { Alert, ArrowUp, ChatBubble, Close, RotateCcw, StopSquare } from './icons';
import { ProviderDot } from './provider';
import { cx } from './ui';

interface UiMessage extends ChatMessage {
  id: string;
  mode?: ChatReplyMode;
  fallbackReason?: ChatFallbackReason;
}

const MAX_INPUT_CHARS = 600;
const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

function starterPromptsFor(pathname: string, knowledge: ChatKnowledge): string[] {
  const match = pathname.match(/^\/projects\/([a-z0-9-]+)/i);
  const project = match?.[1] ? knowledge.content.projects.find((p) => p.slug === match[1]) : null;
  if (project) {
    return [
      `What were the key takeaways from ${project.title}?`,
      `What tech stack and skills did Vahid use in ${project.title}?`,
      `Why is ${project.title} hosted this way?`,
      'What other projects has Vahid built?',
    ];
  }
  if (pathname === '/stack') {
    return [
      'How does this site stay at A$0 a month?',
      'Why did Vahid pick AWS for the contact form?',
      'What happens when a free tier runs out?',
      'What projects has Vahid built?',
    ];
  }
  return [
    'What projects has Vahid built?',
    'What did the volatility forecasting study find?',
    'Does Vahid have experience with Python and cloud?',
    'How does this site run for A$0 a month?',
  ];
}

function fallbackCaption(reason?: ChatFallbackReason): string | null {
  if (reason === 'daily-limit') return 'Answered from site data (daily free AI limit reached)';
  if (reason === 'unavailable') return 'Answered from site data (Workers AI offline)';
  if (reason === 'not-configured') return 'Answered locally from site data';
  return null;
}

export function PortfolioChat({ knowledge }: { knowledge: ChatKnowledge }) {
  const pathname = usePathname() || '/';
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusInfo, setStatusInfo] = useState<ChatStatusInfo>({
    ready: Boolean(config.edgeUrl),
    model: null,
    requiresTurnstile: false,
  });
  const [dailyLimited, setDailyLimited] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);

  const launcherRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const turnstileBoxRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetId = useRef<string | null>(null);
  const statusCheckedRef = useRef(false);

  const starters = useMemo(() => starterPromptsFor(pathname, knowledge), [pathname, knowledge]);

  // Check Worker chat readiness once the visitor first opens the drawer (zero background requests otherwise).
  useEffect(() => {
    if (!open || statusCheckedRef.current || !config.edgeUrl) return;
    statusCheckedRef.current = true;
    void fetchChatStatus(config.edgeUrl).then(setStatusInfo);
  }, [open]);

  // Render optional Turnstile challenge only if the Worker explicitly requires it.
  useEffect(() => {
    const siteKey = config.turnstileSiteKey;
    if (!open || !statusInfo.requiresTurnstile || !siteKey || !turnstileBoxRef.current) return;
    let cancelled = false;

    const render = () => {
      if (cancelled || !window.turnstile || !turnstileBoxRef.current || turnstileWidgetId.current) return;
      turnstileWidgetId.current = window.turnstile.render(turnstileBoxRef.current, {
        sitekey: siteKey,
        action: 'chat',
        size: 'flexible',
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        callback: (value: string) => setTurnstileToken(value),
        'expired-callback': () => setTurnstileToken(null),
        'error-callback': () => setTurnstileToken(null),
      });
    };

    if (window.turnstile) {
      render();
    } else {
      let script = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SRC}"]`);
      if (!script) {
        script = document.createElement('script');
        script.src = TURNSTILE_SRC;
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', render);
    }

    return () => {
      cancelled = true;
      if (turnstileWidgetId.current && window.turnstile) window.turnstile.remove(turnstileWidgetId.current);
      turnstileWidgetId.current = null;
    };
  }, [open, statusInfo.requiresTurnstile]);

  const resetTurnstile = useCallback(() => {
    if (turnstileWidgetId.current && window.turnstile) window.turnstile.reset(turnstileWidgetId.current);
    setTurnstileToken(null);
  }, []);

  // Focus composer on open, lock background scroll, and support Escape to close.
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        requestAnimationFrame(() => launcherRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Keep latest message visible while streaming.
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, streaming]);

  // Auto-size the textarea up to ~4 lines without showing a scrollbar on short inputs.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, 128);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 128 ? 'auto' : 'hidden';
  }, [input, open]);

  const closePanel = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => launcherRef.current?.focus());
  }, []);

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }, []);

  const clearConversation = useCallback(() => {
    stopStreaming();
    setMessages([]);
    setInput('');
    setError(null);
    inputRef.current?.focus();
  }, [stopStreaming]);

  const submitQuestion = useCallback(
    async (rawText: string) => {
      const question = rawText.trim();
      if (!question || streaming) return;
      if (statusInfo.requiresTurnstile && !turnstileToken) {
        setError('Please wait for the security check to finish, then send again.');
        return;
      }

      setError(null);
      setInput('');

      const userId = `u-${Date.now()}`;
      const assistantId = `a-${Date.now() + 1}`;
      const nextHistory: ChatMessage[] = [
        ...messages.map(({ role, content }) => ({ role, content })),
        { role: 'user', content: question },
      ];

      setMessages((prev) => [
        ...prev,
        { id: userId, role: 'user', content: question },
        { id: assistantId, role: 'assistant', content: '' },
      ]);
      setStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const result = await sendChatMessage({
          messages: nextHistory,
          currentPath: pathname,
          knowledge,
          edgeUrl: statusInfo.ready && !dailyLimited ? config.edgeUrl : null,
          turnstileToken,
          signal: controller.signal,
          onDelta: (delta) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m)),
            );
          },
        });

        if (result.fallbackReason === 'daily-limit') {
          setDailyLimited(true);
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: result.text, mode: result.mode, fallbackReason: result.fallbackReason }
              : m,
          ),
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setMessages((prev) => prev.filter((m) => !(m.id === assistantId && !m.content.trim())));
          return;
        }
        const message =
          err instanceof ChatRequestError
            ? err.message
            : 'Something went wrong while answering. Please try again.';
        setError(message);
        setMessages((prev) => prev.filter((m) => !(m.id === assistantId && !m.content.trim())));
      } finally {
        if (statusInfo.requiresTurnstile) resetTurnstile();
        abortRef.current = null;
        setStreaming(false);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    },
    [dailyLimited, knowledge, messages, pathname, resetTurnstile, statusInfo.ready, statusInfo.requiresTurnstile, streaming, turnstileToken],
  );

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitQuestion(input);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitQuestion(input);
    }
  };

  const aiLive = Boolean(config.edgeUrl && statusInfo.ready && !dailyLimited);

  return (
    <>
      {!open ? (
        <button
          ref={launcherRef}
          id="chat-launcher"
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={false}
          aria-controls="chat-panel"
          className="fixed right-4 bottom-4 z-40 inline-flex h-11 items-center gap-2.5 rounded-full border border-line-strong bg-ink px-4 text-sm font-medium text-page shadow-lg transition-all hover:bg-ink/90 active:scale-[0.98] sm:right-6 sm:bottom-6"
        >
          <ChatBubble size={17} />
          <span>Ask about Vahid</span>
        </button>
      ) : null}

      {open ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            aria-hidden
            onClick={closePanel}
            className="fixed inset-0 bg-ink/20 backdrop-blur-[2px] transition-opacity"
          />

          <section
            id="chat-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-heading"
            className="relative z-10 flex h-dvh w-full flex-col bg-page sm:my-3 sm:mr-3 sm:h-auto sm:w-[430px] sm:overflow-hidden sm:rounded-2xl sm:border sm:border-line-strong sm:shadow-2xl"
          >
            <header className="flex items-start justify-between gap-3 border-b border-line bg-surface px-4 py-3.5">
              <div className="min-w-0">
                <h2 id="chat-heading" className="text-[15px] font-semibold tracking-tight text-ink">
                  Ask about Vahid
                </h2>
                <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-ink-3">
                  {aiLive ? (
                    <>
                      <ProviderDot id="cloudflare" className="size-2" />
                      <span>Cloudflare Workers AI · A$0 free tier</span>
                    </>
                  ) : (
                    <>
                      <span aria-hidden className="inline-block size-2 rounded-full border border-ink-3" />
                      <span>
                        {dailyLimited ? 'Daily AI limit reached · site fallback' : 'Site search fallback · A$0'}
                      </span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-1">
                {messages.length > 0 ? (
                  <button
                    id="chat-clear"
                    type="button"
                    onClick={clearConversation}
                    aria-label="Start a new conversation"
                    title="New conversation"
                    className="inline-flex size-8 items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-sunken hover:text-ink"
                  >
                    <RotateCcw size={15} />
                  </button>
                ) : null}
                <button
                  id="chat-close"
                  type="button"
                  onClick={closePanel}
                  aria-label="Close chat"
                  title="Close (Esc)"
                  className="inline-flex size-8 items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-sunken hover:text-ink"
                >
                  <Close size={16} />
                </button>
              </div>
            </header>

            <div ref={scrollRef} role="log" aria-live="polite" className="flex-1 overflow-y-auto px-4 py-4">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col justify-between gap-6 py-2">
                  <div className="rounded-xl border border-line bg-surface p-4">
                    <p className="text-[14px] leading-relaxed text-ink">
                      Ask anything about <strong>{knowledge.content.profile.name}</strong> — his projects, technical
                      skills, research findings, or how this site runs across four cloud platforms at A$0 a month.
                    </p>
                    <p className="mt-2 text-[13px] leading-relaxed text-ink-3">
                      Replies are grounded strictly in information published on this website.
                    </p>
                  </div>

                  <div>
                    <p className="mb-2.5 text-[12px] font-medium tracking-wide text-ink-3 uppercase">Try asking</p>
                    <ul className="space-y-2">
                      {starters.map((prompt) => (
                        <li key={prompt}>
                          <button
                            type="button"
                            onClick={() => void submitQuestion(prompt)}
                            className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-left text-[13.5px] leading-snug text-ink-2 transition-colors hover:border-line-strong hover:bg-sunken hover:text-ink"
                          >
                            {prompt}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <ul className="space-y-3.5">
                  {messages.map((msg, idx) => {
                    const isLastAssistant = msg.role === 'assistant' && idx === messages.length - 1;
                    const waitingFirstToken = isLastAssistant && streaming && !msg.content;
                    const caption = msg.role === 'assistant' ? fallbackCaption(msg.fallbackReason) : null;

                    return (
                      <li
                        key={msg.id}
                        className={cx('flex flex-col', msg.role === 'user' ? 'items-end' : 'items-start')}
                      >
                        {msg.role === 'user' ? (
                          <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-ink px-3.5 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap text-page">
                            {msg.content}
                          </div>
                        ) : (
                          <div className="max-w-[94%] rounded-2xl rounded-bl-sm border border-line bg-surface px-4 py-3 text-ink">
                            {waitingFirstToken ? (
                              <span className="inline-flex items-center gap-2 text-[13.5px] text-ink-3">
                                <span className="inline-block size-1.5 animate-pulse rounded-full bg-ink-3" />
                                Thinking…
                              </span>
                            ) : (
                              <ChatMarkdown
                                content={msg.content}
                                onNavigate={() => setOpen(false)}
                              />
                            )}
                            {caption ? (
                              <p className="mt-2.5 border-t border-line pt-2 text-[11.5px] text-ink-3">{caption}</p>
                            ) : null}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {error ? (
                <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-critical/30 bg-surface px-3.5 py-2.5 text-[13px] text-critical-text">
                  <Alert size={16} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </p>
              ) : null}
            </div>

            {statusInfo.requiresTurnstile && config.turnstileSiteKey ? (
              <div className="border-t border-line bg-surface px-4 pt-3">
                <div ref={turnstileBoxRef} className="min-h-[65px]" />
              </div>
            ) : null}

            <form onSubmit={onSubmit} className="border-t border-line bg-surface px-3.5 py-3">
              <div className="flex items-end gap-2 rounded-xl border border-line-strong bg-page p-1.5 pl-3 transition-colors focus-within:border-ink">
                <textarea
                  ref={inputRef}
                  id="chat-input"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={onKeyDown}
                  rows={1}
                  maxLength={MAX_INPUT_CHARS}
                  disabled={streaming}
                  placeholder="Ask about projects, skills, or stack…"
                  aria-label="Ask a question about Vahid"
                  className="max-h-32 min-h-[36px] flex-1 resize-none overflow-hidden bg-transparent py-1.5 text-[14px] leading-snug text-ink placeholder:text-ink-3 focus:outline-none disabled:opacity-60"
                />
                {streaming ? (
                  <button
                    id="chat-stop"
                    type="button"
                    onClick={stopStreaming}
                    aria-label="Stop generating"
                    title="Stop"
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink transition-colors hover:bg-sunken"
                  >
                    <StopSquare size={14} />
                  </button>
                ) : (
                  <button
                    id="chat-send"
                    type="submit"
                    disabled={!input.trim() || (statusInfo.requiresTurnstile && !turnstileToken)}
                    aria-label="Send question"
                    title="Send (Enter)"
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-ink text-page transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowUp size={16} />
                  </button>
                )}
              </div>
              <div className="mt-1.5 flex items-center justify-between px-1 text-[11.5px] text-ink-3">
                <span>Answers use only information on this site.</span>
                {input.length > 400 ? (
                  <span className="font-mono tabular">
                    {input.length} / {MAX_INPUT_CHARS}
                  </span>
                ) : (
                  <span className="hidden font-mono sm:inline">Esc to close</span>
                )}
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </>
  );
}
