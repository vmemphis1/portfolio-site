import Link from 'next/link';
import { AskInput } from '@/components/ask-input';
import { Container, Section, stagger } from '@/components/ui';
import { WorkList } from '@/components/work-list';
import { getContent } from '@/lib/content';
import { toWorkItem } from '@/lib/work';

// Regenerated in the background at most once an hour, or straight away when content changes.
export const revalidate = 3600;

/** Each word settles in on its own, one after another. */
function Words({ text, from, className }: { text: string; from: number; className?: string }) {
  return text.split(' ').map((word, i) => (
    <span key={`${word}-${i}`} className={`rise inline-block ${className ?? ''}`} style={stagger(from + i * 0.5)}>
      {word}&nbsp;
    </span>
  ));
}

export default async function HomePage() {
  const { content } = await getContent();
  const { profile } = content;
  const featured = content.projects.filter((p) => p.featured);
  const github = profile.links.find((l) => l.label === 'GitHub');
  const [statement, scope] = profile.headline;
  const statementWords = statement.split(' ').length;

  return (
    <Container>
      <section className="pt-20 pb-4 sm:pt-28">
        <h1 className="text-[2.3rem] leading-[1.12] font-normal tracking-[-0.022em] text-balance sm:text-[3.1rem]">
          <Words text={statement} from={0} />
          <Words text={scope} from={statementWords * 0.5 + 0.5} className="text-ink-3" />
        </h1>
        <p className="rise mt-8 text-[17px] text-ink-2" style={stagger(9)}>
          {profile.role} in {profile.location.split(',')[0]}.{profile.education ? ` ${profile.education}.` : null}
        </p>
        <div className="rise mt-12" style={stagger(10)}>
          <AskInput />
        </div>
      </section>

      <Section id="work" title="Selected work">
        <WorkList items={featured.map(toWorkItem)} />
        <p className="mt-6 text-[16px]">
          <Link href="/projects" className="link-under text-ink-2 transition-colors hover:text-ink">
            All work
          </Link>
        </p>
      </Section>

      <Section id="about" title="About">
        {profile.about.map((paragraph, i) => (
          <p key={i} className={`text-[19px] leading-[1.65] text-pretty${i > 0 ? ' mt-5' : ''}`}>
            {paragraph}
          </p>
        ))}
        <p className="mt-6 text-[16px] leading-relaxed text-ink-2">{profile.stack.join(', ')}.</p>
      </Section>

      <Section id="elsewhere" title="Elsewhere">
        <ul className="flex flex-wrap gap-x-7 gap-y-2 text-[18px]">
          {github ? (
            <li>
              <a href={github.href} target="_blank" rel="noopener noreferrer" className="link-under">
                GitHub
              </a>
            </li>
          ) : null}
          <li>
            <Link href="/contact" className="link-under">
              Contact
            </Link>
          </li>
        </ul>
      </Section>
    </Container>
  );
}
