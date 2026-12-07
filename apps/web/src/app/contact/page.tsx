import type { Metadata } from 'next';
import Link from 'next/link';
import { profile, type ProviderId } from '@portfolio/content';
import { ContactForm } from '@/components/contact-form';
import { GitHubMark } from '@/components/icons';
import { ProviderDot, hostName } from '@/components/provider';
import { Container, PageHeader } from '@/components/ui';
import { config } from '@/lib/config';

export const metadata: Metadata = {
  title: 'Contact',
  description: `Send ${profile.name} a message.`,
  alternates: { canonical: '/contact' },
};

const steps: { provider: ProviderId; text: string }[] = [
  { provider: 'cloudflare', text: 'Turnstile checks that a person is sending the message, usually without a puzzle.' },
  { provider: 'aws', text: 'Your browser sends the message straight to a Lambda function in Sydney.' },
  { provider: 'aws', text: 'The function confirms the Turnstile check with Cloudflare, then saves the message in DynamoDB.' },
  { provider: 'aws', text: 'SNS emails the message to me, usually within a few seconds.' },
];

export default function ContactPage() {
  const github = profile.links.find((l) => l.label === 'GitHub');
  const ready = Boolean(config.contactUrl && config.turnstileSiteKey);

  return (
    <Container>
      <PageHeader title="Contact" />
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="max-w-2xl">
          {ready ? (
            <ContactForm />
          ) : (
            <div className="rounded-xl border border-line bg-surface p-6">
              <p className="font-medium">The contact form is offline</p>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
                Messages cannot be sent from this page right now.
                {github ? ' GitHub is the best place to reach me in the meantime.' : null}
              </p>
            </div>
          )}

          {github ? (
            <p className="mt-8 flex items-center gap-2 text-[15px] text-ink-2">
              <GitHubMark /> Also on{' '}
              <a href={github.href} target="_blank" rel="noopener noreferrer" className="text-ink underline decoration-line-strong hover:decoration-ink">
                GitHub
              </a>
            </p>
          ) : null}
        </div>

        <aside className="space-y-8">
          <section>
            <h2 className="mb-4 text-sm font-medium text-ink-2">How this form works</h2>
            <ol className="space-y-4">
              {steps.map((step, i) => (
                <li key={step.text} className="grid grid-cols-[24px_minmax(0,1fr)] gap-2 text-[15px] leading-relaxed">
                  <span className="font-mono text-sm text-ink-3 tabular">{i + 1}</span>
                  <span>
                    <span className="mb-0.5 flex items-center gap-1.5 text-sm font-medium">
                      <ProviderDot id={step.provider} /> {hostName[step.provider]}
                    </span>
                    <span className="text-ink-2">{step.text}</span>
                  </span>
                </li>
              ))}
            </ol>
            <Link href="/stack#aws" className="mt-4 inline-block text-sm text-ink-2 underline decoration-line-strong hover:text-ink">
              Why AWS for this part
            </Link>
          </section>
          <section>
            <h2 className="mb-2 text-sm font-medium text-ink-2">Privacy</h2>
            <p className="text-[15px] leading-relaxed text-ink-2">
              Your name, email address and message are used only to reply to you. They are deleted automatically after 90
              days.
            </p>
          </section>
        </aside>
      </div>
    </Container>
  );
}
