import {
  localContent,
  profile,
  sortProjects,
  validateContent,
  type Content,
  type Highlight,
  type HostId,
  type MediaItem,
  type Project,
  type ProjectStatus,
  type ProviderId,
  type Skill,
  type SkillCategory,
} from '@portfolio/content';
import type { Env } from './env';

interface SkillRow {
  id: string;
  name: string;
  category: SkillCategory;
  position: number;
}

interface ProjectSkillRow {
  skill_id: string;
  evidence: string;
  position: number;
}

interface ProjectRow {
  slug: string;
  title: string;
  tagline: string;
  summary: string[];
  category: string;
  status: ProjectStatus;
  year: number;
  repo_owner: string | null;
  repo_name: string | null;
  demo_url: string | null;
  host: HostId;
  host_rationale: string;
  suggested_host: ProviderId | null;
  suggested_rationale: string | null;
  highlights: Highlight[];
  tech: string[];
  learning_objectives: string[];
  takeaways: string[];
  media: MediaItem[];
  featured: boolean;
  sort_order: number;
  project_skills: ProjectSkillRow[];
}

const CACHE_TTL_MS = 5 * 60 * 1000;

let cached: { content: Content; source: 'supabase' | 'bundled'; expiresAt: number } | null = null;

export function resetContentCache(): void {
  cached = null;
}

function rowToProject(row: ProjectRow): Project {
  return {
    slug: row.slug,
    title: row.title,
    tagline: row.tagline,
    summary: row.summary ?? [],
    category: row.category,
    status: row.status,
    year: row.year,
    repo: row.repo_owner && row.repo_name ? { owner: row.repo_owner, name: row.repo_name } : null,
    demoUrl: row.demo_url,
    hosting: {
      host: row.host,
      rationale: row.host_rationale,
      ...(row.suggested_host && row.suggested_rationale
        ? { suggested: { host: row.suggested_host, rationale: row.suggested_rationale } }
        : {}),
    },
    highlights: row.highlights ?? [],
    tech: row.tech ?? [],
    learningObjectives: row.learning_objectives ?? [],
    takeaways: row.takeaways ?? [],
    skills: [...(row.project_skills ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((s) => ({ skillId: s.skill_id, evidence: s.evidence })),
    media: row.media ?? [],
    featured: row.featured,
    sortOrder: row.sort_order,
  };
}

async function fetchRows<T>(env: Env, path: string): Promise<T> {
  const base = env.SUPABASE_URL!.replace(/\/+$/, '');
  const response = await fetch(`${base}/rest/v1/${path}`, {
    headers: { apikey: env.SUPABASE_KEY!, Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Supabase answered ${response.status}`);
  return (await response.json()) as T;
}

/**
 * Loads portfolio content for AI chat grounding. Reads from Supabase when configured (kept in
 * isolate memory for five minutes so it costs zero KV writes) and falls back to the bundled copy.
 */
export async function loadWorkerContent(env: Env): Promise<{ content: Content; source: 'supabase' | 'bundled' }> {
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return { content: cached.content, source: cached.source };
  }

  if (env.SUPABASE_URL && env.SUPABASE_KEY) {
    try {
      const [projectRows, skillRows] = await Promise.all([
        fetchRows<ProjectRow[]>(
          env,
          'projects?select=*,project_skills(skill_id,evidence,position)&published=is.true&order=sort_order.asc',
        ),
        fetchRows<SkillRow[]>(env, 'skills?select=id,name,category,position&order=position.asc'),
      ]);
      const content: Content = {
        profile,
        skills: skillRows.map((row): Skill => ({ id: row.id, name: row.name, category: row.category })),
        projects: sortProjects(projectRows.map(rowToProject)),
      };
      const problems = validateContent(content);
      if (problems.length === 0 && content.projects.length > 0) {
        cached = { content, source: 'supabase', expiresAt: now + CACHE_TTL_MS };
        return { content, source: 'supabase' };
      }
    } catch (error) {
      console.warn('Chat content falling back to bundled copy:', error instanceof Error ? error.message : error);
    }
  }

  const fallback: Content = { ...localContent, projects: sortProjects(localContent.projects) };
  cached = { content: fallback, source: 'bundled', expiresAt: now + 60_000 };
  return { content: fallback, source: 'bundled' };
}
