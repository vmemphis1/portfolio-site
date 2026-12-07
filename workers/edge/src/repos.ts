import { localContent, repoFullName } from '@portfolio/content';
import type { Env } from './env';

export const bundledRepos = (): string[] => [
  ...new Set(localContent.projects.map(repoFullName).filter((name): name is string => name !== null)),
];

/**
 * The repositories to track. Reading them from Supabase doubles as the keep-alive query that stops
 * the free project pausing. The list bundled with the Worker is used when Supabase is not set up or fails.
 */
export async function repoList(env: Env): Promise<{ repos: string[]; source: 'supabase' | 'bundled' }> {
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
      console.warn('Supabase query failed, using the bundled repository list:', error instanceof Error ? error.message : error);
    }
  }
  return { repos: bundledRepos(), source: 'bundled' };
}
