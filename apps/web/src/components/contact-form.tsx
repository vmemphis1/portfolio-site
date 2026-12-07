'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { config } from '@/lib/config';
import { Alert, Check } from './icons';
import { cx } from './ui';

interface TurnstileApi {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** The same limits are enforced by the Lambda function. */
export const LIMITS = { name: 100, email: 254, message: 4000 } as const;

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'error'; message: string };

const field =
  'mt-1.5 block w-full rounded-lg border border-line-strong bg-surface px-3.5 py-2.5 text-[15px] text-ink placeholder:text-ink-3 transition-colors focus:border-ink focus:outline-none disabled:opacity-60';

export function ContactForm() {
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [messageLength, setMessageLength] = useState(0);

  useEffect(() => {
    const siteKey = config.turnstileSiteKey;
    if (!siteKey || !widget.current) return;
    let cancelled = false;

    const render = () => {
      if (cancelled || !window.turnstile || !widget.current || widgetId.current) return;
      widgetId.current = window.turnstile.render(widget.current, {
        sitekey: siteKey,
        action: 'contact',
        size: 'flexible',
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        callback: (value: string) => setToken(value),
        'expired-callback': () => setToken(null),
        'error-callback': () => setToken(null),
      });
    };

    if (window.turnstile) {
      render();
    } else {
      let script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
      if (!script) {
        script = document.createElement('script');
        script.src = SCRIPT_SRC;
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', render);
    }

    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, []);

  const resetCheck = () => {
    // Turnstile tokens work once, so any attempt needs a fresh one.
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
    setToken(null);
  };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!token) {
      setStatus({ kind: 'error', message: 'Please wait for the security check to finish, then send again.' });
      return;
    }
    const data = new FormData(form);
    setStatus({ kind: 'sending' });
    try {
      const response = await fetch(config.contactUrl!, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.get('name'),
          email: data.get('email'),
          message: data.get('message'),
          website: data.get('website'),
          token,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? 'The message could not be sent. Please try again.');
      form.reset();
      setMessageLength(0);
      setStatus({ kind: 'sent' });
    } catch (error) {
      const message =
        error instanceof DOMException && error.name === 'TimeoutError'
          ? 'The server took too long to answer. Please try again.'
          : error instanceof TypeError
            ? 'The message could not reach the server. Check your connection and try again.'
            : error instanceof Error
              ? error.message
              : 'The message could not be sent. Please try again.';
      setStatus({ kind: 'error', message });
    } finally {
      resetCheck();
    }
  }

  const sending = status.kind === 'sending';

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Name
          <input name="name" type="text" required maxLength={LIMITS.name} autoComplete="name" disabled={sending} className={field} />
        </label>
        <label className="block text-sm font-medium">
          Email
          <input name="email" type="email" required maxLength={LIMITS.email} autoComplete="email" disabled={sending} className={field} />
        </label>
      </div>
      <label className="block text-sm font-medium">
        Message
        <textarea
          name="message"
          required
          rows={7}
          maxLength={LIMITS.message}
          disabled={sending}
          onChange={(e) => setMessageLength(e.target.value.length)}
          className={cx(field, 'resize-y leading-relaxed')}
        />
        <span className="mt-1 block text-right font-mono text-[12px] font-normal text-ink-3 tabular">
          {messageLength.toLocaleString('en-AU')} / {LIMITS.message.toLocaleString('en-AU')}
        </span>
      </label>

      {/* Hidden from people. Bots that fill in every field give themselves away here. */}
      <div aria-hidden className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label>
          Website
          <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div ref={widget} className="min-h-[65px]" />

      {status.kind === 'error' ? (
        <p role="alert" className="flex items-start gap-2 text-[15px] text-critical-text">
          <Alert size={18} className="mt-0.5 shrink-0" />
          {status.message}
        </p>
      ) : null}
      {status.kind === 'sent' ? (
        <p role="status" className="flex items-start gap-2 text-[15px] text-good-text">
          <Check size={18} className="mt-0.5 shrink-0" />
          Message sent. Thank you, a reply will come by email.
        </p>
      ) : null}

      <button
        type="submit"
        disabled={sending}
        className="inline-flex h-10 items-center rounded-lg bg-ink px-5 text-sm font-medium text-page transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {sending ? 'Sending…' : 'Send message'}
      </button>
    </form>
  );
}
