'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { cx, stagger } from './ui';

export interface WorkItem {
  slug: string;
  title: string;
  tagline: string;
  year: number;
  image: { src: string; alt: string } | null;
}

/**
 * Numbered rows separated by hairlines. Hovering a row brings it forward, dims the rest and, on devices with a
 * fine pointer, floats a preview of the project beside the cursor.
 */
export function WorkList({ items }: { items: WorkItem[] }) {
  const listRef = useRef<HTMLOListElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const target = useRef({ x: 0, y: 0 });
  const position = useRef({ x: 0, y: 0 });
  const [active, setActive] = useState<number | null>(null);
  const [finePointer, setFinePointer] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    const update = () => setFinePointer(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  // The preview eases toward the cursor rather than snapping to it.
  useEffect(() => {
    if (active === null || !finePointer) return;
    let frame = 0;
    const tick = () => {
      const p = position.current;
      const t = target.current;
      p.x += (t.x - p.x) * 0.14;
      p.y += (t.y - p.y) * 0.14;
      const lean = Math.max(-6, Math.min(6, (t.x - p.x) * 0.04));
      if (previewRef.current) previewRef.current.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) rotate(${lean}deg)`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, finePointer]);

  const onMove = (event: PointerEvent) => {
    const box = listRef.current?.getBoundingClientRect();
    if (!box) return;
    target.current = { x: event.clientX - box.left + 28, y: event.clientY - box.top - 90 };
  };

  const onEnter = (index: number, event: PointerEvent) => {
    if (active === null) {
      onMove(event);
      position.current = { ...target.current };
    }
    setActive(index);
  };

  const shown = active !== null ? items[active] : null;

  return (
    <div className="relative">
      <ol ref={listRef} onPointerMove={onMove} onPointerLeave={() => setActive(null)} className="border-b border-line">
        {items.map((item, i) => (
          <li
            key={item.slug}
            onPointerEnter={(e) => onEnter(i, e)}
            className={cx('border-t border-line transition-opacity duration-500', active !== null && active !== i && 'opacity-35')}
          >
            {/* The reveal sits on a wrapper whose classes React never rewrites, so hover changes cannot undo it. */}
            <div data-reveal style={stagger(i)}>
            <Link
              href={`/projects/${item.slug}`}
              onFocus={() => setActive(null)}
              className="group grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-5"
            >
              <span className="tabular text-[14px] text-ink-3">{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-1.5">
                <span className="block text-[19px] leading-snug text-ink">{item.title}</span>
                <span className="mt-0.5 block text-[16px] leading-snug text-pretty text-ink-2">{item.tagline}</span>
              </span>
              <span className="tabular text-[14px] text-ink-3">{item.year}</span>
            </Link>
            </div>
          </li>
        ))}
      </ol>

      {finePointer ? (
        <div
          ref={previewRef}
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 z-20 hidden w-60 lg:block"
        >
          <div
            className={cx(
              'relative overflow-hidden rounded-md bg-sunken shadow-[0_24px_60px_-20px_rgba(0,0,0,0.35)] transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]',
              shown?.image ? 'scale-100 opacity-100' : 'scale-90 opacity-0',
            )}
          >
            {items.map((item) =>
              item.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- small decorative preview, already sized at upload
                <img
                  key={item.slug}
                  src={item.image.src}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className={cx(
                    'aspect-[4/3] w-full object-cover object-top transition-opacity duration-300',
                    shown?.slug === item.slug ? 'opacity-100' : 'absolute inset-0 opacity-0',
                  )}
                />
              ) : null,
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
