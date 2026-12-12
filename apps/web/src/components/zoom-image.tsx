'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';

type Phase = 'closed' | 'opening' | 'open' | 'closing';
type Box = { left: number; top: number; width: number; height: number };

const OPEN_MS = 560;
const CLOSE_MS = 440;

type Layout = { box: Box; scrollX: number; scrollY: number };

/**
 * Where the enlarged image sits inside the full-screen layer, and how far that layer starts scrolled. It takes
 * the largest size that fits the screen, never larger than the file itself. When that would barely enlarge it,
 * such as a wide screenshot on a phone or a tall one anywhere, it is shown about twice the thumbnail's width
 * instead and can be panned: sideways for a wide image, up and down for a tall one.
 */
function layout(width: number, height: number, thumb: Box): Layout {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = vw < 640 ? 12 : 48;
  const fit = Math.min((vw - margin * 2) / width, (vh - margin * 2) / height, 1);
  let scale = fit;
  if (width * fit < thumb.width * 1.4) {
    const limit = width > height ? (vh - margin * 2) / height : (vw - margin * 2) / width;
    scale = Math.max(fit, Math.min((thumb.width * 2) / width, limit, 1));
  }
  const w = width * scale;
  const h = height * scale;
  const panX = w + margin * 2 > vw;
  const panY = h + margin * 2 > vh;
  // A pannable image opens on the part that was in the middle of the screen, so it grows in place.
  const focus = (centre: number, start: number, size: number, length: number, view: number) => {
    const share = Math.min(Math.max((centre - start) / size, 0), 1);
    return Math.min(Math.max(margin + share * length - view / 2, 0), length + margin * 2 - view);
  };
  return {
    box: { left: panX ? margin : (vw - w) / 2, top: panY ? margin : (vh - h) / 2, width: w, height: h },
    scrollX: panX ? focus(vw / 2, thumb.left, thumb.width, w, vw) : 0,
    scrollY: panY ? focus(vh / 2, thumb.top, thumb.height, h, vh) : 0,
  };
}

/** A transform that makes an element laid out at `to` appear exactly over `from`. */
const placeOver = (from: Box, to: Box): string =>
  `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`;

const boxOf = (el: HTMLElement): Box => {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { left, top, width, height };
};

/**
 * A screenshot that zooms out of the page to fill the screen when tapped, and settles back into place when
 * tapped again, on Escape, or when the page scrolls. It never opens the file in a new tab.
 */
export function ZoomImage({ src, alt, width, height }: { src: string; alt: string; width: number; height: number }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<Phase>('closed');
  const boxRef = useRef<Box | null>(null);
  const scrollRef = useRef({ x: 0, y: 0 });
  const [phase, setPhaseState] = useState<Phase>('closed');
  const [box, setBox] = useState<Box | null>(null);
  const [offset, setOffset] = useState('none');

  const setPhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  const open = () => {
    if (phaseRef.current !== 'closed' || !trigger.current) return;
    const from = boxOf(trigger.current);
    const { box: to, scrollX, scrollY } = layout(width, height, from);
    boxRef.current = to;
    scrollRef.current = { x: scrollX, y: scrollY };
    setBox(to);
    setOffset(placeOver(from, { ...to, left: to.left - scrollX, top: to.top - scrollY }));
    setPhase('opening');
  };

  // Measure the thumbnail again on the way back, in case the page has moved or the image was panned.
  const close = useCallback(() => {
    const current = phaseRef.current;
    const to = boxRef.current;
    if ((current !== 'open' && current !== 'opening') || !trigger.current || !to) return;
    const left = to.left - (dialog.current?.scrollLeft ?? 0);
    const top = to.top - (dialog.current?.scrollTop ?? 0);
    setOffset(placeOver(boxOf(trigger.current), { ...to, left, top }));
    setPhase('closing');
  }, [setPhase]);

  // Start a pannable image centred, before it is first painted.
  useLayoutEffect(() => {
    if (phase !== 'opening' || !dialog.current) return;
    dialog.current.scrollLeft = scrollRef.current.x;
    dialog.current.scrollTop = scrollRef.current.y;
  }, [phase]);

  // Paint the image over the thumbnail first, then let it travel to the centre on the next frame.
  useEffect(() => {
    if (phase !== 'opening') return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        if (phaseRef.current === 'opening') setPhase('open');
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [phase, setPhase]);

  // Once it has settled back into the page, hand focus back to the thumbnail.
  useEffect(() => {
    if (phase !== 'closing') return;
    const done = window.setTimeout(() => {
      setPhase('closed');
      trigger.current?.focus({ preventScroll: true });
    }, CLOSE_MS);
    return () => window.clearTimeout(done);
  }, [phase, setPhase]);

  // While zoomed: Escape, scrolling or resizing sends the image home, and focus stays on the dialog.
  const zoomed = phase === 'opening' || phase === 'open';
  useEffect(() => {
    if (!zoomed) return;
    dialog.current?.focus({ preventScroll: true });
    const startY = window.scrollY;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'Tab') event.preventDefault();
    };
    const onScroll = () => {
      if (Math.abs(window.scrollY - startY) > 40) close();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', close);
    };
  }, [zoomed, close]);

  const settled = phase === 'open';
  const ms = phase === 'closing' ? CLOSE_MS : OPEN_MS;
  const imageStyle: CSSProperties | undefined = box
    ? {
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
        transformOrigin: '0 0',
        transform: settled ? 'none' : offset,
        transition: phase === 'opening' ? 'none' : `transform ${ms}ms var(--ease-out), box-shadow ${ms}ms var(--ease-out)`,
      }
    : undefined;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        aria-label={`View larger: ${alt}`}
        className="group block w-full cursor-zoom-in overflow-hidden border border-line bg-surface"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- served from R2 through the Worker, sized at upload time */}
        <img
          src={src}
          alt=""
          width={width}
          height={height}
          loading="lazy"
          decoding="async"
          className={`h-auto w-full transition-transform duration-[1.2s] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.015] ${phase === 'closed' ? '' : 'opacity-0'}`}
        />
      </button>

      {phase !== 'closed' && box
        ? createPortal(
            <div
              ref={dialog}
              role="dialog"
              aria-modal="true"
              aria-label={alt}
              tabIndex={-1}
              onClick={close}
              className="fixed inset-0 z-[100] cursor-zoom-out overflow-auto overscroll-contain outline-none"
            >
              <div
                aria-hidden
                className="fixed inset-0 bg-page/80 backdrop-blur-md"
                style={{ opacity: settled ? 1 : 0, transition: `opacity ${ms}ms var(--ease-out)` }}
              />
              {/* Keeps the same margin after a pannable image as before it. */}
              <span
                aria-hidden
                className="absolute"
                style={{ left: box.left + box.width, top: box.top + box.height, width: Math.floor(box.left), height: Math.floor(box.top) }}
              />
              {/* eslint-disable-next-line @next/next/no-img-element -- the same file as the thumbnail, already loaded */}
              <img
                src={src}
                alt={alt}
                width={width}
                height={height}
                draggable={false}
                decoding="sync"
                className={`absolute max-w-none border border-line bg-surface select-none ${settled ? 'shadow-[0_40px_120px_-30px_rgba(0,0,0,0.45)]' : 'shadow-none'}`}
                style={imageStyle}
              />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
