import Link from 'next/link';
import { profile } from '@portfolio/content';
import { Container } from './ui';

export function SiteFooter() {
  return (
    <footer className="mt-28">
      <Container className="pb-24 text-[14px] text-ink-3 sm:pb-10">
        <div className="flex flex-col gap-2 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <p>
          © {new Date().getFullYear()} {profile.name}
        </p>
        <p className="sm:text-right">
          Built with Next.js, Cloudflare and AWS ·{' '}
          <Link href="/stack" className="link-under transition-colors hover:text-ink">
            Colophon
          </Link>
        </p>
        </div>
      </Container>
    </footer>
  );
}
