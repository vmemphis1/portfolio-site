# Portfolio site

A personal portfolio for employers. It summarises each GitHub project with its learning objectives, the
skills it developed and the main takeaways. The site itself is a working example of cloud architecture:
it runs on four platforms, gives each one the job it does best, and stays inside every free plan.

| Platform | What it does here | Why this platform |
| --- | --- | --- |
| Vercel | Renders and serves every page | Built for Next.js, with static generation, on-demand rebuilds and preview URLs for every push |
| Supabase | Stores projects and skills in Postgres | A real relational database with an instant API, row level security and a table editor that works as a CMS |
| Cloudflare | Edge API, GitHub data cache, screenshots and bot protection | Runs in every Cloudflare location with no cold start, R2 has no download fees, and free limits never bill |
| AWS | Contact form pipeline | Fine-grained permissions, full Python and infrastructure as code, with a budget alert because AWS has no spending cap |

The Stack page on the live site explains the trade-offs in detail, runs a live response test against all
four platforms and shows the free-tier budget for each one.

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
    kv[(KV)]
    r2[(R2)]
  end
  subgraph AWS
    lambda[Lambda function URL]
    ddb[(DynamoDB)]
    sns[SNS email]
  end
  browser -- pages --> pages
  browser -- screenshots --> worker
  browser -- contact form --> lambda
  pages -- content --> db
  pages -- GitHub data --> worker
  db -- rebuild on change --> pages
  worker --- kv
  worker --- r2
  worker -- every 6 hours --> github[(GitHub API)]
  worker -- keep-alive query --> db
  lambda -- verify token --> turnstile[(Turnstile)]
  lambda --> ddb
  lambda --> sns
```

- **Pages** are generated ahead of time and refreshed at most once an hour, or straight away when content
  changes in Supabase. No visitor ever waits on a database.
- **Content** lives in Supabase. A database trigger calls `/api/revalidate` on Vercel whenever a row changes.
- **GitHub activity** is collected by a Cloudflare Cron Trigger every six hours and stored in KV. The same job
  queries Supabase, which stops the free project from pausing after a week of inactivity.
- **Screenshots** are served from R2 through the Worker.
- **Contact messages** go straight from the browser to a Lambda function in Sydney. It checks the Turnstile
  token, applies a per-network rate limit, stores the message in DynamoDB for 90 days and emails it through SNS.

Every external service is optional. Without configuration the site uses the content bundled in
`packages/content`, the screenshots in `apps/web/public/media` and a GitHub snapshot, and the contact form
shows that it is offline. A platform outage degrades one feature instead of taking the site down.

## Repository layout

| Folder | Contents |
| --- | --- |
| `apps/web` | Next.js 16 site for Vercel, with Tailwind CSS 4 |
| `packages/content` | Typed project, skill, profile and platform content shared by every part |
| `workers/edge` | Cloudflare Worker with KV, R2 and a Cron Trigger |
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

## Editing content

All project write-ups live in `packages/content/src`. There are two ways to change them.

1. **In the code.** Edit the files, run `npm run seed` to regenerate `supabase/seed.sql`, then run that file
   in the Supabase SQL editor. The bundled copy and the database stay identical, and a test fails if the
   seed is out of date.
2. **In Supabase.** Edit rows in the table editor. The site rebuilds the affected pages within seconds.
   Copy the change back into `packages/content` when convenient, so the fallback copy stays current.

Screenshots go in `apps/web/public/media/<project-slug>/` as WebP files, then
`npm run upload-media -w @portfolio/edge` copies them to R2.

## Cost

A$0 a month at the expected traffic of about 2,000 visits a month. Vercel, Cloudflare and Supabase stop
serving rather than billing when a free limit is reached. AWS bills past its free allowance, so the stack
includes a US$1 monthly budget alert, CloudWatch alarms, provisioned DynamoDB capacity that throttles
instead of scaling, and a Turnstile check before any work is done. The
[deployment guide](docs/deployment.md#free-tier-guardrails) lists every allowance and limit.
