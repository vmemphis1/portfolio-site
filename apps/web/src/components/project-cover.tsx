import type { Project } from '@portfolio/content';
import { mediaUrl } from '@/lib/media';
import { cx } from './ui';

/**
 * The first screenshot, cropped to a fixed ratio. Projects without screenshots get a plain typographic cover
 * rather than invented imagery.
 */
export function ProjectCover({ project, priority = false, className }: { project: Project; priority?: boolean; className?: string }) {
  const image = project.media[0];
  return (
    <div className={cx('relative aspect-[16/9] overflow-hidden bg-sunken', className)}>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- served from R2 through the Worker, sized at upload time
        <img
          src={mediaUrl(image.src)}
          alt={image.alt}
          width={image.width}
          height={image.height}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          className="size-full object-cover object-top"
        />
      ) : (
        <div
          className="flex size-full flex-col justify-end p-5"
          style={{
            backgroundImage: 'radial-gradient(var(--line-strong) 1px, transparent 1px)',
            backgroundSize: '14px 14px',
          }}
        >
          <p className="font-mono text-[13px] text-ink-3">{project.category}</p>
          <p className="mt-1 max-w-[18ch] text-xl font-semibold tracking-tight text-ink">{project.title}</p>
        </div>
      )}
    </div>
  );
}
