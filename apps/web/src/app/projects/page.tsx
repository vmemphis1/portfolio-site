import type { Metadata } from 'next';
import { ProjectFilter } from '@/components/project-filter';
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
      <ProjectFilter projects={content.projects} skills={content.skills} />
    </Container>
  );
}
