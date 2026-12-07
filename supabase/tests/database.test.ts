/**
 * Runs the real migration and seed in PGlite, an in-process Postgres, with small stand-ins for
 * what Supabase adds: the API roles, Vault and pg_net.
 */
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { localContent } from '@portfolio/content';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildSeed } from '../../scripts/generate-seed';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const migration = read('../migrations/20261207000000_portfolio_content.sql');
const seed = read('../seed.sql');
const projectCount = localContent.projects.length;
const skillCount = localContent.skills.length;

let db: PGlite;
const rows = async <T>(sql: string) => (await db.query<T>(sql)).rows;
const asAnon = async <T>(work: () => Promise<T>): Promise<T> => {
  await db.exec('set role anon');
  try {
    return await work();
  } finally {
    await db.exec('reset role');
  }
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    grant usage on schema public to anon, authenticated;
    create schema extensions;
    create schema vault;
    create schema net;
    create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
    create table net.calls (url text, body jsonb, headers jsonb);
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint
      language sql as $$ insert into net.calls values (url, body, headers); select 1::bigint $$;
  `);
  await db.exec(migration.replace('create extension if not exists pg_net with schema extensions;', ''));
  await db.exec(seed);
});

describe('seed', () => {
  it('matches the bundled content', () => {
    // Fails when packages/content changes without `npm run seed`.
    expect(seed).toBe(buildSeed());
  });

  it('loads every skill, project and piece of evidence, and can run again', async () => {
    await db.exec(seed);
    const [counts] = await rows<{ skills: number; projects: number }>(
      'select (select count(*) from public.skills)::int skills, (select count(*) from public.projects)::int projects',
    );
    expect(counts).toEqual({ skills: skillCount, projects: projectCount });
  });

  it('sends no rebuild request until Vault holds the site URL and secret', async () => {
    expect(await rows('select * from net.calls')).toEqual([]);
  });
});

describe('access through the Data API', () => {
  it('lets the publishable key read content and call ping()', async () => {
    const result = await asAnon(async () => ({
      projects: await rows<{ slug: string }>('select slug from public.projects'),
      ping: await rows<{ r: { ok: boolean } }>('select public.ping() as r'),
    }));
    expect(result.projects).toHaveLength(projectCount);
    expect(result.ping[0]?.r.ok).toBe(true);
  });

  it('refuses every write', async () => {
    for (const statement of [
      `update public.projects set title = 'x'`,
      `delete from public.skills`,
      `insert into public.skills (id, name, category) values ('x', 'X', 'Languages')`,
    ]) {
      await expect(asAnon(() => db.exec(statement))).rejects.toThrow();
    }
  });

  it('hides the rebuild function', async () => {
    await expect(asAnon(() => db.exec('select private.request_rebuild()'))).rejects.toThrow(/permission denied/);
  });

  it('hides unpublished projects together with their skills', async () => {
    await db.exec(`update public.projects set published = false where slug = 'carrybot'`);
    const [visible] = await asAnon(() =>
      rows<{ projects: number; evidence: number }>(
        `select (select count(*) from public.projects)::int projects,
                (select count(*) from public.project_skills where project_slug = 'carrybot')::int evidence`,
      ),
    );
    await db.exec(`update public.projects set published = true where slug = 'carrybot'`);
    expect(visible).toEqual({ projects: projectCount - 1, evidence: 0 });
  });
});

describe('rebuild trigger', () => {
  it('sends one request per statement with the database token', async () => {
    await db.exec(`delete from net.calls`);
    await db.exec(`insert into vault.decrypted_secrets values ('site_url', 'https://site.example/'), ('revalidate_secret', 's3cret')`);
    await db.exec(`update public.projects set featured = featured`);
    const calls = await rows<{ url: string; body: { tag: string }; headers: Record<string, string> }>('select * from net.calls');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      url: 'https://site.example/api/revalidate',
      body: { tag: 'content' },
      headers: { Authorization: 'Bearer s3cret' },
    });
  });

  it('never blocks an edit when the request fails', async () => {
    await db.exec(`create or replace function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int)
      returns bigint language plpgsql as $$ begin raise exception 'network down'; end $$`);
    await expect(db.exec(`update public.skills set name = 'Python' where id = 'python'`)).resolves.toBeDefined();
  });
});

describe('constraints', () => {
  it('rejects malformed rows', async () => {
    const insert = (values: string) =>
      db.exec(`insert into public.projects (slug, title, tagline, category, status, year, host, host_rationale, repo_owner, repo_name, demo_url)
               values (${values})`);
    await expect(insert(`'Bad Slug', 't', 't', 'c', 'live', 2026, 'vercel', 'r', null, null, null`)).rejects.toThrow();
    await expect(insert(`'half-repo', 't', 't', 'c', 'live', 2026, 'vercel', 'r', 'owner', null, null`)).rejects.toThrow();
    await expect(insert(`'plain-http', 't', 't', 'c', 'live', 2026, 'vercel', 'r', null, null, 'http://insecure.example'`)).rejects.toThrow();
    await expect(insert(`'bad-host', 't', 't', 'c', 'live', 2026, 'heroku', 'r', null, null, null`)).rejects.toThrow();
  });
});
