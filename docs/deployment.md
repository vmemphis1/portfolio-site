# Deployment guide

This guide sets up all four platforms on free plans. It takes about an hour the first time. Each step
can be done on its own, because the site keeps working with whatever is connected so far.

The order matters a little: Vercel comes first because the other platforms need the site's address.

## Before you start

You need accounts on Vercel, Supabase, Cloudflare, AWS and GitHub, plus Node.js 22 and the AWS CLI.

Supabase and the Cloudflare Worker each ask Vercel to rebuild pages, and each uses a random token of its
own to do it. Each token is created where it is used and never copied anywhere. Vercel keeps only the
SHA-256 digest of each one, which can check a token but cannot be used as one. Note the two digests as you
go, for step 5.

## 1. Vercel

1. Import the GitHub repository in Vercel.
2. Set **Root Directory** to `apps/web`. Vercel detects Next.js and installs the npm workspaces from the
   repository root.
3. Deploy. The site works straight away with the bundled content.
4. Note the production address, for example `https://your-site.vercel.app`. The rest of this guide calls
   it the site URL.

`apps/web/vercel.json` pins functions to Sydney (`syd1`), next to the Supabase and AWS regions.

## 2. Supabase

1. Create a project in the **Sydney** region on the free plan.
2. In the SQL editor, run `supabase/migrations/20261207000000_portfolio_content.sql`, then run
   `supabase/seed.sql`.
3. Store the site URL and a new random token in Vault, so the database can ask Vercel to rebuild pages
   when content changes. The last query prints the token's digest for Vercel. The token itself stays in
   Vault.

   ```sql
   select vault.create_secret('https://your-site.vercel.app', 'site_url');
   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'revalidate_secret');
   select encode(sha256(convert_to(decrypted_secret, 'UTF8')), 'hex') as digest
   from vault.decrypted_secrets where name = 'revalidate_secret';
   ```

4. From **Project Settings**, copy the project URL and the publishable key. The publishable key is safe
   in the browser because row level security makes it read-only.

Prefer the CLI? `npx supabase link --project-ref <ref>` followed by `npx supabase db push` applies the
migration, and `psql` with the connection string runs the seed.

## 3. Cloudflare

### Turnstile

In the Cloudflare dashboard, add a Turnstile widget in **Managed** mode. Add the site's hostname and
`localhost` as allowed hostnames. Keep the site key for Vercel. The secret key goes to both AWS and the Worker:
the Worker uses it to check the one Turnstile check per visit and sign visit passes, and the contact Lambda
uses it to check those passes.

### Worker, KV and R2

```bash
cd workers/edge
npx wrangler login
```

Edit the `vars` block in `wrangler.jsonc`:

| Variable | Value |
| --- | --- |
| `ALLOWED_ORIGINS` | The site URL and `http://localhost:3000`, comma-separated. `https://your-site-*.vercel.app` also allows preview deployments. |
| `SITE_URL` | The site URL |
| `SUPABASE_URL` | The Supabase project URL |
| `SUPABASE_KEY` | The Supabase publishable key |

Then deploy, give the Worker a token of its own and print that token's digest for Vercel:

```bash
npx wrangler deploy
TOKEN=$(openssl rand -hex 32)
printf %s "$TOKEN" | npx wrangler secret put REVALIDATE_SECRET
printf %s "$TOKEN" | shasum -a 256          # the digest for Vercel
unset TOKEN
npx wrangler secret put TURNSTILE_SECRET    # the Turnstile secret key, used to issue and check visit passes
npx wrangler secret put GITHUB_TOKEN        # optional, a fine-grained read-only token for public repositories
```

Without `TURNSTILE_SECRET` the chat still works, but scripts can call `/chat` directly and only the rate limits
stand in their way. `/pass` also answers 503, so the contact form stays offline.

Wrangler creates the KV namespace, R2 bucket, Workers AI binding and the `ChatGate` Durable Object on deploy.
The Durable Object keeps the AI chat limits, so they hold in every Cloudflare location.

Cloudflare may ask for a payment method before it turns R2 on, even though use inside the free allowance
costs nothing. If you would rather skip R2, leave `NEXT_PUBLIC_MEDIA_URL` empty on Vercel and the screenshots
are served by Vercel instead.

There is nothing to upload. The first time a screenshot is requested, the Worker copies it from the site's
`/media` folder into R2 and serves it from there. Only image and video files up to 10 MB are copied.
`npm run upload-media` still copies them all ahead of time if you prefer.

The GitHub token matters more than it looks. Without one, GitHub allows 60 requests an hour per IP
address, and Workers share their outgoing addresses with many other customers.

Check it works by opening `https://portfolio-edge.<your-subdomain>.workers.dev/ping`, `/github` and `/chat/status`.
Once `TURNSTILE_SECRET` is set, `/chat/status` shows `"requiresPass": true`.

## 4. AWS

Use a profile or SSO session with permission to deploy CloudFormation stacks, then:

```bash
cd infra/aws

# Once per account and region. This creates a small S3 bucket for deployment files.
npx cdk bootstrap aws://<account-id>/ap-southeast-2

# The Turnstile secret key, stored encrypted and free in Parameter Store.
aws ssm put-parameter --region ap-southeast-2 --name /portfolio/turnstile-secret \
  --type SecureString --value '<turnstile secret key>'

npx cdk deploy \
  -c notifyEmail=you@example.com \
  -c allowedOrigins=https://your-site.vercel.app,http://localhost:3000
```

AWS sends a confirmation email for the SNS subscription. Click the link, or messages are not delivered.
The deploy prints `ContactUrl`, the Lambda function URL for Vercel.

Optional context values:

| Context | Default | Meaning |
| --- | --- | --- |
| `budgetLimitUsd` | `1` | Monthly budget. Emails go out at 80% of actual and 100% of forecast spend. |
| `reservedConcurrency` | none | Caps simultaneous runs. New accounts often have a quota of 10, which leaves nothing to reserve, so this is off by default. |
| `turnstileSecretParameter` | `/portfolio/turnstile-secret` | Parameter Store name of the Turnstile secret |

## 5. Connect Vercel to everything

Add these environment variables in the Vercel project, then redeploy. Values that start with
`NEXT_PUBLIC_` are built into the pages, so a redeploy is needed whenever they change.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | The site URL |
| `NEXT_PUBLIC_SUPABASE_URL` | The Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_KEY` | The Supabase publishable key |
| `NEXT_PUBLIC_EDGE_URL` | The Worker URL, for example `https://portfolio-edge.<subdomain>.workers.dev` |
| `NEXT_PUBLIC_MEDIA_URL` | The Worker URL followed by `/media` |
| `NEXT_PUBLIC_CONTACT_URL` | `ContactUrl` from the AWS deploy, without the trailing slash |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | The Turnstile site key |
| `REVALIDATE_TOKEN_HASHES` | The two digests from Supabase and the Worker, separated by a comma |

## 6. Check it

- Project pages show screenshots served by the Worker and recent GitHub activity.
- Editing a project title in the Supabase table editor changes the site within a few seconds.
- A test message from the **Contact** page arrives by email.

## Moving to a custom domain

The site address is stored in five places. Update all of them when the domain changes, or the chat and
contact form stop working on the new address.

| Where | Setting | Value |
| --- | --- | --- |
| Vercel | `NEXT_PUBLIC_SITE_URL`, then redeploy | The address search engines should index |
| Cloudflare Turnstile | Widget hostnames | Each hostname visitors can use |
| Worker `wrangler.jsonc` | `ALLOWED_ORIGINS` and `SITE_URL`, then deploy | Each address visitors can use, and the one that serves the site directly |
| AWS | `allowedOrigins` in `infra/aws/cdk.json`, then deploy | Each address visitors can use |
| Supabase Vault | `site_url` | The address that serves the site directly |

`SITE_URL` and `site_url` carry a refresh token, which is dropped when a request is redirected to another
host. Use the domain that Vercel serves the site on, not one that redirects to it. To change the Vault
value:

```sql
select vault.update_secret((select id from vault.secrets where name = 'site_url'), 'https://example.com');
```

## Free tier guardrails

Allowances were checked in December 2026. Expected use assumes about 2,000 visits a month.

| Platform | Allowance | Expected use | At the limit |
| --- | --- | --- | --- |
| Vercel Hobby | 100 GB transfer, 1,000,000 edge requests, 1,000,000 function invocations, 4 hours of active CPU a month | Under 2 GB, about 60,000 requests, under 5,000 invocations | Paused, never billed |
| Cloudflare Workers | 100,000 requests a day, 10 ms CPU per request | About 400 a day, under 5 ms | Requests fail until midnight UTC |
| Cloudflare Workers AI | 10,000 neurons a day | Under 2,000 a day (~500 chat replies) | Requests fail until midnight UTC; browser uses local fallback |
| Cloudflare KV | 100,000 reads and 1,000 writes a day | Four writes a day | Requests fail until midnight UTC |
| Cloudflare Durable Objects | 100,000 requests and 13,000 GB-seconds a day, plus 5,000,000 SQLite rows read and 100,000 written | Two requests and about ten rows written per chat, so under 3,000 rows a day at the 250-chat cap | Requests fail until midnight UTC; browser uses local fallback |
| Cloudflare R2 | 10 GB storage, 1,000,000 writes and 10,000,000 reads a month, free downloads | Under 5 MB, about 10,000 reads | Never billed on the free allowance |
| Supabase Free | 500 MB database, 5 GB egress, pause after 7 days idle | Under 1 MB, under 50 MB | Restricted, never billed |
| AWS Lambda | 1,000,000 requests and 400,000 GB-seconds a month | Under 2,000 requests | Billed |
| AWS DynamoDB | 25 GB and 25 read and write units | 1 unit each, a few KB | Billed |
| AWS SNS | 1,000 emails a month | One per message | Billed |

What keeps AWS at zero:

- The visit pass is checked before anything is written or sent, so bots cannot run up usage.
- Each network can send at most five messages an hour.
- DynamoDB has one provisioned read and write unit. Heavy traffic is throttled, not billed.
- Messages expire after 90 days and logs after one week.
- A US$1 budget emails a warning, and alarms report errors and throttling.
- Nothing in the stack charges by the hour. There is no API Gateway, NAT gateway, Secrets Manager or
  customer-managed KMS key, and a test fails if one is added.

New AWS accounts start on a six-month free plan with credits. After it ends, the account moves to the paid
plan, where the always-free allowances above still apply.

## Troubleshooting

- **Edits in Supabase never reach the site.** Supabase is paused, unreachable or not configured. Restore
  the project from the Supabase dashboard. Visitors keep seeing the bundled content meanwhile.
- **GitHub activity never updates.** Run `npx wrangler tail` in `workers/edge` and wait for the next cron
  run at 17 minutes past every sixth hour UTC. A missing or expired `GITHUB_TOKEN` is the usual cause.
- **The contact form says it only accepts messages from the portfolio site.** Add the exact origin to
  `allowedOrigins` in `infra/aws/cdk.json` and deploy the CDK stack again.
- **The contact form says this browser could not be checked.** Add the site's hostname to the Turnstile
  widget, and make sure `NEXT_PUBLIC_EDGE_URL` points at the Worker.
- **Visit passes are refused.** The Worker's `TURNSTILE_SECRET`, the AWS parameter and the site key Vercel uses
  must all belong to the same widget. Set the Worker's again with `npx wrangler secret put TURNSTILE_SECRET`.
- **The CDK deploy fails on reserved concurrency.** Leave `reservedConcurrency` unset, or ask AWS to raise
  the account's concurrency quota.
