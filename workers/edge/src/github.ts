import type { Env } from './env';

export const GITHUB_KEY = 'github:v1';

/** The same shape the site reads, see apps/web/src/lib/github.ts. */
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

export interface GithubCache {
  refreshedAt: string;
  repos: Record<string, RepoActivity>;
}

interface RepoResponse {
  full_name: string;
  html_url: string;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  license: { spdx_id: string | null } | null;
  pushed_at: string | null;
}

interface CommitResponse {
  sha: string;
  commit: { message: string; author: { date: string } | null; committer: { date: string } | null };
}

/**
 * GitHub pages the commit list. With one commit per page, the number of the last page is the
 * number of commits on the default branch.
 */
export function commitCount(link: string | null, itemsOnPage: number): number {
  const last = link?.split(',').find((part) => /rel="last"/.test(part));
  const page = last?.match(/[?&]page=(\d+)/)?.[1];
  return page ? Number(page) : itemsOnPage;
}

const firstLine = (message: string): string => {
  const line = message.split('\n')[0]?.trim() ?? '';
  return line.length > 120 ? `${line.slice(0, 119)}…` : line;
};

export async function fetchRepo(fullName: string, token?: string): Promise<RepoActivity> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'portfolio-edge-worker',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const base = `https://api.github.com/repos/${fullName}`;
  const [repoResponse, commitsResponse] = await Promise.all([
    fetch(base, { headers }),
    fetch(`${base}/commits?per_page=1`, { headers }),
  ]);
  if (!repoResponse.ok) throw new Error(`GitHub answered ${repoResponse.status} for ${fullName}`);
  const repo = (await repoResponse.json()) as RepoResponse;

  let commits: number | null = null;
  let latestCommit: RepoActivity['latestCommit'] = null;
  if (commitsResponse.ok) {
    const list = (await commitsResponse.json()) as CommitResponse[];
    commits = commitCount(commitsResponse.headers.get('Link'), list.length);
    const head = list[0];
    if (head) {
      latestCommit = {
        sha: head.sha.slice(0, 7),
        message: firstLine(head.commit.message),
        date: head.commit.committer?.date ?? head.commit.author?.date ?? repo.pushed_at ?? '',
      };
    }
  } else if (commitsResponse.status === 409) {
    // GitHub answers 409 for a repository with no commits yet.
    commits = 0;
  }

  const spdx = repo.license?.spdx_id;
  return {
    repo: repo.full_name,
    url: repo.html_url,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    openIssues: repo.open_issues_count,
    license: spdx && spdx !== 'NOASSERTION' ? spdx : null,
    pushedAt: repo.pushed_at,
    commits,
    latestCommit,
  };
}

export interface RefreshResult {
  updated: string[];
  failed: string[];
  /** What was written to KV, or null when nothing changed. */
  value: GithubCache | null;
}

/**
 * Fetches every repository and writes the result to KV in one write. A repository that fails keeps
 * its previous entry, so a GitHub outage or a private repository never blanks the site's data.
 */
export async function refreshGithub(env: Env, repos: string[]): Promise<RefreshResult> {
  const previous = await env.CACHE.get<GithubCache>(GITHUB_KEY, 'json');
  const results = await Promise.allSettled(repos.map((name) => fetchRepo(name, env.GITHUB_TOKEN)));

  const next: Record<string, RepoActivity> = {};
  const updated: string[] = [];
  const failed: string[] = [];
  results.forEach((result, i) => {
    const name = repos[i]!;
    const key = name.toLowerCase();
    if (result.status === 'fulfilled') {
      next[key] = result.value;
      updated.push(name);
    } else {
      failed.push(name);
      console.warn(`GitHub refresh failed for ${name}:`, result.reason instanceof Error ? result.reason.message : result.reason);
      const old = previous?.repos[key];
      if (old) next[key] = old;
    }
  });

  // Nothing new to say, so save a KV write and keep the old timestamp honest.
  if (updated.length === 0) return { updated, failed, value: null };

  const value: GithubCache = { refreshedAt: new Date().toISOString(), repos: next };
  await env.CACHE.put(GITHUB_KEY, JSON.stringify(value));
  return { updated, failed, value };
}
