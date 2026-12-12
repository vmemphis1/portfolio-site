import type { HostId } from '@portfolio/content';
import { cx } from './ui';

export const hostName: Record<HostId, string> = {
  vercel: 'Vercel',
  cloudflare: 'Cloudflare',
  supabase: 'Supabase',
  aws: 'AWS',
  local: 'Runs locally',
};

const dotClass: Record<HostId, string> = {
  vercel: 'bg-vercel',
  cloudflare: 'bg-cloudflare',
  supabase: 'bg-supabase',
  aws: 'bg-aws',
  local: 'bg-local',
};

/** A coloured dot that marks a platform. It always sits beside the platform's name, never alone. */
export function ProviderDot({ id, className }: { id: HostId; className?: string }) {
  return <span aria-hidden className={cx('inline-block size-2.5 shrink-0 rounded-full', dotClass[id], className)} />;
}

export function ProviderLabel({ id, className }: { id: HostId; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-2', className)}>
      <ProviderDot id={id} />
      {hostName[id]}
    </span>
  );
}
