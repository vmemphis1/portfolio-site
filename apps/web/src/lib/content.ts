import {
  localContent,
  profile,
  sortProjects,
  validateContent,
  type Content,
  type HostId,
  type Highlight,
  type MediaItem,
  type Project,
  type ProjectStatus,
  type ProviderId,
  type Skill,
  type SkillCategory,
} from '@portfolio/content';
import { config, REVALIDATE_SECONDS } from './config';

/** Where the content on a page came from, shown on the Stack page. */
export interface ContentSource {
  kind: 'supabase' | 'bundled';
  generatedAt: string;
  note: string;
}

export interface LoadedContent {
  content: Content;
  source: ContentSource;
}

export const CONTENT_TAG = 'content';

/** Row shapes returned by the Supabase Data API (PostgREST). */
export interface SkillRow {
  id: string;
  name: string;
  category: SkillCategory;
  position: number;
}

export interface ProjectSkillRow {
  skill_id: string;
  evidence: string;
  position: number;
}

export interface ProjectRow {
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

export function rowToProject(row: ProjectRow): Project {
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

export const rowToSkill = (row: SkillRow): Skill => ({ id: row.id, name: row.name, category: row.category });

async function fetchRows<T>(path: string): Promise<T> {
  const response = await fetch(`${config.supabaseUrl}/rest/v1/${path}`, {
    headers: { apikey: config.supabaseKey!, Accept: 'application/json' },
    // Cached across requests and rebuilt hourly, or at once when Supabase calls /api/revalidate.
    cache: 'force-cache',
    next: { revalidate: REVALIDATE_SECONDS, tags: [CONTENT_TAG] },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Supabase answered ${response.status} for ${path.split('?')[0]}`);
  return (await response.json()) as T;
}

async function loadFromSupabase(): Promise<Content> {
  const [projectRows, skillRows] = await Promise.all([
    fetchRows<ProjectRow[]>(
      'projects?select=*,project_skills(skill_id,evidence,position)&published=is.true&order=sort_order.asc',
    ),
    fetchRows<SkillRow[]>('skills?select=id,name,category,position&order=position.asc'),
  ]);
  const content: Content = {
    profile,
    skills: skillRows.map(rowToSkill),
    projects: sortProjects(projectRows.map(rowToProject)),
  };
  const problems = validateContent(content);
  if (problems.length > 0) throw new Error(`Content from Supabase failed validation: ${problems.join('; ')}`);
  if (content.projects.length === 0) throw new Error('Supabase returned no published projects');
  return content;
}

/**
 * Loads the portfolio content. Supabase is the source of truth once configured. If it is not configured,
 * paused or returns something invalid, the bundled copy is used so the site never goes down with it.
 */
export async function getContent(): Promise<LoadedContent> {
  const generatedAt = new Date().toISOString();
  if (!config.supabaseUrl || !config.supabaseKey) {
    return {
      content: { ...localContent, projects: sortProjects(localContent.projects) },
      source: { kind: 'bundled', generatedAt, note: 'Supabase is not connected, so this page uses the copy bundled with the site.' },
    };
  }
  try {
    const content = await loadFromSupabase();
    return { content, source: { kind: 'supabase', generatedAt, note: 'Read from Supabase when this page was generated.' } };
  } catch (error) {
    console.error('Falling back to bundled content:', error instanceof Error ? error.message : error);
    return {
      content: { ...localContent, projects: sortProjects(localContent.projects) },
      source: { kind: 'bundled', generatedAt, note: 'Supabase could not be reached when this page was generated, so it uses the bundled copy.' },
    };
  }
}

export async function getProject(slug: string): Promise<{ project: Project; projects: Project[]; content: Content } | null> {
  const { content } = await getContent();
  const project = content.projects.find((p) => p.slug === slug);
  return project ? { project, projects: content.projects, content } : null;
}
