import type { ProviderId, ProviderProfile } from './types';

/**
 * What each platform does for this site, what it is good and bad at, and the free allowances that matter.
 * Expected use assumes about 2,000 visits a month. Allowances were checked in December 2026.
 */
export const providers: ProviderProfile[] = [
  {
    id: 'vercel',
    name: 'Vercel',
    role: 'Renders and serves every page',
    services: ['Next.js hosting', 'Static generation with on-demand revalidation', 'Vercel Functions', 'Preview deployments'],
    strengths: [
      'Built for Next.js. Static generation, revalidation and streaming work without configuration.',
      'Every push gets its own preview URL, so changes can be reviewed before they go live.',
      'Static pages are served from a global CDN, and functions run in one chosen region, Sydney here.',
      'Deploys straight from Git, with instant rollback to any earlier deployment.',
    ],
    weaknesses: [
      'The Hobby plan is for personal, non-commercial use only.',
      'Extra usage cannot be bought on Hobby. Reaching a limit pauses the feature or the project.',
      'Some features are specific to the platform, which makes moving elsewhere harder.',
      'Functions stop after 300 seconds on Hobby, so long jobs belong somewhere else.',
    ],
    atTheLimit:
      'Nothing is billed. Hobby usage cannot be increased by paying, so a project that reaches a limit can be paused until the next cycle.',
    limits: [
      { resource: 'Fast data transfer', allowance: '100 GB a month', expectedUse: 'Under 2 GB' },
      { resource: 'Edge requests', allowance: '1,000,000 a month', expectedUse: 'About 60,000' },
      { resource: 'Function invocations', allowance: '1,000,000 a month', expectedUse: 'Under 5,000' },
      { resource: 'Active CPU', allowance: '4 hours a month', expectedUse: 'A few minutes' },
    ],
    region: 'Global CDN, functions in Sydney (syd1)',
    docsUrl: 'https://vercel.com/docs/plans/hobby',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    role: 'Edge API, AI chat, GitHub data cache and media',
    services: ['Workers', 'Workers AI', 'Cron Triggers', 'KV', 'Durable Objects', 'R2', 'Turnstile'],
    strengths: [
      'Code runs in more than 330 cities with no cold start, because Workers use lightweight isolates instead of containers.',
      'Workers AI runs open models at the edge through a binding, with 10,000 free neurons a day and zero data retention.',
      'R2 has no egress fees, so screenshots and video cost nothing per download.',
      'Hard limits on the free plan. Going over returns an error instead of a bill.',
    ],
    weaknesses: [
      'Each request gets 10 ms of CPU time on the free plan, so heavy computation does not fit.',
      'The runtime is not full Node.js. Many npm packages work with the compatibility flag, but not all.',
      'KV is eventually consistent, so a change can take about a minute to reach every location, and the free plan allows 1,000 writes a day.',
      'Large native libraries such as PyTorch cannot run in a Worker.',
    ],
    atTheLimit:
      'Nothing is billed. Requests over a daily Worker, Workers AI or Durable Objects limit fail with an error until the count resets at midnight UTC.',
    limits: [
      { resource: 'Worker requests', allowance: '100,000 a day', expectedUse: 'About 400 a day' },
      { resource: 'Workers AI', allowance: '10,000 neurons a day', expectedUse: 'Under 2,000 a day' },
      { resource: 'CPU time', allowance: '10 ms per request', expectedUse: 'Under 5 ms' },
      { resource: 'KV writes', allowance: '1,000 a day', expectedUse: 'Four a day' },
      { resource: 'Durable Object requests', allowance: '100,000 a day', expectedUse: 'Two per AI chat' },
      { resource: 'R2 storage', allowance: '10 GB a month', expectedUse: 'Under 5 MB' },
      { resource: 'R2 reads', allowance: '10 million a month', expectedUse: 'About 10,000' },
    ],
    region: 'Every Cloudflare location',
    docsUrl: 'https://developers.cloudflare.com/workers/platform/pricing/',
  },
  {
    id: 'supabase',
    name: 'Supabase',
    role: 'Content database that triggers page rebuilds',
    services: ['Postgres', 'Data API', 'Row level security', 'Table editor', 'Database webhooks with pg_net'],
    strengths: [
      'A full Postgres database with joins, constraints and SQL functions, not just a key-value store.',
      'An instant REST API generated from the schema, secured by row level security.',
      'The table editor works as a free content management system.',
      'Open source and standard Postgres, so the data and SQL move easily to another host.',
    ],
    weaknesses: [
      'Free projects pause after a week without activity and must be restored from the dashboard.',
      'Each free project gets a 500 MB database and no automatic backups.',
      'An account can have two active free projects.',
      'The database lives in one region, so direct queries are slower for visitors far from Sydney.',
    ],
    atTheLimit:
      'Nothing is billed on the free plan. A project over its quota can be restricted, and an idle project pauses until it is restored.',
    limits: [
      { resource: 'Database size', allowance: '500 MB', expectedUse: 'Under 1 MB' },
      { resource: 'Egress', allowance: '5 GB a month', expectedUse: 'Under 50 MB' },
      { resource: 'Inactivity pause', allowance: 'After 7 days', expectedUse: 'Queried every 6 hours' },
      { resource: 'Active projects', allowance: '2', expectedUse: '1' },
    ],
    region: 'Sydney (ap-southeast-2)',
    docsUrl: 'https://supabase.com/pricing',
  },
  {
    id: 'aws',
    name: 'AWS',
    role: 'Contact form pipeline',
    services: ['Lambda with a function URL', 'DynamoDB', 'SNS', 'Parameter Store', 'CloudWatch', 'AWS Budgets', 'CDK'],
    strengths: [
      'The widest range of services, and the platform many employers already run.',
      'Fine-grained IAM. The function can write one table and publish to one topic, and nothing else.',
      'Full Python, with up to 15 minutes per run and up to 10 GB of memory.',
      'CDK defines the whole stack as reviewable, repeatable code.',
    ],
    weaknesses: [
      'No hard spending cap. Usage past the free allowance is billed, so budgets and alarms are essential.',
      'Cold starts. The first request after an idle period waits while a new environment starts.',
      'Many defaults cost money, including API Gateway, on-demand DynamoDB, NAT gateways and Secrets Manager.',
      'New accounts start on a six-month free plan. After it, the account moves to the paid plan, where the always-free allowances still apply.',
    ],
    atTheLimit:
      'Service continues and the extra usage is billed. This stack has a US$1 monthly budget alert and a Turnstile check before any work is done.',
    limits: [
      { resource: 'Lambda requests', allowance: '1,000,000 a month', expectedUse: 'Under 2,000' },
      { resource: 'Lambda compute', allowance: '400,000 GB-seconds a month', expectedUse: 'Under 100' },
      { resource: 'DynamoDB', allowance: '25 GB and 25 read and write units', expectedUse: '1 unit each, a few KB' },
      { resource: 'SNS email', allowance: '1,000 a month', expectedUse: 'One per message' },
      { resource: 'CloudWatch Logs', allowance: '5 GB a month', expectedUse: 'A few MB, kept 1 week' },
    ],
    region: 'Sydney (ap-southeast-2)',
    docsUrl: 'https://aws.amazon.com/free/',
  },
];

export const providerById = (id: ProviderId): ProviderProfile => {
  const provider = providers.find((p) => p.id === id);
  if (!provider) throw new Error(`Unknown provider: ${id}`);
  return provider;
};
