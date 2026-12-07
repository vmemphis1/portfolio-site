import snapshot from '@/data/github-snapshot.json';
import { config, REVALIDATE_SECONDS } from './config';

export interface RepoActivity {
  repo: string;
  url: string;
  stars: number | null;
  forks: number | null;
  openIssues: number | null;
  license: string | null;
  pushedAt: string | null;
  commits: number | null;
  latestCommit: { sha: string; message: string; date: string } | null;
}

export interface GithubActivity {
  source: 'edge' | 'snapshot';
  refreshedAt: string;
  repos: Record<string, RepoActivity>;
}

export const GITHUB_TAG = 'github';

const normalise = (repos: Record<string, RepoActivity>): Record<string, RepoActivity> =>
  Object.fromEntries(Object.values(repos).map((r) => [r.repo.toLowerCase(), r]));

const fromSnapshot = (): GithubActivity => ({
  source: 'snapshot',
  refreshedAt: snapshot.generatedAt,
  repos: normalise(snapshot.repos as Record<string, RepoActivity>),
});

/**
 * GitHub activity for every project, read from the Cloudflare Worker, which refreshes it into KV every six hours.
 * Falls back to the snapshot bundled with the site.
 */
export async function getGithubActivity(): Promise<GithubActivity> {
  if (!config.edgeUrl) return fromSnapshot();
  try {
    const response = await fetch(`${config.edgeUrl}/github`, {
      cache: 'force-cache',
      next: { revalidate: REVALIDATE_SECONDS, tags: [GITHUB_TAG] },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`Edge API answered ${response.status}`);
    const body = (await response.json()) as { refreshedAt: string; repos: Record<string, RepoActivity> };
    // Keep snapshot entries for repositories the Worker could not read, such as private ones.
    return { source: 'edge', refreshedAt: body.refreshedAt, repos: { ...fromSnapshot().repos, ...normalise(body.repos) } };
  } catch (error) {
    console.error('Using the GitHub snapshot:', error instanceof Error ? error.message : error);
    return fromSnapshot();
  }
}

export const activityFor = (activity: GithubActivity, fullName: string | null): RepoActivity | null =>
  fullName ? activity.repos[fullName.toLowerCase()] ?? null : null;
