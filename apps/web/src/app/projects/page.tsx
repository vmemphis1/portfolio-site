import type { Metadata } from 'next';
import { Container, PageTitle } from '@/components/ui';
import { WorkList } from '@/components/work-list';
import { getContent } from '@/lib/content';
import { toWorkItem } from '@/lib/work';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Work',
  description: 'Forecasting studies, trading simulations and web apps.',
  alternates: { canonical: '/projects' },
};

export default async function ProjectsPage() {
  const { content } = await getContent();
  return (
    <Container className="pt-20 sm:pt-28">
      <PageTitle>Work</PageTitle>
      <div className="mt-14">
        <WorkList items={content.projects.map(toWorkItem)} />
      </div>
    </Container>
  );
}
