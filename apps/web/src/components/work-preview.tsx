'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { cx } from './ui';
import type { WorkItem } from './work-list';

const GAP = 40; // between the list and the slideshow
const EDGE = 24; // kept clear at the edges of the window
const BOTTOM_EDGE = 88; // clears the floating Ask button
const MIN_WIDTH = 220; // narrower than this and the slideshow stays hidden
const MAX_WIDTH = 384;
const BARS = 12; // progress bars and the space above them
const SLIDE_MS = 2600;

type Place = { x: number; y: number; width: number; glide: boolean };

/** True on devices with a mouse or trackpad whose owner has not asked for reduced motion. */
export function useCanPreview(): boolean {
  const [can, setCan] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    const update = () => setCan(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return can;
}

/**
 * A slideshow of the hovered project's screenshots, shown in the margin beside the list so it never covers a row.
 * It glides up and down to stay level with the hovered row, and is hidden when the window is too narrow for it.
 */
export function WorkPreview({
  items,
  active,
  seen,
  list,
  rows,
}: {
  items: WorkItem[];
  active: number | null;
  /** Projects hovered so far. Only their screenshots are loaded. */
  seen: readonly string[];
  list: RefObject<HTMLOListElement | null>;
  rows: RefObject<(HTMLLIElement | null)[]>;
}) {
  const [place, setPlace] = useState<Place | null>(null);
  const [slide, setSlide] = useState({ slug: '', count: 0 });
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  const placed = useRef(false);

  const item = active === null ? null : (items[active] ?? null);
  // The last project shown stays in the frame while the slideshow fades out.
  const [shownSlug, setShownSlug] = useState<string | null>(null);
  if (item && item.slug !== shownSlug) setShownSlug(item.slug);
  const shown = item ?? items.find((project) => project.slug === shownSlug) ?? null;
  const images = shown?.images ?? [];
  const count = shown && slide.slug === shown.slug ? slide.count : 0;
  const index = images.length > 0 ? count % images.length : 0;
  const current = images[index];
  const visible = Boolean(item && item.images.length > 0 && place);

  // Stay level with the hovered row and on screen. The first placement after appearing jumps rather than glides.
  useEffect(() => {
    if (active === null) {
      placed.current = false;
      // A window resized while nothing is hovered could leave the hidden slideshow sticking out past its edge.
      const reset = () => setPlace(null);
      window.addEventListener('resize', reset);
      return () => window.removeEventListener('resize', reset);
    }
    const measure = () => {
      const listBox = list.current?.getBoundingClientRect();
      const rowBox = rows.current[active]?.getBoundingClientRect();
      if (!listBox || !rowBox) return;
      const width = Math.min(MAX_WIDTH, window.innerWidth - listBox.right - GAP - EDGE);
      if (width < MIN_WIDTH) {
        setPlace(null);
        return;
      }
      const height = (width * 10) / 16 + BARS;
      const centred = rowBox.top + rowBox.height / 2 - height / 2;
      const top = Math.max(Math.min(centred, window.innerHeight - height - BOTTOM_EDGE), EDGE);
      setPlace({ x: listBox.width + GAP, y: top - listBox.top, width, glide: placed.current });
      placed.current = true;
    };
    const frame = requestAnimationFrame(measure);
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [active, list, rows]);

  if (!place) return null;

  const advance = () => {
    if (shown) setSlide({ slug: shown.slug, count: count + 1 });
  };
  const markLoaded = (src: string) =>
    setLoaded((previous) => (previous.has(src) ? previous : new Set(previous).add(src)));

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 z-20"
      style={{
        width: place.width,
        transform: `translate3d(${place.x}px, ${place.y}px, 0)`,
        transition: place.glide ? 'transform 700ms var(--ease-out)' : 'none',
      }}
    >
      <div
        className={cx(
          'transition-[opacity,transform,filter] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]',
          visible ? 'translate-x-0 opacity-100 blur-[0px]' : '-translate-x-3 opacity-0 blur-[3px]',
        )}
      >
        <div className="relative aspect-[16/10] overflow-hidden border border-line bg-sunken shadow-[0_28px_70px_-28px_rgba(0,0,0,0.4)]">
          {items
            .filter((project) => seen.includes(project.slug))
            .flatMap((project) =>
              project.images.map((image, i) => {
                const on = project.slug === shown?.slug && i === index && loaded.has(image.src);
                return (
                  // eslint-disable-next-line @next/next/no-img-element -- screenshots already sized at upload
                  <img
                    key={image.src}
                    src={image.src}
                    alt=""
                    decoding="async"
                    onLoad={() => markLoaded(image.src)}
                    className={cx(
                      'absolute inset-0 size-full object-cover object-top transition-[opacity,transform] duration-[900ms] ease-[cubic-bezier(0.16,1,0.3,1)]',
                      on ? 'scale-100 opacity-100' : 'scale-[1.04] opacity-0',
                    )}
                  />
                );
              }),
            )}
        </div>

        {images.length > 1 ? (
          <div className="mt-2.5 flex gap-1.5">
            {images.map((image, i) => (
              <span key={image.src} className="h-[2px] flex-1 overflow-hidden rounded-full bg-line">
                {i === index ? (
                  // Remounted for every slide, so the fill restarts. It waits for the screenshot to load.
                  <span
                    key={`${shown?.slug}-${count}`}
                    onAnimationEnd={advance}
                    className="block h-full origin-left bg-ink-3"
                    style={{
                      animation: `preview-fill ${SLIDE_MS}ms linear forwards`,
                      animationPlayState: current && loaded.has(current.src) ? 'running' : 'paused',
                    }}
                  />
                ) : (
                  <span className={cx('block h-full origin-left bg-ink-3', i < index ? 'scale-x-100' : 'scale-x-0')} />
                )}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
