import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { ArrowRight, ArrowUpRight } from './icons';

export const cx = (...classes: (string | false | null | undefined)[]): string => classes.filter(Boolean).join(' ');

export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('mx-auto w-full max-w-5xl px-5 sm:px-8', className)}>{children}</div>;
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="pt-14 pb-10 sm:pt-20">
      <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h1>
      {children ? <div className="mt-4 max-w-2xl text-lg leading-relaxed text-pretty text-ink-2">{children}</div> : null}
    </header>
  );
}

export function Section({
  id,
  title,
  action,
  children,
  className,
}: {
  id?: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={cx('scroll-mt-20 py-12', className)}>
      <div className="mb-6 flex items-baseline justify-between gap-4">
        <h2 id={headingId} className="text-xl font-semibold tracking-tight sm:text-2xl">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-[12px] leading-5 text-ink-2',
        className,
      )}
    >
      {children}
    </span>
  );
}

type ButtonVariant = 'primary' | 'secondary';

const buttonClass = (variant: ButtonVariant) =>
  cx(
    'inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors',
    variant === 'primary'
      ? 'bg-ink text-page hover:bg-ink/85'
      : 'border border-line-strong bg-surface text-ink hover:bg-sunken',
  );

export function ButtonLink({
  href,
  variant = 'primary',
  external = false,
  children,
}: {
  href: string;
  variant?: ButtonVariant;
  external?: boolean;
  children: ReactNode;
}) {
  if (external) {
    return (
      <a href={href} className={buttonClass(variant)} target="_blank" rel="noopener noreferrer">
        {children}
        <ArrowUpRight size={15} />
      </a>
    );
  }
  return (
    <Link href={href} className={buttonClass(variant)}>
      {children}
    </Link>
  );
}

export function TextLink({ href, children, ...rest }: ComponentProps<typeof Link>) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-1 text-sm font-medium text-ink-2 hover:text-ink"
      {...rest}
    >
      {children}
      <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cx('inline-flex items-center gap-1 underline decoration-line-strong hover:decoration-ink', className)}
    >
      {children}
      <ArrowUpRight size={13} className="shrink-0" />
    </a>
  );
}
