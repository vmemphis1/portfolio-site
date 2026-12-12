'use client';

import { usePathname } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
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
import { Alert, ArrowUp, Close, RotateCcw, StopSquare } from './icons';
import { cx, stagger } from './ui';
import { useVisitorPass } from './visitor-pass';

interface UiMessage extends ChatMessage {
  id: string;
  mode?: ChatReplyMode;
  fallbackReason?: ChatFallbackReason;
}

const MAX_INPUT_CHARS = 600;

export function starterPromptsFor(pathname: string, knowledge: ChatKnowledge): string[] {
  const match = pathname.match(/^\/projects\/([a-z0-9-]+)/i);
  const project = match?.[1] ? knowledge.content.projects.find((p) => p.slug === match[1]) : null;
  if (project?.slug === 'multi-cloud-portfolio') {
    return ['How does this site stay at A$0 a month?', 'Why AWS for the contact form?', 'What happens when a free tier runs out?'];
  }
  if (project) {
    return [`What did ${project.title} find?`, `What was ${project.title} built with?`, 'What else has Vahid built?'];
  }
  return ['What did the volatility study find?', 'Which projects use Python?', 'How does this site run for A$0?'];
}

interface ChatContextValue {
  /** Opens the panel, and asks the question straight away when one is given. */
  ask: (question?: string) => void;
  /** The home page's inline prompt reports whether it is on screen, so the floating button can step aside. */
  setInlineVisible: (visible: boolean) => void;
}

const ChatContext = createContext<ChatContextValue>({ ask: () => {}, setInlineVisible: () => {} });

export const useChat = () => useContext(ChatContext);

export function ChatProvider({ knowledge, children }: { knowledge: ChatKnowledge; children: ReactNode }) {
  const pathname = usePathname() || '/';
  const { ensure, invalidate } = useVisitorPass();
  const [open, setOpen] = useState(false);
  const [inlineVisible, setInlineVisible] = useState(false);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusInfo, setStatusInfo] = useState<ChatStatusInfo>({ ready: Boolean(config.edgeUrl), model: null, requiresPass: false });
  const [dailyLimited, setDailyLimited] = useState(false);
  const pending = useRef<string | null>(null);

  const launcherRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const statusRef = useRef<Promise<ChatStatusInfo> | null>(null);

  const starters = useMemo(() => starterPromptsFor(pathname, knowledge), [pathname, knowledge]);

  /** Asks the Worker once whether AI chat is on and whether it needs the visit pass. */
  const loadStatus = useCallback(() => {
    if (!config.edgeUrl) return Promise.resolve(statusInfo);
    statusRef.current ??= fetchChatStatus(config.edgeUrl).then((info) => {
      setStatusInfo(info);
      return info;
    });
    return statusRef.current;
  }, [statusInfo]);

  useEffect(() => {
    if (open) void loadStatus();
  }, [open, loadStatus]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTo({ top: node.scrollHeight, behavior: streaming ? 'auto' : 'smooth' });
  }, [messages, streaming]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
    el.style.overflowY = el.scrollHeight > 128 ? 'auto' : 'hidden';
  }, [input, open]);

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
      setError(null);
      setInput('');

      const userId = `u-${Date.now()}`;
      const assistantId = `a-${Date.now() + 1}`;
      const history: ChatMessage[] = [...messages.map(({ role, content }) => ({ role, content })), { role: 'user', content: question }];
      setMessages((prev) => [...prev, { id: userId, role: 'user', content: question }, { id: assistantId, role: 'assistant', content: '' }]);
      setStreaming(true);
      const controller = new AbortController();
      abortRef.current = controller;

      const status = await loadStatus();
      const send = async (retry: boolean): Promise<Awaited<ReturnType<typeof sendChatMessage>>> => {
        const pass = status.requiresPass ? await ensure() : null;
        // Without a pass the Worker would refuse, so answer from site data instead.
        const edgeUrl = status.ready && !dailyLimited && (!status.requiresPass || pass) ? config.edgeUrl : null;
        try {
          return await sendChatMessage({
            messages: history,
            currentPath: pathname,
            knowledge,
            edgeUrl,
            pass,
            signal: controller.signal,
            onDelta: (delta) =>
              setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m))),
          });
        } catch (err) {
          if (retry && err instanceof ChatRequestError && err.code.startsWith('pass_')) {
            invalidate();
            return send(false);
          }
          throw err;
        }
      };

      try {
        const result = await send(true);
        if (result.fallbackReason === 'daily-limit') setDailyLimited(true);
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: result.text, mode: result.mode, fallbackReason: result.fallbackReason } : m)),
        );
      } catch (err) {
        setMessages((prev) => prev.filter((m) => !(m.id === assistantId && !m.content.trim())));
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof ChatRequestError ? err.message : 'Something went wrong. Please try again.');
      } finally {
        abortRef.current = null;
        setStreaming(false);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    },
    [dailyLimited, ensure, invalidate, knowledge, loadStatus, messages, pathname, streaming],
  );

  // A question handed over by ask() is sent once the panel has opened.
  useEffect(() => {
    if (!open || !pending.current) return;
    const question = pending.current;
    pending.current = null;
    void submitQuestion(question);
  }, [open, submitQuestion]);

  const ask = useCallback((question?: string) => {
    if (question?.trim()) pending.current = question;
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => launcherRef.current?.focus());
  }, []);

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

  const context = useMemo(() => ({ ask, setInlineVisible }), [ask]);
  const showLauncher = !open && !inlineVisible;

  return (
    <ChatContext.Provider value={context}>
      {children}

      <button
        ref={launcherRef}
        type="button"
        onClick={() => ask()}
        aria-haspopup="dialog"
        aria-controls="chat-panel"
        tabIndex={showLauncher ? 0 : -1}
        aria-hidden={!showLauncher}
        className={cx(
          'group fixed right-5 bottom-5 z-40 inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-page/90 pr-4 pl-3.5 text-[15px] text-ink shadow-[0_8px_30px_-12px_rgba(0,0,0,0.3)] backdrop-blur transition-all duration-500 hover:border-ink sm:right-7 sm:bottom-7',
          showLauncher ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0',
        )}
      >
        <span aria-hidden className="relative flex size-2">
          <span className="absolute inset-0 animate-ping rounded-full bg-ink/40 [animation-duration:2.4s]" />
          <span className="relative size-2 rounded-full bg-ink" />
        </span>
        Ask
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div aria-hidden onClick={close} className="fade-in fixed inset-0 bg-ink/15 backdrop-blur-[3px]" />

          <section
            id="chat-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Ask about my work"
            className="sheet-in relative z-10 flex h-dvh w-full flex-col border-l border-line bg-page sm:w-[460px]"
          >
            <header className="flex items-center justify-between px-6 pt-5 pb-3">
              <span className="text-[15px] text-ink-3">Ask</span>
              <div className="flex items-center gap-1">
                {messages.length > 0 ? (
                  <button
                    type="button"
                    onClick={clearConversation}
                    aria-label="Start again"
                    title="Start again"
                    className="inline-flex size-8 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-sunken hover:text-ink"
                  >
                    <RotateCcw size={15} />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close"
                  title="Close (Esc)"
                  className="inline-flex size-8 items-center justify-center rounded-full text-ink-3 transition-all duration-300 hover:rotate-90 hover:bg-sunken hover:text-ink"
                >
                  <Close size={16} />
                </button>
              </div>
            </header>

            <div ref={scrollRef} role="log" aria-live="polite" className="flex-1 overflow-y-auto px-6 pb-6">
              {messages.length === 0 ? (
                <ul className="mt-6">
                  {starters.map((prompt, i) => (
                    <li key={prompt} className="rise border-t border-line last:border-b" style={stagger(i + 1)}>
                      <button
                        type="button"
                        onClick={() => void submitQuestion(prompt)}
                        className="group flex w-full items-baseline justify-between gap-4 py-3.5 text-left text-[17px] text-ink-2 transition-colors hover:text-ink"
                      >
                        <span className="transition-transform duration-500 group-hover:translate-x-1">{prompt}</span>
                        <span aria-hidden className="text-ink-3 opacity-0 transition-all duration-500 group-hover:opacity-100">
                          →
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <ol className="space-y-8 pt-4">
                  {messages.map((msg, idx) => {
                    const waiting = msg.role === 'assistant' && idx === messages.length - 1 && streaming && !msg.content;
                    return (
                      <li key={msg.id} className="fade-in">
                        {msg.role === 'user' ? (
                          <p className="text-[22px] leading-snug tracking-[-0.01em] text-ink">{msg.content}</p>
                        ) : waiting ? (
                          <span className="inline-flex gap-1 pt-1" aria-label="Thinking">
                            {[0, 1, 2].map((d) => (
                              <span key={d} className="size-1.5 animate-pulse rounded-full bg-ink-3" style={{ animationDelay: `${d * 160}ms` }} />
                            ))}
                          </span>
                        ) : (
                          <div className="text-ink-2">
                            <ChatMarkdown content={msg.content} onNavigate={() => setOpen(false)} />
                            {msg.fallbackReason ? <p className="mt-3 font-sans text-[11.5px] text-ink-3">From site search</p> : null}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}

              {error ? (
                <p role="alert" className="mt-6 flex items-start gap-2 text-[15px] text-critical-text">
                  <Alert size={16} className="mt-1 shrink-0" />
                  <span>{error}</span>
                </p>
              ) : null}
            </div>

            <form onSubmit={onSubmit} className="px-6 pt-2 pb-6">
              <div className="flex items-end gap-2 border-b border-line-strong pb-2 transition-colors focus-within:border-ink">
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={onKeyDown}
                  rows={1}
                  maxLength={MAX_INPUT_CHARS}
                  disabled={streaming}
                  placeholder="Ask a question…"
                  aria-label="Your question"
                  className="max-h-32 min-h-[32px] flex-1 resize-none overflow-hidden bg-transparent py-1 text-[17px] leading-snug text-ink placeholder:text-ink-3 focus:outline-none disabled:opacity-60"
                />
                {streaming ? (
                  <button
                    type="button"
                    onClick={stopStreaming}
                    aria-label="Stop"
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-line-strong text-ink transition-colors hover:bg-sunken"
                  >
                    <StopSquare size={12} />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    aria-label="Send"
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-page transition-all duration-300 hover:scale-105 disabled:scale-90 disabled:opacity-0"
                  >
                    <ArrowUp size={15} />
                  </button>
                )}
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </ChatContext.Provider>
  );
}
