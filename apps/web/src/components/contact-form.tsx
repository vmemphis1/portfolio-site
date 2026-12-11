'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { config } from '@/lib/config';
import { cx } from './ui';
import { useVisitorPass } from './visitor-pass';

/** The same limits are enforced by the Lambda function. */
export const LIMITS = { name: 100, email: 254, message: 4000 } as const;

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'error'; message: string };

class SendError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
  ) {
    super(message);
  }
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="group relative block">
      <span className="block font-sans text-[13px] text-ink-3 transition-colors group-focus-within:text-ink">{label}</span>
      {children}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-line-strong" />
      <span
        aria-hidden
        className="absolute bottom-0 left-0 h-px w-full origin-left scale-x-0 bg-ink transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-focus-within:scale-x-100"
      />
    </label>
  );
}

const input = 'block w-full bg-transparent pt-1.5 pb-2.5 text-[19px] text-ink focus:outline-none disabled:opacity-60';

export function ContactForm() {
  const { ensure, invalidate } = useVisitorPass();
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  async function send(fields: Record<string, FormDataEntryValue | null>, retry: boolean): Promise<void> {
    const pass = await ensure();
    if (!pass) throw new SendError('This browser could not be checked. Please refresh the page and try again.', null);
    const response = await fetch(config.contactUrl!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...fields, pass }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
    if (response.ok) return;
    if (retry && body.code?.startsWith('pass_')) {
      invalidate();
      return send(fields, false);
    }
    throw new SendError(body.error ?? 'The message could not be sent. Please try again.', body.code ?? null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setStatus({ kind: 'sending' });
    try {
      await send(
        { name: data.get('name'), email: data.get('email'), message: data.get('message'), website: data.get('website') },
        true,
      );
      form.reset();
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
    }
  }

  if (status.kind === 'sent') {
    return (
      <div role="status" className="fade-in">
        <p className="text-[24px] leading-snug">Thank you. I’ll be in touch soon.</p>
        <button type="button" onClick={() => setStatus({ kind: 'idle' })} className="link-under mt-6 text-[16px] text-ink-2 hover:text-ink">
          Send another
        </button>
      </div>
    );
  }

  const sending = status.kind === 'sending';

  return (
    <form onSubmit={onSubmit} className="space-y-9">
      <div className="grid gap-9 sm:grid-cols-2 sm:gap-8">
        <Field label="Name">
          <input name="name" type="text" required maxLength={LIMITS.name} autoComplete="name" disabled={sending} className={input} />
        </Field>
        <Field label="Email">
          <input name="email" type="email" required maxLength={LIMITS.email} autoComplete="email" disabled={sending} className={input} />
        </Field>
      </div>
      <Field label="Message">
        <textarea name="message" required rows={5} maxLength={LIMITS.message} disabled={sending} className={cx(input, 'resize-none leading-relaxed')} />
      </Field>

      {/* Hidden from people. Bots that fill in every field give themselves away here. */}
      <div aria-hidden className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label>
          Website
          <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {status.kind === 'error' ? (
        <p role="alert" className="fade-in text-[16px] text-critical-text">
          {status.message}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={sending}
        className="group inline-flex items-center gap-3 rounded-full bg-ink py-3 pr-5 pl-6 text-[16px] text-page transition-all duration-300 hover:gap-4 active:scale-[0.98] disabled:cursor-wait disabled:opacity-70"
      >
        {sending ? 'Sending' : 'Send'}
        <span aria-hidden className={cx('transition-transform duration-500', sending ? 'animate-pulse' : 'group-hover:translate-x-0.5')}>
          →
        </span>
      </button>
    </form>
  );
}
