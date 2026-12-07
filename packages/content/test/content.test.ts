import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { localContent, providers, skillUsage, skillsByCategory, sortProjects, validateContent } from '../src';

const mediaRoot = fileURLToPath(new URL('../../../apps/web/public/media/', import.meta.url));

describe('bundled content', () => {
  it('has no validation problems', () => {
    expect(validateContent(localContent)).toEqual([]);
  });

  it('has a media file on disk for every image it references', () => {
    const missing = localContent.projects
      .flatMap((p) => p.media)
      .filter((m) => !existsSync(mediaRoot + m.src))
      .map((m) => m.src);
    expect(missing).toEqual([]);
  });

  it('uses every skill in the catalogue at least once', () => {
    const used = new Set(skillUsage(localContent).map((u) => u.skill.id));
    const unused = localContent.skills.filter((s) => !used.has(s.id)).map((s) => s.id);
    expect(unused).toEqual([]);
  });

  it('describes all four providers with strengths, weaknesses and limits', () => {
    expect(providers.map((p) => p.id).sort()).toEqual(['aws', 'cloudflare', 'supabase', 'vercel']);
    for (const p of providers) {
      expect(p.strengths.length).toBeGreaterThan(0);
      expect(p.weaknesses.length).toBeGreaterThan(0);
      expect(p.limits.length).toBeGreaterThan(0);
    }
  });
});

describe('validateContent', () => {
  const base = localContent.projects[0];

  it('reports unknown skills, duplicate slugs and bad paths', () => {
    const broken = {
      ...localContent,
      projects: [
        base,
        {
          ...base,
          skills: [{ skillId: 'not-a-skill', evidence: 'x' }],
          media: [{ src: '/abs.webp', alt: 'a', width: 1, height: 1 }],
        },
      ],
    };
    const problems = validateContent(broken);
    expect(problems).toContain('Project "kindred": duplicate slug');
    expect(problems).toContain('Project "kindred": unknown skill "not-a-skill"');
    expect(problems).toContain('Project "kindred": media path "/abs.webp" must be relative');
  });

  it('rejects a demo URL on a project that only runs locally', () => {
    const broken = {
      ...localContent,
      projects: [{ ...base, hosting: { host: 'local' as const, rationale: 'x' }, demoUrl: 'https://example.com' }],
    };
    expect(validateContent(broken)).toContain('Project "kindred": a local project cannot have a demo URL');
  });
});

describe('skill helpers', () => {
  it('groups skills by category in catalogue order and lists projects in sort order', () => {
    const groups = skillsByCategory(skillUsage(localContent));
    expect(groups[0].category).toBe('Languages');
    const python = groups[0].usages.find((u) => u.skill.id === 'python');
    const slugs = python?.projects.map((p) => p.project.slug) ?? [];
    const expected = sortProjects(localContent.projects)
      .filter((p) => p.skills.some((s) => s.skillId === 'python'))
      .map((p) => p.slug);
    expect(slugs).toEqual(expected);
  });
});
