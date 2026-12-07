-- Portfolio content: skills, projects and the evidence linking them.
-- The site reads these tables through the Data API with the publishable key. Row level security and
-- the grants below make that key read-only, so content is edited only in the dashboard or with SQL.

create table public.skills (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 1 and 80),
  category text not null check (
    category in (
      'Languages',
      'Data and machine learning',
      'Web and APIs',
      'Cloud and delivery',
      'Engineering practice',
      'Domain knowledge'
    )
  ),
  position integer not null default 0,
  updated_at timestamptz not null default now()
);

create table public.projects (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null,
  tagline text not null,
  summary text[] not null default '{}',
  category text not null,
  status text not null check (status in ('live', 'active', 'complete')),
  year integer not null check (year between 2000 and 2100),
  repo_owner text,
  repo_name text,
  demo_url text check (demo_url is null or demo_url ~ '^https://'),
  host text not null check (host in ('vercel', 'cloudflare', 'supabase', 'aws', 'local')),
  host_rationale text not null,
  suggested_host text check (suggested_host in ('vercel', 'cloudflare', 'supabase', 'aws')),
  suggested_rationale text,
  highlights jsonb not null default '[]' check (jsonb_typeof(highlights) = 'array'),
  tech text[] not null default '{}',
  learning_objectives text[] not null default '{}',
  takeaways text[] not null default '{}',
  media jsonb not null default '[]' check (jsonb_typeof(media) = 'array'),
  featured boolean not null default false,
  published boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint repo_is_complete check ((repo_owner is null) = (repo_name is null)),
  constraint suggestion_is_complete check ((suggested_host is null) = (suggested_rationale is null))
);

create table public.project_skills (
  project_slug text not null references public.projects (slug) on update cascade on delete cascade,
  skill_id text not null references public.skills (id) on update cascade on delete cascade,
  evidence text not null,
  position integer not null default 0,
  primary key (project_slug, skill_id)
);

create index project_skills_skill_id_idx on public.project_skills (skill_id);
create index projects_published_sort_idx on public.projects (sort_order) where published;

comment on table public.projects is 'One row per portfolio project. Set published to false to hide a project.';
comment on table public.project_skills is 'Which skills each project developed, with one sentence of evidence.';

-- Keep updated_at current on every edit.
create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger skills_touch_updated_at before update on public.skills
  for each row execute function public.touch_updated_at();
create trigger projects_touch_updated_at before update on public.projects
  for each row execute function public.touch_updated_at();

-- Read-only access for the site. No insert, update or delete policy exists, so writes are refused
-- even before the revoke below takes effect.
alter table public.skills enable row level security;
alter table public.projects enable row level security;
alter table public.project_skills enable row level security;

create policy "Skills are public" on public.skills
  for select to anon, authenticated using (true);
create policy "Published projects are public" on public.projects
  for select to anon, authenticated using (published);
create policy "Skills of published projects are public" on public.project_skills
  for select to anon, authenticated using (
    exists (select 1 from public.projects p where p.slug = project_slug and p.published)
  );

revoke insert, update, delete, truncate, references, trigger
  on public.skills, public.projects, public.project_skills from anon, authenticated;
grant select on public.skills, public.projects, public.project_skills to anon, authenticated;

-- A tiny function for the latency test on the Stack page: GET /rest/v1/rpc/ping
create function public.ping()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('ok', true, 'at', now());
$$;

revoke execute on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;

-- Ask Vercel to rebuild the pages when content changes. The site URL and the database's own token
-- live in Vault, so they never appear in SQL or in the dashboard's table editor. Vercel keeps only the
-- token's SHA-256 digest, in REVALIDATE_TOKEN_HASHES (see docs/deployment.md):
--   select vault.create_secret('https://your-site.vercel.app', 'site_url');
--   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'revalidate_secret');
-- Without those secrets the trigger does nothing, and pages still refresh within the hour.
create extension if not exists pg_net with schema extensions;

create schema if not exists private;
revoke all on schema private from public;

create function private.request_rebuild()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  site_url text;
  shared_secret text;
begin
  select decrypted_secret into site_url from vault.decrypted_secrets where name = 'site_url';
  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'revalidate_secret';
  if site_url is null or shared_secret is null then
    return null;
  end if;

  -- pg_net queues the request and sends it after the transaction commits, so edits never wait on Vercel.
  perform net.http_post(
    url := rtrim(site_url, '/') || '/api/revalidate',
    body := jsonb_build_object('tag', 'content'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || shared_secret),
    timeout_milliseconds := 5000
  );
  return null;
exception
  when others then
    -- A failed rebuild request must never block an edit.
    raise warning 'Could not ask the site to rebuild: %', sqlerrm;
    return null;
end;
$$;

revoke execute on function private.request_rebuild() from public;

-- Statement-level triggers send one request per edit, however many rows it touches.
create trigger skills_request_rebuild after insert or update or delete on public.skills
  for each statement execute function private.request_rebuild();
create trigger projects_request_rebuild after insert or update or delete on public.projects
  for each statement execute function private.request_rebuild();
create trigger project_skills_request_rebuild after insert or update or delete on public.project_skills
  for each statement execute function private.request_rebuild();
