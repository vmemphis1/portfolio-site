import type { ReactNode } from 'react';
import { providers, type ProviderId } from '@portfolio/content';
import { ArchitectureDiagram } from './architecture-diagram';
import { config, passEnabled } from '@/lib/config';
import { getContent } from '@/lib/content';
import { formatDate, timeAgo } from '@/lib/format';
import { getGithubActivity } from '@/lib/github';
import { hostName, ProviderDot, ProviderLabel } from './provider';
import { cx, ExternalLink, stagger } from './ui';

/** The project whose page explains how this site itself is built. */
export const MULTI_CLOUD_SLUG = 'multi-cloud-portfolio';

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

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="mt-16 scroll-mt-16" data-reveal>
      <h2 id={`${id}-heading`} className="mb-6 text-[13px] tracking-[0.14em] text-ink-3 uppercase">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Disclosure({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className="group border-t border-line">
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

/**
 * How this site splits its work across four platforms and stays inside every free tier. Shown on the
 * multi-cloud portfolio's own project page.
 */
export async function MultiCloudDetails() {
  const [{ source }, github] = await Promise.all([getContent(), getGithubActivity()]);
  const mediaLive = !config.mediaUrl.startsWith('/');

  // Each service has a fallback, so the site keeps working when one is down. This shows which is in use.
  const services = [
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
    <>
      <Block id="architecture" title="Architecture">
        {/* The diagram needs more room than the text column, so it widens on large screens and scrolls on small ones. */}
        <div className="-mx-6 overflow-x-auto px-6 sm:mx-0 sm:px-0 lg:relative lg:left-1/2 lg:w-[56rem] lg:-translate-x-1/2 lg:overflow-visible">
          <div className="min-w-[760px]">
            <ArchitectureDiagram />
          </div>
        </div>
        <dl className="mt-10 grid gap-x-10 sm:grid-cols-2">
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
      </Block>

      <Block id="status" title="Live status">
        <dl className="border-b border-line">
          {services.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-4 border-t border-line py-3.5">
              <dt className="text-[16px]">{row.label}</dt>
              <dd className="flex items-baseline gap-3 text-right text-[15px] text-ink-2">
                {row.value}
                <Status live={row.live} />
              </dd>
            </div>
          ))}
        </dl>
      </Block>

      <Block id="platforms" title="Platforms">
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
                  <span className="text-[14px] text-ink-3">{provider.role}</span>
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
                  <h3 className="mb-2 text-[14px] text-ink-3">Region</h3>
                  <p>{provider.region}</p>
                </div>
                <div className="md:col-span-2">
                  <h3 className="mb-2 text-[14px] text-ink-3">At the free limit</h3>
                  <p>{provider.atTheLimit}</p>
                </div>
              </div>
            </Disclosure>
          ))}
        </div>
      </Block>

      <Block id="free-tier" title="Free tier budget">
        <dl className="grid grid-cols-2 gap-y-8 sm:grid-cols-4">
          {providers.map((provider, i) => (
            <div key={provider.id} data-reveal style={stagger(i)} className="flex flex-col-reverse justify-end">
              <dt className="mt-2 text-[14px] leading-snug text-ink-3">
                <ProviderLabel id={provider.id} className="text-ink-2" />
                <span className="mt-0.5 block pl-[18px] text-[13px]">{limitOutcome[provider.id]}</span>
              </dt>
              <dd className="text-[2.2rem] leading-none tracking-[-0.02em]">A$0</dd>
            </div>
          ))}
        </dl>

        <div className="mt-12 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[15px]">
            <caption className="pb-3 text-left text-[13px] text-ink-3">
              Expected use assumes about 2,000 visits a month. Allowances checked December 2026.
            </caption>
            <thead>
              <tr className="border-b border-line-strong text-[13px] text-ink-3">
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
                      <ExternalLink href={provider.docsUrl} className="text-[13px] text-ink-3 hover:text-ink">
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
        <ul className="list-dash space-y-2 text-[16px] leading-relaxed text-ink-2">
          {guardrails.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Block>
    </>
  );
}
