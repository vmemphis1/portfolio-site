import { profile } from './profile';
import { projects } from './projects';
import { providers, providerById } from './providers';
import { skillCategories, skills } from './skills';
import type { Content, Project, Skill, SkillCategory } from './types';

export * from './types';
export * from './knowledge';
export { profile, projects, providers, providerById, skillCategories, skills };

/** The bundled content. The site falls back to it whenever Supabase is not configured or not reachable. */
export const localContent: Content = { profile, skills, projects };

export const sortProjects = (list: Project[]): Project[] =>
  [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));

export const repoFullName = (project: Project): string | null =>
  project.repo ? `${project.repo.owner}/${project.repo.name}` : null;

export const repoUrl = (project: Project): string | null =>
  project.repo ? `https://github.com/${project.repo.owner}/${project.repo.name}` : null;

export interface SkillUsage {
  skill: Skill;
  projects: { project: Project; evidence: string }[];
}

/** Every skill with the projects where it was developed, in catalogue order. Skills no project uses are left out. */
export function skillUsage(content: Pick<Content, 'skills' | 'projects'>): SkillUsage[] {
  const ordered = sortProjects(content.projects);
  return content.skills
    .map((skill) => ({
      skill,
      projects: ordered.flatMap((project) => {
        const match = project.skills.find((s) => s.skillId === skill.id);
        return match ? [{ project, evidence: match.evidence }] : [];
      }),
    }))
    .filter((usage) => usage.projects.length > 0);
}

export function skillsByCategory(usages: SkillUsage[]): { category: SkillCategory; usages: SkillUsage[] }[] {
  return skillCategories
    .map((category) => ({ category, usages: usages.filter((u) => u.skill.category === category) }))
    .filter((group) => group.usages.length > 0);
}

/** Problems that would make the content wrong or broken. An empty list means the content is valid. */
export function validateContent(content: Content): string[] {
  const problems: string[] = [];
  const skillIds = new Set<string>();
  for (const skill of content.skills) {
    if (skillIds.has(skill.id)) problems.push(`Duplicate skill id "${skill.id}"`);
    skillIds.add(skill.id);
  }

  const slugs = new Set<string>();
  for (const project of content.projects) {
    const where = `Project "${project.slug}"`;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project.slug)) problems.push(`${where}: slug must be lower-case words joined by hyphens`);
    if (slugs.has(project.slug)) problems.push(`${where}: duplicate slug`);
    slugs.add(project.slug);

    if (!project.title.trim()) problems.push(`${where}: missing title`);
    if (!project.tagline.trim()) problems.push(`${where}: missing tagline`);
    if (project.summary.length === 0) problems.push(`${where}: missing summary`);
    if (project.learningObjectives.length === 0) problems.push(`${where}: needs at least one learning objective`);
    if (project.takeaways.length === 0) problems.push(`${where}: needs at least one takeaway`);
    if (project.skills.length === 0) problems.push(`${where}: needs at least one skill`);

    const seen = new Set<string>();
    for (const s of project.skills) {
      if (!skillIds.has(s.skillId)) problems.push(`${where}: unknown skill "${s.skillId}"`);
      if (seen.has(s.skillId)) problems.push(`${where}: skill "${s.skillId}" listed twice`);
      if (!s.evidence.trim()) problems.push(`${where}: skill "${s.skillId}" has no evidence`);
      seen.add(s.skillId);
    }

    if (project.demoUrl && !/^https:\/\//.test(project.demoUrl)) problems.push(`${where}: demo URL must use https`);
    if (project.hosting.host === 'local' && project.demoUrl) problems.push(`${where}: a local project cannot have a demo URL`);

    for (const item of project.media) {
      if (item.src.startsWith('/') || item.src.includes('..')) problems.push(`${where}: media path "${item.src}" must be relative`);
      if (!item.alt.trim()) problems.push(`${where}: media "${item.src}" needs alt text`);
      if (item.width <= 0 || item.height <= 0) problems.push(`${where}: media "${item.src}" needs its size`);
    }
  }
  return problems;
}
