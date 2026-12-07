import type { Env } from './env';
import { GITHUB_KEY, type GithubCache } from './github';

/**
 * The repositories to track. Reading them from Supabase doubles as the keep-alive query that stops
 * the free project pausing. When Supabase is not set up or fails, the Worker keeps tracking the
 * repositories in its last GitHub snapshot, so a database outage never empties the site's data.
 */
export async function repoList(env: Env): Promise<{ repos: string[]; source: 'supabase' | 'snapshot' }> {
  if (env.SUPABASE_URL && env.SUPABASE_KEY) {
    try {
      const url = `${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/projects?select=repo_owner,repo_name&published=is.true`;
      const response = await fetch(url, {
        headers: { apikey: env.SUPABASE_KEY, Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error(`Supabase answered ${response.status}`);
      const rows = (await response.json()) as { repo_owner: string | null; repo_name: string | null }[];
      const repos = rows.flatMap((row) => (row.repo_owner && row.repo_name ? [`${row.repo_owner}/${row.repo_name}`] : []));
      return { repos: [...new Set(repos)], source: 'supabase' };
    } catch (error) {
      console.warn('Supabase query failed, using the repositories in the last snapshot:', error instanceof Error ? error.message : error);
    }
  }
  const snapshot = await env.CACHE.get<GithubCache>(GITHUB_KEY, 'json');
  return { repos: Object.values(snapshot?.repos ?? {}).map((entry) => entry.repo), source: 'snapshot' };
}
