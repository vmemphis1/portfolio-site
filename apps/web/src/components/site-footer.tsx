import Link from 'next/link';
import { profile } from '@portfolio/content';
import { ProviderDot } from './provider';
import { Container } from './ui';

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-line">
      <Container className="flex flex-col gap-4 pt-8 pb-20 text-sm text-ink-2 sm:flex-row sm:items-center sm:justify-between sm:pb-16">
        <p>
          © {new Date().getFullYear()} {profile.name}
        </p>
        <Link href="/stack" className="inline-flex items-center gap-3 hover:text-ink">
          <span className="flex items-center gap-1" aria-hidden>
            <ProviderDot id="vercel" />
            <ProviderDot id="cloudflare" />
            <ProviderDot id="supabase" />
            <ProviderDot id="aws" />
          </span>
          Runs on Vercel, Cloudflare, Supabase and AWS
        </Link>
      </Container>
    </footer>
  );
}
