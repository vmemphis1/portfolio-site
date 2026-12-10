import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { providers, type ProviderId } from '@portfolio/content';
import { ArchitectureDiagram } from '@/components/architecture-diagram';
import { Check } from '@/components/icons';
import { LatencyTest } from '@/components/latency-test';
import { hostName, ProviderDot, ProviderLabel } from '@/components/provider';
import { Container, ExternalLink, PageHeader, Section, Tag, cx } from '@/components/ui';
import { config } from '@/lib/config';
import { getContent } from '@/lib/content';
import { formatDate, formatDateTime, timeAgo } from '@/lib/format';
import { getGithubActivity } from '@/lib/github';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Stack',
  description:
    'How this site splits its work across Vercel, Cloudflare, Supabase and AWS, with a live response test and the free tier budget for each platform.',
  alternates: { canonical: '/stack' },
};

const flows: { title: string; providers: ProviderId[]; body: string }[] = [
  {
    title: 'Pages',
    providers: ['vercel'],
    body: 'Every page is generated ahead of time and served from Vercel’s CDN. A function in Sydney regenerates a page at most once an hour, or straight away when the content changes.',
  },
  {
    title: 'Content',
    providers: ['supabase', 'vercel'],
    body: 'Projects and skills live in Postgres. Vercel reads them through the Data API with a read-only key, and a database trigger asks Vercel to rebuild the pages whenever a row changes.',
  },
  {
    title: 'GitHub activity',
    providers: ['cloudflare'],
    body: 'A Cron Trigger collects commit counts and the latest commit for each repository every six hours and stores them in KV. Pages read them from the Worker, so GitHub’s rate limits never reach a visitor.',
  },
  {
    title: 'Screenshots',
    providers: ['cloudflare'],
    body: 'Images are stored in R2 and served by the Worker with long cache headers. R2 charges nothing for downloads, however often an image is viewed.',
  },
  {
    title: 'AI chat',
    providers: ['cloudflare', 'supabase'],
    body: 'The floating assistant streams answers from Cloudflare Workers AI (Gemma 4 26B), grounded in live portfolio content from Supabase and cached GitHub stats. It stays inside the hard-capped 10,000-neuron daily free allowance and falls back to local site search when offline or capped.',
  },
  {
    title: 'Contact form',
    providers: ['aws', 'cloudflare'],
    body: 'The browser sends the message straight to a Lambda function in Sydney. It checks the Turnstile token with Cloudflare, saves the message in DynamoDB for 90 days and emails it through SNS.',
  },
  {
    title: 'Keep-alive',
    providers: ['cloudflare', 'supabase'],
    body: 'The same Cron Trigger runs a small query against Supabase every six hours, so the free project never reaches its seven-day inactivity pause.',
  },
];

const limitOutcome: Record<ProviderId, string> = {
  vercel: 'Paused, never billed',
  cloudflare: 'Requests fail, never billed',
  supabase: 'Restricted, never billed',
  aws: 'Billed, so alerts are set',
};

const guardrails = [
  'The AI chat endpoint checks the request origin, applies a hashed-IP burst limit and enforces a daily KV request cap inside Cloudflare’s hard-capped 10,000 free neurons a day. If the limit is reached, the browser switches to local site search.',
  'The contact function checks the Turnstile token before it writes anything or sends an email, so bots cannot run up usage.',
  'DynamoDB uses one provisioned read unit and one write unit instead of on-demand capacity. Heavy traffic is throttled rather than billed.',
  'Messages expire after 90 days and logs after one week, so storage stays tiny.',
  'An AWS budget emails a warning if the month’s forecast passes US$1, about A$1.50, and CloudWatch alarms report errors and throttling.',
  'Vercel, Cloudflare and Supabase stop serving rather than billing when a free limit is reached, and the site falls back to bundled content when a platform is unavailable.',
];

function SourceRow({ label, live, value, detail }: { label: string; live: boolean; value: string; detail: string }) {
  return (
    <div className="grid gap-1 px-5 py-4 sm:grid-cols-[180px_minmax(0,1fr)_auto] sm:items-center sm:gap-6">
      <dt className="font-medium">{label}</dt>
      <dd className="text-[15px] text-ink-2">
        <span className="text-ink">{value}</span>
        <span className="block text-[13px] text-ink-3">{detail}</span>
      </dd>
      <dd className="text-[13px]">
        {live ? (
          <span className="inline-flex items-center gap-1.5 text-good-text">
            <Check size={15} className="text-good" /> Live
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-ink-2">
            <span aria-hidden className="size-2 rounded-full border border-ink-3" /> Fallback
          </span>
        )}
      </dd>
    </div>
  );
}

function List({ items, className }: { items: string[]; className?: string }) {
  return (
    <ul className={cx('list-dash space-y-2 text-[15px] leading-relaxed text-ink-2', className)}>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function SubHeading({ children }: { children: ReactNode }) {
  return <h4 className="mb-2.5 text-sm font-medium text-ink">{children}</h4>;
}

export default async function StackPage() {
  const [{ content, source }, github] = await Promise.all([getContent(), getGithubActivity()]);
  const mediaLive = !config.mediaUrl.startsWith('/');
  const hosted = content.projects.filter((p) => p.hosting.host !== 'local');
  const local = content.projects.filter((p) => p.hosting.host === 'local');

  return (
    <Container>
      <PageHeader title="Stack" />

      <Section id="architecture" title="Architecture">
        <div className="overflow-x-auto rounded-xl border border-line bg-surface p-4 sm:p-6">
          <div className="min-w-[760px]">
            <ArchitectureDiagram />
          </div>
        </div>
        <ul className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {flows.map((flow) => (
            <li key={flow.title}>
              <h3 className="flex items-center gap-2 font-medium">
                <span className="flex items-center gap-1" aria-hidden>
                  {flow.providers.map((id) => (
                    <ProviderDot key={id} id={id} />
                  ))}
                </span>
                {flow.title}
                <span className="sr-only">, using {flow.providers.map((id) => hostName[id]).join(' and ')}</span>
              </h3>
              <p className="mt-1.5 text-[15px] leading-relaxed text-pretty text-ink-2">{flow.body}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="latency" title="Live response test" className="border-t border-line">
        <p className="mb-6 max-w-3xl text-[15px] leading-relaxed text-pretty text-ink-2">
          Your browser sends one request to each platform to open a connection, then five more. Each bar shows the typical
          time of those five. Cloudflare answers from the data centre nearest to you, while the other three answer from
          Sydney, so their times grow with your distance from Sydney. Hover over a bar for the first request, which includes
          setting up the connection and any cold start.
        </p>
        <LatencyTest />
      </Section>

      <Section id="sources" title="Where this page’s data came from" className="border-t border-line">
        <dl className="divide-y divide-line rounded-xl border border-line bg-surface">
          <SourceRow
            label="Content"
            live={source.kind === 'supabase'}
            value={source.kind === 'supabase' ? 'Supabase Postgres' : 'Copy bundled with the site'}
            detail={`${source.note} Generated ${formatDateTime(source.generatedAt)}.`}
          />
          <SourceRow
            label="GitHub activity"
            live={github.source === 'edge'}
            value={github.source === 'edge' ? 'Cloudflare Worker and KV' : 'Snapshot bundled with the site'}
            detail={
              github.source === 'edge'
                ? `Refreshed from GitHub ${timeAgo(github.refreshedAt)}.`
                : `Taken ${formatDate(github.refreshedAt)}.`
            }
          />
          <SourceRow
            label="Screenshots"
            live={mediaLive}
            value={mediaLive ? 'Cloudflare R2 through the Worker' : 'Files bundled with the site'}
            detail={mediaLive ? 'Copied from the site on first request, then served with no egress fees.' : 'Served by Vercel until the Worker is connected.'}
          />
          <SourceRow
            label="AI chat"
            live={Boolean(config.edgeUrl)}
            value={config.edgeUrl ? 'Cloudflare Workers AI' : 'Local site search'}
            detail={
              config.edgeUrl
                ? 'Streams grounded replies from the edge Worker inside the 10,000-neuron daily free cap.'
                : 'Answers directly in the browser from bundled site data until the Worker is connected.'
            }
          />
          <SourceRow
            label="Contact form"
            live={Boolean(config.contactUrl && config.turnstileSiteKey)}
            value={config.contactUrl ? 'AWS Lambda in Sydney' : 'Not connected'}
            detail={config.contactUrl ? 'Checked by Turnstile, stored in DynamoDB, sent by SNS.' : 'The form is turned off until the AWS stack is deployed.'}
          />
        </dl>
      </Section>

      <Section id="platforms" title="Platforms" className="border-t border-line">
        <div className="space-y-6">
          {providers.map((provider) => (
            <article key={provider.id} id={provider.id} className="scroll-mt-20 rounded-xl border border-line bg-surface">
              <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-b border-line px-5 py-4 sm:px-6">
                <div>
                  <h3 className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
                    <ProviderDot id={provider.id} className="size-3" />
                    {provider.name}
                  </h3>
                  <p className="mt-1 text-[15px] text-ink-2">{provider.role}</p>
                </div>
                <p className="text-sm text-ink-3">{provider.region}</p>
              </header>
              <div className="grid gap-8 px-5 py-5 sm:px-6 md:grid-cols-2">
                <div>
                  <SubHeading>Strengths</SubHeading>
                  <List items={provider.strengths} />
                </div>
                <div>
                  <SubHeading>Weaknesses</SubHeading>
                  <List items={provider.weaknesses} />
                </div>
              </div>
              <div className="grid gap-6 border-t border-line px-5 py-5 sm:px-6 md:grid-cols-2">
                <div>
                  <SubHeading>Services used</SubHeading>
                  <ul className="flex flex-wrap gap-1.5">
                    {provider.services.map((service) => (
                      <li key={service}>
                        <Tag>{service}</Tag>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <SubHeading>At the free limit</SubHeading>
                  <p className="text-[15px] leading-relaxed text-ink-2">{provider.atTheLimit}</p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </Section>

      <Section id="free-tier" title="Free tier budget" className="border-t border-line">
        <dl className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {providers.map((provider) => (
            <div key={provider.id} className="bg-surface px-5 py-4">
              <dt className="text-sm text-ink-2">
                <ProviderLabel id={provider.id} />
              </dt>
              <dd className="mt-2 text-xl font-semibold tracking-tight">A$0 a month</dd>
              <dd className="mt-1 text-[13px] text-ink-3">At the limit: {limitOutcome[provider.id].toLowerCase()}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-8 overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[560px] text-left text-[15px]">
            <caption className="px-5 pt-4 pb-1 text-left text-sm text-ink-3">
              Expected use assumes about 2,000 visits a month. Allowances were checked in December 2026.
            </caption>
            <thead>
              <tr className="border-b border-line text-sm text-ink-2">
                <th scope="col" className="px-5 py-3 font-medium">Resource</th>
                <th scope="col" className="px-5 py-3 font-medium">Free allowance</th>
                <th scope="col" className="px-5 py-3 font-medium">Expected use</th>
              </tr>
            </thead>
            {providers.map((provider) => (
              <tbody key={provider.id} className="border-b border-line last:border-b-0">
                <tr>
                  <th scope="rowgroup" colSpan={3} className="bg-sunken/60 px-5 py-2 text-sm font-medium">
                    <span className="flex items-center justify-between gap-4">
                      <ProviderLabel id={provider.id} />
                      <ExternalLink href={provider.docsUrl} className="text-[13px] font-normal text-ink-2">
                        Pricing
                      </ExternalLink>
                    </span>
                  </th>
                </tr>
                {provider.limits.map((limit) => (
                  <tr key={limit.resource} className="border-t border-line">
                    <th scope="row" className="px-5 py-2.5 font-normal">{limit.resource}</th>
                    <td className="px-5 py-2.5 text-ink-2">{limit.allowance}</td>
                    <td className="px-5 py-2.5 text-ink-2">{limit.expectedUse}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>

        <h3 className="mt-10 mb-3 font-medium">Guardrails</h3>
        <List items={guardrails} className="max-w-3xl" />
      </Section>

      <Section id="projects" title="Where each project runs" className="border-t border-line">
        <p className="mb-6 max-w-3xl text-[15px] leading-relaxed text-pretty text-ink-2">
          {hosted.length} of {content.projects.length} projects are hosted. The rest run locally by design, and each one
          lists the platform that would suit a hosted version.
        </p>
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {[...hosted, ...local].map((project) => (
            <li key={project.slug} className="grid gap-2 px-5 py-4 sm:grid-cols-[220px_minmax(0,1fr)] sm:gap-8 sm:px-6">
              <div>
                <Link href={`/projects/${project.slug}`} className="font-medium hover:underline">
                  {project.title}
                </Link>
                <p className="mt-1 text-sm">
                  <ProviderLabel id={project.hosting.host} className="text-ink-2" />
                </p>
              </div>
              <div className="text-[15px] leading-relaxed text-ink-2">
                <p>{project.hosting.rationale}</p>
                {project.hosting.suggested ? (
                  <p className="mt-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                      If hosted: <ProviderLabel id={project.hosting.suggested.host} />
                    </span>{' '}
                    {project.hosting.suggested.rationale}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Section>
    </Container>
  );
}
