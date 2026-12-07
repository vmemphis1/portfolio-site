import Link from 'next/link';
import { providers, skillsByCategory, skillUsage } from '@portfolio/content';
import { ProjectCard } from '@/components/project-card';
import { ProviderDot } from '@/components/provider';
import { ButtonLink, Container, Section, TextLink } from '@/components/ui';
import { GitHubMark } from '@/components/icons';
import { getContent } from '@/lib/content';

// Regenerated in the background at most once an hour, or straight away when content changes.
export const revalidate = 3600;

export default async function HomePage() {
  const { content } = await getContent();
  const { profile } = content;
  const featured = content.projects.filter((p) => p.featured);
  const groups = skillsByCategory(skillUsage(content));
  const github = profile.links.find((l) => l.label === 'GitHub');

  return (
    <Container>
      <section className="pt-16 pb-12 sm:pt-24 sm:pb-16">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{profile.name}</h1>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-pretty text-ink-2 sm:text-xl">{profile.intro}</p>
        <p className="mt-5 flex flex-wrap gap-x-2 text-[15px] text-ink-3">
          <span>{profile.role}</span>
          <span aria-hidden>·</span>
          <span>{profile.location}</span>
          {profile.education ? (
            <>
              <span aria-hidden>·</span>
              <span>{profile.education}</span>
            </>
          ) : null}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/projects">View projects</ButtonLink>
          <ButtonLink href="/contact" variant="secondary">
            Get in touch
          </ButtonLink>
          {github ? (
            <a
              href={github.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-ink-2 hover:text-ink"
            >
              <GitHubMark /> GitHub
            </a>
          ) : null}
        </div>
      </section>

      <Section id="projects" title="Projects" action={<TextLink href="/projects">All projects</TextLink>} className="border-t border-line">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((project, i) => (
            <ProjectCard key={project.slug} project={project} priority={i < 3} />
          ))}
        </div>
      </Section>

      <Section id="about" title="About" className="border-t border-line">
        <div className="max-w-2xl space-y-4 text-[17px] leading-relaxed text-pretty text-ink-2">
          {profile.about.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </Section>

      <Section id="skills" title="Skills" action={<TextLink href="/skills">Evidence for each skill</TextLink>} className="border-t border-line">
        <dl className="grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map(({ category, usages }) => (
            <div key={category}>
              <dt className="text-sm font-medium text-ink">{category}</dt>
              <dd className="mt-2">
                <ul className="space-y-1.5 text-[15px] text-ink-2">
                  {usages.map(({ skill, projects }) => (
                    <li key={skill.id} className="flex items-baseline justify-between gap-3">
                      <Link href={`/skills#${skill.id}`} className="hover:text-ink hover:underline">
                        {skill.name}
                      </Link>
                      <span className="shrink-0 font-mono text-[12px] text-ink-3 tabular">
                        {projects.length} {projects.length === 1 ? 'project' : 'projects'}
                      </span>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section id="stack" title="How this site runs" action={<TextLink href="/stack">Architecture and live test</TextLink>} className="border-t border-line">
        <ul className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {providers.map((provider) => (
            <li key={provider.id} className="bg-surface">
              <Link href={`/stack#${provider.id}`} className="block h-full p-5 transition-colors hover:bg-sunken">
                <span className="flex items-center gap-2 font-medium">
                  <ProviderDot id={provider.id} />
                  {provider.name}
                </span>
                <span className="mt-2 block text-[15px] leading-snug text-ink-2">{provider.role}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </Container>
  );
}
