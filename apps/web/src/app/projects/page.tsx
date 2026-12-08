import type { Metadata } from 'next';
import { ProjectCard } from '@/components/project-card';
import { Container, PageHeader } from '@/components/ui';
import { getContent } from '@/lib/content';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Projects',
  description: 'Every project with its learning objectives, the skills it developed and what it taught.',
  alternates: { canonical: '/projects' },
};

export default async function ProjectsPage() {
  const { content } = await getContent();
  return (
    <Container>
      <PageHeader title="Projects" />
      <div className="grid gap-5 pb-4 sm:grid-cols-2 lg:grid-cols-3">
        {content.projects.map((project, i) => (
          <ProjectCard key={project.slug} project={project} priority={i < 3} />
        ))}
      </div>
    </Container>
  );
}
