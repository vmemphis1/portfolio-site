'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Project, Skill } from '@portfolio/content';
import { ProjectCard } from './project-card';
import { cx } from './ui';

const ALL = 'All';

export function ProjectFilter({ projects, skills }: { projects: Project[]; skills: Skill[] }) {
  const categories = useMemo(() => [ALL, ...new Set(projects.map((p) => p.category))], [projects]);
  const usedSkills = useMemo(
    () => skills.filter((s) => projects.some((p) => p.skills.some((ps) => ps.skillId === s.id))),
    [projects, skills],
  );
  const [category, setCategory] = useState(ALL);
  const [skill, setSkill] = useState('');
  const [query, setQuery] = useState('');

  // Links from the Skills page arrive as /projects?skill=python.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('skill');
    if (fromUrl && usedSkills.some((s) => s.id === fromUrl)) setSkill(fromUrl);
  }, [usedSkills]);

  const q = query.trim().toLowerCase();
  const visible = projects.filter(
    (p) =>
      (category === ALL || p.category === category) &&
      (!skill || p.skills.some((s) => s.skillId === skill)) &&
      (!q || [p.title, p.tagline, p.category, ...p.tech, ...p.summary].some((text) => text.toLowerCase().includes(q))),
  );
  const filtered = category !== ALL || skill !== '' || q !== '';

  const clear = () => {
    setCategory(ALL);
    setSkill('');
    setQuery('');
  };

  return (
    <div>
      <div className="flex flex-col gap-4 border-b border-line pb-6">
        <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              aria-pressed={category === c}
              className={cx(
                'h-8 rounded-full border px-3.5 text-sm transition-colors',
                category === c ? 'border-ink bg-ink text-page' : 'border-line-strong text-ink-2 hover:text-ink',
              )}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="flex-1">
            <span className="sr-only">Search projects</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name or technology"
              className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-[15px] placeholder:text-ink-3 focus:border-ink focus:outline-none"
            />
          </label>
          <label className="sm:w-72">
            <span className="sr-only">Filter by skill</span>
            <select
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-[15px] focus:border-ink focus:outline-none"
            >
              <option value="">Any skill</option>
              {usedSkills.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="flex items-center justify-between py-4 text-sm text-ink-2">
        <p aria-live="polite">
          {visible.length} {visible.length === 1 ? 'project' : 'projects'}
        </p>
        {filtered ? (
          <button type="button" onClick={clear} className="font-medium hover:text-ink hover:underline">
            Clear filters
          </button>
        ) : null}
      </div>

      {visible.length > 0 ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((project, i) => (
            <ProjectCard key={project.slug} project={project} priority={i < 3} />
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-line-strong p-10 text-center text-ink-2">
          No projects match these filters.
        </p>
      )}
    </div>
  );
}
