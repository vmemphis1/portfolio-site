import { describe, expect, it } from 'vitest';
import { localContent, type Project } from '@portfolio/content';
import { rowToProject, type ProjectRow } from '@/lib/content';

/** The row Supabase returns for a project, built the same way the seed script writes it. */
function toRow(project: Project): ProjectRow {
  return {
    slug: project.slug,
    title: project.title,
    tagline: project.tagline,
    summary: project.summary,
    category: project.category,
    status: project.status,
    year: project.year,
    repo_owner: project.repo?.owner ?? null,
    repo_name: project.repo?.name ?? null,
    demo_url: project.demoUrl,
    host: project.hosting.host,
    host_rationale: project.hosting.rationale,
    suggested_host: project.hosting.suggested?.host ?? null,
    suggested_rationale: project.hosting.suggested?.rationale ?? null,
    highlights: project.highlights,
    tech: project.tech,
    learning_objectives: project.learningObjectives,
    takeaways: project.takeaways,
    media: project.media,
    featured: project.featured,
    sort_order: project.sortOrder,
    // Supabase does not promise any order for embedded rows, so reverse them to prove the sort.
    project_skills: project.skills.map((s, position) => ({ skill_id: s.skillId, evidence: s.evidence, position })).reverse(),
  };
}

describe('rowToProject', () => {
  it.each(localContent.projects.map((p) => [p.slug, p] as const))('round-trips %s', (_slug, project) => {
    expect(rowToProject(toRow(project))).toEqual(project);
  });

  it('treats a missing repository or suggestion as absent', () => {
    const project = localContent.projects[0]!;
    const row = { ...toRow(project), repo_owner: null, suggested_host: 'aws' as const, suggested_rationale: null };
    const result = rowToProject(row);
    expect(result.repo).toBeNull();
    expect(result.hosting.suggested).toBeUndefined();
  });
});
