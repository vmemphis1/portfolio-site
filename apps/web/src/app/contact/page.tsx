import type { Metadata } from 'next';
import { profile } from '@portfolio/content';
import { ContactForm } from '@/components/contact-form';
import { Container, PageTitle, stagger } from '@/components/ui';
import { config, passEnabled } from '@/lib/config';

export const metadata: Metadata = {
  title: 'Contact',
  description: `Send ${profile.name} a message.`,
  alternates: { canonical: '/contact' },
};

export default function ContactPage() {
  const github = profile.links.find((l) => l.label === 'GitHub');
  const ready = Boolean(config.contactUrl && passEnabled);

  return (
    <Container className="pt-20 sm:pt-28">
      <PageTitle>Get in touch.</PageTitle>
      <div className="rise mt-14" style={stagger(2)}>
        {ready ? (
          <ContactForm />
        ) : (
          <p className="text-[19px] leading-relaxed text-ink-2">
            The form is offline right now.
            {github ? (
              <>
                {' '}
                <a href={github.href} target="_blank" rel="noopener noreferrer" className="link-under text-ink">
                  GitHub
                </a>{' '}
                is the best way to reach me.
              </>
            ) : null}
          </p>
        )}
      </div>
    </Container>
  );
}
