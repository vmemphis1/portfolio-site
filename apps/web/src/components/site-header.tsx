import Link from 'next/link';
import { profile } from '@portfolio/content';
import { NavLinks } from './nav-links';
import { ThemeToggle } from './theme-toggle';
import { Container } from './ui';

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-page/85 backdrop-blur-md">
      <Container className="flex flex-wrap items-center justify-between gap-x-3 pt-2.5 sm:h-14 sm:flex-nowrap sm:py-0">
        <Link href="/" className="order-1 shrink-0 text-[15px] font-semibold tracking-tight">
          {profile.name}
        </Link>
        <nav aria-label="Main" className="order-3 -mx-2.5 w-full py-1.5 sm:order-2 sm:mx-0 sm:ml-auto sm:w-auto sm:py-0">
          <NavLinks />
        </nav>
        <div className="order-2 sm:order-3">
          <ThemeToggle />
        </div>
      </Container>
    </header>
  );
}
