'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useChat } from './portfolio-chat';
import { cx } from './ui';

const IDLE = 'Ask about my work…';
const EXAMPLES = ['What did the volatility study find?', 'Which projects use PyTorch?', 'How does this site run for A$0?'];

/**
 * The home page's inline prompt. While it is empty and unfocused it types out example questions, and the
 * question opens the chat panel. The floating chat button hides while this is on screen.
 */
export function AskInput() {
  const { ask, setInlineVisible } = useChat();
  const formRef = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const [hint, setHint] = useState(IDLE);

  useEffect(() => {
    const el = formRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setInlineVisible(Boolean(entry?.isIntersecting)));
    observer.observe(el);
    return () => {
      observer.disconnect();
      setInlineVisible(false);
    };
  }, [setInlineVisible]);

  // Types each example, holds it, then erases it, after a quiet pause on the default text.
  useEffect(() => {
    if (focused || value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setHint(IDLE);
      return;
    }
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number) => new Promise<void>((resolve) => timers.push(setTimeout(resolve, ms)));
    void (async () => {
      await wait(3200);
      for (let n = 0; !cancelled; n = (n + 1) % EXAMPLES.length) {
        const text = EXAMPLES[n]!;
        for (let i = 1; i <= text.length && !cancelled; i++) {
          setHint(text.slice(0, i));
          await wait(38 + Math.random() * 40);
        }
        await wait(2000);
        for (let i = text.length; i >= 0 && !cancelled; i--) {
          setHint(text.slice(0, i));
          await wait(16);
        }
        await wait(500);
      }
    })();
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [focused, value]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    ask(value);
    setValue('');
  };

  const typing = hint !== IDLE;

  return (
    <form ref={formRef} onSubmit={onSubmit} className="group relative max-w-md">
      <label className="relative block">
        <span className="sr-only">Ask about my work</span>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          maxLength={600}
          className="peer w-full bg-transparent pt-1 pr-8 pb-3 text-[16px] text-ink placeholder:text-transparent focus:outline-none"
          placeholder={IDLE}
        />
        {!value ? (
          <span aria-hidden className={cx('pointer-events-none absolute top-1 left-0 text-[16px] text-ink-3 italic', typing && 'caret')}>
            {hint}
          </span>
        ) : null}
        {/* A resting hairline, with a dark line that draws across on hover and focus. */}
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-ink/60" />
        <span
          aria-hidden
          className="absolute bottom-0 left-0 h-px w-full origin-left scale-x-0 bg-ink transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-x-100 peer-focus:scale-x-100"
        />
      </label>
      <button
        type="submit"
        aria-label="Ask"
        className={cx(
          'absolute right-0 bottom-3 text-[15px] text-ink transition-all duration-500 hover:-translate-x-0.5',
          value.trim() ? 'opacity-100' : 'opacity-70',
        )}
      >
        ↵
      </button>
    </form>
  );
}
