'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cx } from './ui';

const links = [
  { href: '/projects', label: 'Work' },
  { href: '/contact', label: 'Contact' },
];

export function NavLinks({ github }: { github: string | null }) {
  const pathname = usePathname();
  const item = 'link-sweep text-[16px] transition-colors';
  return (
    <ul className="flex items-baseline gap-5 sm:gap-7">
      {links.map((link) => {
        const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <li key={link.href}>
            <Link href={link.href} aria-current={active ? 'page' : undefined} className={cx(item, active ? 'text-ink' : 'text-ink-2 hover:text-ink')}>
              {link.label}
            </Link>
          </li>
        );
      })}
      {github ? (
        <li>
          <a href={github} target="_blank" rel="noopener noreferrer" className={cx(item, 'text-ink-2 hover:text-ink')}>
            GitHub
          </a>
        </li>
      ) : null}
    </ul>
  );
}
