import Link from 'next/link';
import type { Project } from '@portfolio/content';
import { ProjectCover } from './project-cover';
import { StatusBadge } from './status';
import { Tag } from './ui';

export function ProjectCard({ project, priority = false }: { project: Project; priority?: boolean }) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-[0_6px_24px_-12px_rgba(0,0,0,0.25)]">
      <ProjectCover project={project} priority={priority} className="border-b border-line" />
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-3 text-[13px] text-ink-3">
          <span>{project.category}</span>
          <StatusBadge status={project.status} />
        </div>
        <h3 className="mt-2 text-lg font-semibold tracking-tight">
          <Link href={`/projects/${project.slug}`} className="after:absolute after:inset-0 after:content-['']">
            {project.title}
          </Link>
        </h3>
        <p className="mt-1.5 text-[15px] leading-relaxed text-pretty text-ink-2">{project.tagline}</p>
        <ul className="mt-auto flex flex-wrap gap-1.5 pt-4" aria-label="Technologies">
          {project.tech.slice(0, 4).map((t) => (
            <li key={t}>
              <Tag>{t}</Tag>
            </li>
          ))}
          {project.tech.length > 4 ? (
            <li>
              <Tag className="text-ink-3">+{project.tech.length - 4}</Tag>
            </li>
          ) : null}
        </ul>
      </div>
    </article>
  );
}
