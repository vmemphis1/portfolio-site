import Link from 'next/link';
import { profile } from '@portfolio/content';
import { NavLinks } from './nav-links';
import { Container } from './ui';

export function SiteHeader() {
  const github = profile.links.find((l) => l.label === 'GitHub')?.href ?? null;
  return (
    <header>
      <Container className="flex items-baseline justify-between gap-6 pt-8 pb-4 sm:pt-10">
        <Link href="/" className="text-[17px] tracking-[-0.01em] text-ink transition-opacity hover:opacity-60">
          {profile.name}
        </Link>
        <nav aria-label="Main">
          <NavLinks github={github} />
        </nav>
      </Container>
    </header>
  );
}
