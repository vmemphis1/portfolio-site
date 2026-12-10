# Portfolio site

| Platform | What it does here | Why this platform |
| --- | --- | --- |
| Vercel | Renders and serves every page | Built for Next.js, with static generation, on-demand rebuilds and preview URLs for every push |
| Supabase | Stores projects and skills in Postgres | A real relational database with an instant API, row level security and a table editor that works as a CMS |
| Cloudflare | Edge API, AI chat, GitHub data cache, screenshots and bot protection | Runs in every Cloudflare location with no cold start, Workers AI includes 10,000 free neurons a day, R2 has no download fees, and free limits never bill |
| AWS | Contact form pipeline | Fine-grained permissions, full Python and infrastructure as code, with a budget alert because AWS has no spending cap |

## How it fits together

```mermaid
flowchart LR
  browser([Visitor's browser])
  subgraph Vercel
    pages[Next.js pages<br/>functions in Sydney]
  end
  subgraph Supabase
    db[(Postgres<br/>Data API)]
  end
  subgraph Cloudflare
    worker[Worker + Cron Trigger]
    ai[Workers AI]
    kv[(KV)]
    gate[(Durable Object<br/>chat limits)]
    r2[(R2)]
  end
  subgraph AWS
    lambda[Lambda function URL]
    ddb[(DynamoDB)]
    sns[SNS email]
  end
  browser -- pages --> pages
  browser -- screenshots & AI chat --> worker
  browser -- contact form --> lambda
  pages -- content --> db
  pages -- GitHub data --> worker
  db -- rebuild on change --> pages
  worker --- ai
  worker --- kv
  worker --- gate
  worker --- r2
  worker -- every 6 hours --> github[(GitHub API)]
  worker -- keep-alive & chat grounding --> db
  lambda -- verify token --> turnstile[(Turnstile)]
  worker -- verify chat token --> turnstile
  lambda --> ddb
  lambda --> sns
```
## Repository layout

| Folder | Contents |
| --- | --- |
| `apps/web` | Next.js 16 site for Vercel, with Tailwind CSS 4 |
| `packages/content` | Typed project, skill, profile and platform content shared by every part |
| `workers/edge` | Cloudflare Worker with KV, R2, a Durable Object and a Cron Trigger |
| `infra/aws` | AWS CDK stack and the Python Lambda function |
| `supabase` | Database migration, generated seed and database tests |
| `scripts` | Seed generator |
| `docs` | [Deployment guide](docs/deployment.md) and [architecture notes](docs/architecture.md) |

## Run it locally

You need Node.js 22 or later.

```bash
npm install
npm run dev
```

Open http://localhost:3000. No accounts or keys are needed for local work. To try the connected version,
copy `apps/web/.env.example` to `apps/web/.env.local` and fill in the values you have.

## Checks

```bash
npm run check                          # type checks and tests for every workspace
npm run build                          # production build of the site
python3 -m pytest infra/aws/lambda/tests   # Lambda handler tests (needs pytest)
```

The database tests run the real migration and seed in PGlite, an in-process Postgres, so they need no
Supabase account. GitHub Actions runs all of these on every push and pull request.
