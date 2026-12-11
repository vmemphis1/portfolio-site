import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { providers, type ProviderId } from '@portfolio/content';
import { ArchitectureDiagram } from '@/components/architecture-diagram';
import { LatencyTest } from '@/components/latency-test';
import { hostName, ProviderDot, ProviderLabel } from '@/components/provider';
import { Container, ExternalLink, PageTitle, Section, cx, stagger } from '@/components/ui';
import { config, passEnabled } from '@/lib/config';
import { getContent } from '@/lib/content';
import { formatDate, timeAgo } from '@/lib/format';
import { getGithubActivity } from '@/lib/github';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Stack',
  description: 'How this site splits its work across Vercel, Cloudflare, Supabase and AWS, and stays inside every free tier.',
  alternates: { canonical: '/stack' },
};

const flows: { title: string; providers: ProviderId[]; body: string }[] = [
  { title: 'Pages', providers: ['vercel'], body: 'Generated ahead of time and served from Vercel’s CDN, regenerated hourly or when content changes.' },
  { title: 'Content', providers: ['supabase', 'vercel'], body: 'Projects and skills live in Postgres. A database trigger asks Vercel to rebuild when a row changes.' },
  { title: 'GitHub activity', providers: ['cloudflare'], body: 'A Cron Trigger caches commit data in KV every six hours, so GitHub’s limits never reach a visitor.' },
  { title: 'Screenshots', providers: ['cloudflare'], body: 'Stored in R2 and served by the Worker, with no download fees.' },
  { title: 'Visit check', providers: ['cloudflare'], body: 'One background Turnstile check per visit earns a signed 12-hour pass. Pages stay open to readers and AI agents.' },
  { title: 'AI chat', providers: ['cloudflare', 'supabase'], body: 'Workers AI answers from live site content, inside a hard-capped daily free allowance.' },
  { title: 'Contact form', providers: ['aws'], body: 'A Lambda in Sydney checks the visit pass, stores the message in DynamoDB for 90 days and emails it through SNS.' },
  { title: 'Keep-alive', providers: ['cloudflare', 'supabase'], body: 'A query every six hours keeps the free database from pausing.' },
];

const limitOutcome: Record<ProviderId, string> = {
  vercel: 'Paused, never billed',
  cloudflare: 'Requests fail, never billed',
  supabase: 'Restricted, never billed',
  aws: 'Billed, so alerts are set',
};

const guardrails = [
  'AI chat checks the origin and the visit pass, limits each network to 12 chats in ten minutes and caps the day’s total.',
  'The contact function checks the visit pass before it writes anything or sends an email.',
  'DynamoDB runs on one provisioned read and write unit, so heavy traffic is throttled rather than billed.',
  'Messages expire after 90 days and logs after one week.',
  'An AWS budget warns if the month’s forecast passes US$1, about A$1.50.',
];

function Disclosure({ summary, children, className }: { summary: ReactNode; children: ReactNode; className?: string }) {
  return (
    <details className={cx('group border-t border-line', className)}>
      <summary className="flex items-baseline justify-between gap-6 py-4 transition-colors hover:text-ink">
        {summary}
        <span aria-hidden className="text-ink-3 transition-transform duration-500 group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="fade-in pb-6">{children}</div>
    </details>
  );
}

function Status({ live }: { live: boolean }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 font-sans text-[12px]', live ? 'text-good-text' : 'text-ink-3')}>
      <span aria-hidden className={cx('size-1.5 rounded-full', live ? 'bg-good' : 'border border-ink-3')} />
      {live ? 'Live' : 'Fallback'}
    </span>
  );
}

export default async function StackPage() {
  const [{ content, source }, github] = await Promise.all([getContent(), getGithubActivity()]);
  const mediaLive = !config.mediaUrl.startsWith('/');
  const hosted = content.projects.filter((p) => p.hosting.host !== 'local');
  const local = content.projects.filter((p) => p.hosting.host === 'local');

  const sources = [
    { label: 'Content', live: source.kind === 'supabase', value: source.kind === 'supabase' ? 'Supabase Postgres' : 'Bundled copy' },
    {
      label: 'GitHub activity',
      live: github.source === 'edge',
      value: github.source === 'edge' ? `Worker cache, ${timeAgo(github.refreshedAt)}` : `Snapshot, ${formatDate(github.refreshedAt)}`,
    },
    { label: 'Screenshots', live: mediaLive, value: mediaLive ? 'Cloudflare R2' : 'Bundled files' },
    { label: 'AI chat', live: Boolean(config.edgeUrl), value: config.edgeUrl ? 'Cloudflare Workers AI' : 'Local site search' },
    { label: 'Visit check', live: passEnabled, value: passEnabled ? 'Cloudflare Turnstile' : 'Not connected' },
    { label: 'Contact form', live: Boolean(config.contactUrl && passEnabled), value: config.contactUrl ? 'AWS Lambda, Sydney' : 'Not connected' },
  ];

  return (
    <Container wide className="pt-20 sm:pt-28">
      <PageTitle className="max-w-[40rem]">How this site runs.</PageTitle>

      <ul className="rise mt-14 grid grid-cols-2 gap-y-6 border-y border-line py-6 sm:grid-cols-4" style={stagger(2)}>
        {providers.map((provider) => (
          <li key={provider.id}>
            <Link href={`#${provider.id}`} className="group block">
              <span className="flex items-center gap-2 text-[17px]">
                <ProviderDot id={provider.id} className="transition-transform duration-500 group-hover:scale-150" />
                {provider.name}
              </span>
              <span className="mt-1 block pr-4 pl-[18px] text-[14px] leading-snug text-ink-3">{provider.role}</span>
            </Link>
          </li>
        ))}
      </ul>

      <Section id="architecture" title="Architecture">
        <div className="-mx-6 overflow-x-auto px-6 sm:mx-0 sm:px-0">
          <div className="min-w-[760px]">
            <ArchitectureDiagram />
          </div>
        </div>
        <dl className="mt-10 grid gap-x-12 sm:grid-cols-2">
          {flows.map((flow, i) => (
            <div key={flow.title} data-reveal style={stagger(i % 2)} className="border-t border-line py-4">
              <dt className="flex items-center gap-2 text-[17px]">
                <span className="flex items-center gap-1" aria-hidden>
                  {flow.providers.map((id) => (
                    <ProviderDot key={id} id={id} className="size-2" />
                  ))}
                </span>
                {flow.title}
                <span className="sr-only">, using {flow.providers.map((id) => hostName[id]).join(' and ')}</span>
              </dt>
              <dd className="mt-1 text-[15px] leading-relaxed text-pretty text-ink-2">{flow.body}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section id="latency" title="Live response test">
        <LatencyTest />
      </Section>

      <Section id="sources" title="This page’s data">
        <dl className="grid gap-x-12 sm:grid-cols-2">
          {sources.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-4 border-t border-line py-3.5">
              <dt className="text-[16px]">{row.label}</dt>
              <dd className="flex items-baseline gap-3 text-right text-[15px] text-ink-2">
                {row.value}
                <Status live={row.live} />
              </dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section id="platforms" title="Platforms">
        <div className="border-b border-line">
          {providers.map((provider) => (
            <Disclosure
              key={provider.id}
              summary={
                <span id={provider.id} className="flex flex-1 scroll-mt-20 flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                  <span className="flex items-center gap-2.5 text-[20px]">
                    <ProviderDot id={provider.id} />
                    {provider.name}
                  </span>
                  <span className="font-sans text-[13px] text-ink-3">{provider.region}</span>
                </span>
              }
            >
              <div className="grid gap-8 text-[15px] leading-relaxed text-ink-2 md:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-[14px] text-ink-3">Strengths</h3>
                  <ul className="list-dash space-y-1.5">
                    {provider.strengths.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="mb-2 text-[14px] text-ink-3">Weaknesses</h3>
                  <ul className="list-dash space-y-1.5">
                    {provider.weaknesses.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="mb-2 text-[14px] text-ink-3">Services</h3>
                  <p>{provider.services.join(', ')}</p>
                </div>
                <div>
                  <h3 className="mb-2 text-[14px] text-ink-3">At the free limit</h3>
                  <p>{provider.atTheLimit}</p>
                </div>
              </div>
            </Disclosure>
          ))}
        </div>
      </Section>

      <Section id="free-tier" title="Free tier budget">
        <dl className="grid grid-cols-2 gap-y-8 sm:grid-cols-4">
          {providers.map((provider, i) => (
            <div key={provider.id} data-reveal style={stagger(i)} className="flex flex-col-reverse">
              <dt className="mt-2 text-[14px] leading-snug text-ink-3">
                <ProviderLabel id={provider.id} className="text-ink-2" />
                <span className="mt-0.5 block pl-[18px] font-sans text-[12px]">{limitOutcome[provider.id]}</span>
              </dt>
              <dd className="text-[2.2rem] leading-none tracking-[-0.02em]">A$0</dd>
            </div>
          ))}
        </dl>

        <div className="mt-12 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[15px]">
            <caption className="pb-3 text-left font-sans text-[12px] text-ink-3">
              Expected use assumes about 2,000 visits a month. Allowances checked December 2026.
            </caption>
            <thead>
              <tr className="border-b border-line-strong font-sans text-[12px] text-ink-3">
                <th scope="col" className="py-2 pr-4 font-normal">Resource</th>
                <th scope="col" className="py-2 pr-4 font-normal">Free allowance</th>
                <th scope="col" className="py-2 font-normal">Expected use</th>
              </tr>
            </thead>
            {providers.map((provider) => (
              <tbody key={provider.id}>
                <tr>
                  <th scope="rowgroup" colSpan={3} className="pt-6 pb-2 font-normal">
                    <span className="flex items-center justify-between gap-4">
                      <ProviderLabel id={provider.id} />
                      <ExternalLink href={provider.docsUrl} className="font-sans text-[12px] text-ink-3 hover:text-ink">
                        Pricing
                      </ExternalLink>
                    </span>
                  </th>
                </tr>
                {provider.limits.map((limit) => (
                  <tr key={limit.resource} className="border-t border-line">
                    <th scope="row" className="py-2.5 pr-4 font-normal">{limit.resource}</th>
                    <td className="py-2.5 pr-4 text-ink-2">{limit.allowance}</td>
                    <td className="py-2.5 text-ink-2">{limit.expectedUse}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>

        <h3 className="mt-14 mb-4 text-[15px] text-ink-3">Guardrails</h3>
        <ul className="list-dash max-w-[40rem] space-y-2 text-[16px] leading-relaxed text-ink-2">
          {guardrails.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Section>

      <Section id="projects" title="Where each project runs">
        <div className="border-b border-line">
          {[...hosted, ...local].map((project) => (
            <Disclosure
              key={project.slug}
              summary={
                <span className="flex flex-1 flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                  <span className="text-[18px]">{project.title}</span>
                  <ProviderLabel id={project.hosting.host} className="font-sans text-[13px] text-ink-3" />
                </span>
              }
            >
              <div className="max-w-[40rem] space-y-3 text-[15px] leading-relaxed text-ink-2">
                <p>{project.hosting.rationale}</p>
                {project.hosting.suggested ? (
                  <p>
                    <span className="text-ink">If hosted, {hostName[project.hosting.suggested.host]}.</span>{' '}
                    {project.hosting.suggested.rationale}
                  </p>
                ) : null}
                <Link href={`/projects/${project.slug}`} className="link-under inline-block text-ink">
                  View project
                </Link>
              </div>
            </Disclosure>
          ))}
        </div>
      </Section>
    </Container>
  );
}
