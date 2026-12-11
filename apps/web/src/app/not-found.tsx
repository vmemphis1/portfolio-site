import Link from 'next/link';
import { Container, PageTitle, stagger } from '@/components/ui';

export default function NotFound() {
  return (
    <Container className="pt-20 sm:pt-28">
      <PageTitle>Nothing here.</PageTitle>
      <p className="rise mt-8 text-[19px]" style={stagger(2)}>
        <Link href="/" className="link-under text-ink-2 hover:text-ink">
          Back to the start
        </Link>
      </p>
    </Container>
  );
}
