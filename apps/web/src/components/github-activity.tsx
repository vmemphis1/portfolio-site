import type { RepoActivity } from '@/lib/github';
import { formatDate, formatNumber, timeAgo } from '@/lib/format';
import { GitHubMark } from './icons';

/** Latest commit and repository numbers, refreshed by the Cloudflare Worker every six hours. */
export function GithubActivity({ activity, source }: { activity: RepoActivity; source: 'edge' | 'snapshot' }) {
  const facts = [
    activity.commits !== null ? `${formatNumber(activity.commits)} commits` : null,
    activity.stars !== null ? `${formatNumber(activity.stars)} ${activity.stars === 1 ? 'star' : 'stars'}` : null,
    activity.license ? `${activity.license} licence` : null,
  ].filter(Boolean);

  return (
    <div className="rounded-xl border border-line bg-surface p-4 text-sm">
      <div className="flex items-center gap-2 text-ink-2">
        <GitHubMark size={15} />
        <a href={activity.url} target="_blank" rel="noopener noreferrer" className="font-mono text-[13px] hover:text-ink hover:underline">
          {activity.repo}
        </a>
      </div>
      {activity.latestCommit ? (
        <p className="mt-3 leading-snug">
          <span className="text-ink">{activity.latestCommit.message}</span>
          <span className="mt-1 block text-[13px] text-ink-3">
            Latest commit <span className="font-mono">{activity.latestCommit.sha}</span>,{' '}
            <time dateTime={activity.latestCommit.date} title={formatDate(activity.latestCommit.date)}>
              {timeAgo(activity.latestCommit.date)}
            </time>
          </span>
        </p>
      ) : null}
      {facts.length > 0 ? <p className="mt-3 text-[13px] text-ink-2">{facts.join(' · ')}</p> : null}
      <p className="mt-3 border-t border-line pt-3 text-[12px] text-ink-3">
        {source === 'edge' ? 'Live from the Cloudflare edge cache' : 'Snapshot bundled with the site'}
      </p>
    </div>
  );
}
