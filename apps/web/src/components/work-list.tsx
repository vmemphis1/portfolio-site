'use client';

import Link from 'next/link';
import { useState } from 'react';
import { cx, stagger } from './ui';

export interface WorkItem {
  slug: string;
  title: string;
  tagline: string;
  year: number;
}

/** Numbered rows separated by hairlines. Hovering a row brings it forward and dims the rest. */
export function WorkList({ items }: { items: WorkItem[] }) {
  const [active, setActive] = useState<number | null>(null);

  return (
    <ol onPointerLeave={() => setActive(null)} className="border-b border-line">
      {items.map((item, i) => (
        <li
          key={item.slug}
          onPointerEnter={() => setActive(i)}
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
  );
}
