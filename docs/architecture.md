# Architecture notes

The site has three goals. It should show each platform's real strengths and weaknesses, cost nothing to
run, and stay up when any one platform is down. These notes record the main decisions and what each one
trades away.

## Pages: static first

Every page is generated ahead of time and cached on Vercel's CDN. Data fetches carry cache tags
(`content` and `github`), and pages regenerate at most once an hour. When content changes, Supabase calls
`/api/revalidate`, which expires the `content` tag at once, so the next visitor gets a fresh page.

- **Gained:** no visitor waits on Supabase, Cloudflare or GitHub, and function usage stays tiny.
- **Given up:** a change made outside Supabase, such as a new GitHub commit, can take up to six hours to
  appear, because that is how often the Worker refreshes GitHub data.

## Content: Supabase with a bundled fallback

Supabase is the source of truth once connected, and its table editor works as a free CMS. The same content
is bundled with the site in `packages/content`. Rows from Supabase are validated before use, and anything
invalid or unreachable falls back to the bundled copy.

- **Gained:** a paused free project, an outage or a bad edit never breaks the site.
- **Given up:** two copies of the content. A test fails when `supabase/seed.sql` drifts from the bundled copy,
  and the README describes how to keep them in step.

The database is read-only to the public key. Row level security allows `select` only, and the migration also
revokes write privileges from the API roles. The rebuild trigger lives in a `private` schema that the Data
API does not expose, runs with an empty `search_path`, and reads the site URL and secret from Vault.
`pg_net` sends the request after the transaction commits, and any failure is caught, so an edit is never
blocked by Vercel.

## Edge: one Worker, four jobs

The Worker answers the latency test, serves screenshots from R2, serves GitHub activity from KV and powers the
floating AI chat assistant through Cloudflare Workers AI (`POST /chat`). A Cron Trigger refreshes GitHub data every
six hours. Before it does, it reads the list of repositories from Supabase. That query is also what stops the free
Supabase project from pausing after a week.

- GitHub data is one KV key, written four times a day, far under the 1,000 daily writes. A repository that
  fails keeps its previous entry, and nothing is written if every repository fails.
- Screenshots are served with week-long browser caching and ETags. R2 has no download fees.
- AI chat uses `@cf/google/gemma-4-26b-a4b-it` (with thinking disabled to save output tokens), grounded in
  live portfolio rows from Supabase (cached in Worker memory for five minutes, zero KV writes) plus the
  compact project index and cached GitHub activity. Origin validation, a valid visit pass, a limit of 12 chats
  per network address in any ten minutes and a daily cap (250 by default) keep usage inside Cloudflare's
  hard-capped 10,000 free neurons a day.
- Both limits live in one SQLite-backed Durable Object, `ChatGate`. Every Cloudflare location asks the same
  instance, and it handles one request at a time, so the limits hold everywhere and two chats arriving
  together cannot both take the last place. It stores only hashes of network addresses, and clears out any
  older than ten minutes whenever a chat request arrives.
- The browser sends earlier replies back as history. `ChatGate` keeps a SHA-256 fingerprint of each reply the
  Worker streamed for 24 hours, and the Worker drops any reply it does not recognise, together with the
  question before it. A visitor therefore cannot put words in the assistant's mouth to steer the model.
- If the Worker is not configured, unreachable, at its daily cap or unable to reach `ChatGate`, the browser
  falls back to local grounded site search at zero cost.
- The free plan's 10 ms CPU limit is not a problem, because waiting on the network or model inference does
  not count as CPU time.

## Visit check: one Turnstile check per visit

Pages are never gated, so search engines and AI agents that open a link (for example from a resume) can read
everything. Only the chat and the contact form need proof of a person.

Shortly after the first page loads, the browser runs one Turnstile check in the background with the `visit`
action. It is invisible unless Cloudflare wants an interaction. The browser posts the token to the Worker's
`POST /pass`, which verifies it with Cloudflare and returns a pass that lasts 12 hours:
`v1.<expiry>.<nonce>.<HMAC-SHA256 signature>`. The browser keeps it in local storage and sends it with every
chat and contact request. A refused pass is forgotten and the check runs once more.

The signing key is `HMAC-SHA256(turnstileSecret, "portfolio-visit-pass-v1")`. The Worker and the contact
Lambda already hold the Turnstile secret, so no new secret is needed, and the Lambda checks a pass without
calling Cloudflare. A fixed test vector in both test suites proves the two implementations agree.

## Contact form: AWS, chosen for control

The browser posts straight to a Lambda function URL. The function checks the request's origin and the
visit pass, applies a per-network rate limit, writes the message to DynamoDB with a 90-day expiry and
publishes it to SNS, which emails it.

Every choice favours a fixed cost of zero over convenience:

| Choice | Instead of | Reason |
| --- | --- | --- |
| Function URL | API Gateway | Function URLs cost nothing extra. API Gateway is not part of the always-free allowance. |
| Provisioned DynamoDB, 1 unit each | On-demand | Throttles under load instead of billing. |
| Parameter Store SecureString | Secrets Manager | Standard parameters are free. Secrets Manager charges per secret each month. |
| SNS email | SES | No domain to verify. The trade-off is that replies cannot go straight to the sender. |
| Python standard library and boto3 | Extra packages | Both ship with the runtime, so the function deploys without a build step. |
| AWS owned encryption key | A KMS key | No charge per request. |

The function's role can write to one table, publish to one topic and read one parameter. Logs record the
outcome of each request but never the sender's name, email address or message. The rate limit stores a
hash of the network address, never the address itself.

## The live response test

The Stack page times requests from the visitor's browser to each platform: a Vercel Function, the Worker,
a Postgres function through the Supabase Data API, and the Lambda function URL. The first request to each
pays for DNS, the TLS handshake and any cold start, so it is reported on its own. The chart shows the
median of the next five. Vercel and AWS report whether the first request started a new instance.

The numbers are honest rather than flattering. Cloudflare usually wins because it answers from the nearest
city, while the other three answer from Sydney, and Lambda's first request is often slow because of its cold
start. Those are exactly the differences the page exists to show.

## What would change with real traffic

- A custom domain would let the Worker use Cloudflare's Cache API in front of R2 and KV.
- Supabase Pro would remove the inactivity pause and add daily backups.
- SES with a verified domain would allow a reply-to address on contact emails.
- Vercel's Hobby plan is for non-commercial use. A business site would need the Pro plan.
