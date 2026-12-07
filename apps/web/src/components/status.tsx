import type { ProjectStatus } from '@portfolio/content';
import { cx } from './ui';

const label: Record<ProjectStatus, string> = {
  live: 'Live',
  active: 'In development',
  complete: 'Complete',
};

export function StatusBadge({ status, className }: { status: ProjectStatus; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-[13px] text-ink-2', className)}>
      <span
        aria-hidden
        className={cx(
          'size-2 rounded-full',
          status === 'live' ? 'bg-good' : status === 'active' ? 'border border-ink-3 bg-transparent' : 'bg-ink-3',
        )}
      />
      {label[status]}
    </span>
  );
}
