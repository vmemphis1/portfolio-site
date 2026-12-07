import type { Metadata } from 'next';
import Link from 'next/link';
import { skillsByCategory, skillUsage } from '@portfolio/content';
import { ChevronDown } from '@/components/icons';
import { Container, PageHeader } from '@/components/ui';
import { getContent } from '@/lib/content';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Skills',
  description: 'Every skill with the projects that developed it and the evidence from each one.',
  alternates: { canonical: '/skills' },
};

export default async function SkillsPage() {
  const { content } = await getContent();
  const groups = skillsByCategory(skillUsage(content));

  return (
    <Container>
      <PageHeader title="Skills" />
      <div className="space-y-12">
        {groups.map(({ category, usages }) => (
          <section key={category} aria-labelledby={`cat-${category}`}>
            <h2 id={`cat-${category}`} className="mb-3 text-lg font-semibold tracking-tight">
              {category}
            </h2>
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
              {usages.map(({ skill, projects }) => (
                <li key={skill.id} id={skill.id} className="scroll-mt-24">
                  <details className="group">
                    <summary className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3.5 hover:bg-sunken sm:grid-cols-[240px_minmax(0,1fr)_auto] sm:px-5">
                      <span className="font-medium">{skill.name}</span>
                      <span className="col-span-2 row-start-2 flex flex-wrap gap-1.5 sm:col-span-1 sm:row-start-auto">
                        {projects.map(({ project }) => (
                          <span key={project.slug} className="rounded-md bg-sunken px-2 py-0.5 text-[13px] text-ink-2 group-hover:bg-surface">
                            {project.title}
                          </span>
                        ))}
                      </span>
                      <span className="col-start-2 row-start-1 flex items-center gap-2 text-[13px] text-ink-3 sm:col-start-auto sm:row-start-auto">
                        <span className="font-mono tabular">{projects.length}</span>
                        <ChevronDown size={16} className="transition-transform group-open:rotate-180" />
                      </span>
                    </summary>
                    <ul className="space-y-3 border-t border-line bg-sunken/50 px-4 py-4 sm:px-5 sm:pl-[calc(240px+2.25rem)]">
                      {projects.map(({ project, evidence }) => (
                        <li key={project.slug} className="text-[15px] leading-relaxed">
                          <Link href={`/projects/${project.slug}`} className="font-medium hover:underline">
                            {project.title}
                          </Link>
                          <span className="text-ink-2"> · {evidence}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Container>
  );
}
