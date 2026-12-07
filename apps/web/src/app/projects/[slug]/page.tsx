import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { repoFullName, repoUrl, type MediaItem } from '@portfolio/content';
import { GithubActivity } from '@/components/github-activity';
import { ArrowLeft, ArrowRight } from '@/components/icons';
import { ProviderLabel } from '@/components/provider';
import { StatusBadge } from '@/components/status';
import { ButtonLink, Container, Tag } from '@/components/ui';
import { getContent, getProject } from '@/lib/content';
import { activityFor, getGithubActivity } from '@/lib/github';
import { mediaUrl } from '@/lib/media';
import type { ReactNode } from 'react';

export const revalidate = 3600;

export async function generateStaticParams() {
  const { content } = await getContent();
  return content.projects.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const found = await getProject(slug);
  if (!found) return {};
  const { project } = found;
  const image = project.media[0];
  return {
    title: project.title,
    description: project.tagline,
    alternates: { canonical: `/projects/${project.slug}` },
    openGraph: {
      title: project.title,
      description: project.tagline,
      ...(image && !mediaUrl(image.src).startsWith('/') ? { images: [{ url: mediaUrl(image.src), alt: image.alt }] } : {}),
    },
  };
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-8 first:border-t-0 first:pt-0">
      <h2 className="mb-4 text-lg font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

function Figure({ item, priority = false }: { item: MediaItem; priority?: boolean }) {
  const src = mediaUrl(item.src);
  return (
    <figure className="overflow-hidden rounded-xl border border-line bg-surface">
      <a href={src} target="_blank" rel="noopener noreferrer" className="block" aria-label={`Open full-size image: ${item.alt}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- served from R2 through the Worker, sized at upload time */}
        <img
          src={src}
          alt={item.alt}
          width={item.width}
          height={item.height}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          className="h-auto w-full"
        />
      </a>
    </figure>
  );
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = await getProject(slug);
  if (!found) notFound();
  const { project, projects, content } = found;

  const github = await getGithubActivity();
  const activity = activityFor(github, repoFullName(project));
  const skillName = new Map(content.skills.map((s) => [s.id, s.name]));
  const index = projects.findIndex((p) => p.slug === project.slug);
  const previous = index > 0 ? projects[index - 1] : null;
  const next = index < projects.length - 1 ? projects[index + 1] : null;
  const code = repoUrl(project);
  const [lead, ...gallery] = project.media;

  return (
    <Container>
      <nav aria-label="Breadcrumb" className="pt-10">
        <Link href="/projects" className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
          <ArrowLeft size={15} /> Projects
        </Link>
      </nav>

      <header className="pt-6 pb-10">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-3">
          <span>{project.category}</span>
          <span aria-hidden>·</span>
          <StatusBadge status={project.status} />
          <span aria-hidden>·</span>
          <span>{project.year}</span>
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{project.title}</h1>
        <p className="mt-4 max-w-3xl text-lg leading-relaxed text-pretty text-ink-2">{project.tagline}</p>
        <div className="mt-7 flex flex-wrap gap-3">
          {project.demoUrl ? (
            <ButtonLink href={project.demoUrl} external>
              Open live demo
            </ButtonLink>
          ) : null}
          {code ? (
            <ButtonLink href={code} external variant={project.demoUrl ? 'secondary' : 'primary'}>
              View code on GitHub
            </ButtonLink>
          ) : null}
        </div>
      </header>

      {project.highlights.length > 0 ? (
        <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">
          {project.highlights.map((h) => (
            <div key={h.label} className="bg-surface px-5 py-4">
              <dt className="text-sm text-ink-2">{h.label}</dt>
              <dd className="mt-1 text-2xl font-semibold tracking-tight">{h.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {lead ? (
        <div className="mt-8">
          <Figure item={lead} priority />
        </div>
      ) : null}

      <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <Block title="Overview">
            <div className="max-w-3xl space-y-4 text-[17px] leading-relaxed text-pretty">
              {project.summary.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </Block>

          <Block title="Learning objectives">
            <ul className="list-dash max-w-3xl space-y-2.5 text-[16px] leading-relaxed">
              {project.learningObjectives.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </Block>

          <Block title="Skills developed">
            <dl className="max-w-3xl divide-y divide-line">
              {project.skills.map((s) => (
                <div key={s.skillId} className="grid gap-1 py-3 first:pt-0 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-6">
                  <dt className="font-medium">
                    <Link href={`/skills#${s.skillId}`} className="hover:underline">
                      {skillName.get(s.skillId) ?? s.skillId}
                    </Link>
                  </dt>
                  <dd className="leading-relaxed text-ink-2">{s.evidence}</dd>
                </div>
              ))}
            </dl>
          </Block>

          <Block title="Takeaways">
            <ol className="max-w-3xl space-y-4">
              {project.takeaways.map((item, i) => (
                <li key={item} className="grid grid-cols-[28px_minmax(0,1fr)] gap-2 leading-relaxed">
                  <span className="font-mono text-sm text-ink-3 tabular">{String(i + 1).padStart(2, '0')}</span>
                  <span className="text-pretty">{item}</span>
                </li>
              ))}
            </ol>
          </Block>

          {gallery.length > 0 ? (
            <Block title="Screens">
              <div className="grid gap-5 sm:grid-cols-2">
                {gallery.map((item) => (
                  <Figure key={item.src} item={item} />
                ))}
              </div>
            </Block>
          ) : null}
        </div>

        <aside className="space-y-8 lg:sticky lg:top-24 lg:self-start">
          <section>
            <h2 className="mb-3 text-sm font-medium text-ink-2">Where it runs</h2>
            <p className="font-medium">
              <ProviderLabel id={project.hosting.host} />
            </p>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{project.hosting.rationale}</p>
            {project.hosting.suggested ? (
              <div className="mt-4 rounded-lg bg-sunken p-3.5">
                <p className="text-sm font-medium">
                  If hosted: <ProviderLabel id={project.hosting.suggested.host} className="ml-1" />
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{project.hosting.suggested.rationale}</p>
              </div>
            ) : null}
            <Link href="/stack#projects" className="mt-3 inline-block text-sm text-ink-2 underline decoration-line-strong hover:text-ink">
              Compare the four platforms
            </Link>
          </section>

          {activity ? (
            <section>
              <h2 className="mb-3 text-sm font-medium text-ink-2">Recent activity</h2>
              <GithubActivity activity={activity} source={github.source} />
            </section>
          ) : null}

          <section>
            <h2 className="mb-3 text-sm font-medium text-ink-2">Tech stack</h2>
            <ul className="flex flex-wrap gap-1.5">
              {project.tech.map((t) => (
                <li key={t}>
                  <Tag>{t}</Tag>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <nav aria-label="More projects" className="mt-16 grid gap-4 border-t border-line pt-8 sm:grid-cols-2">
        {previous ? (
          <Link href={`/projects/${previous.slug}`} className="group rounded-xl border border-line p-4 hover:border-line-strong">
            <span className="flex items-center gap-1.5 text-sm text-ink-3">
              <ArrowLeft size={14} /> Previous
            </span>
            <span className="mt-1 block font-medium group-hover:underline">{previous.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={`/projects/${next.slug}`} className="group rounded-xl border border-line p-4 text-right hover:border-line-strong">
            <span className="flex items-center justify-end gap-1.5 text-sm text-ink-3">
              Next <ArrowRight size={14} />
            </span>
            <span className="mt-1 block font-medium group-hover:underline">{next.title}</span>
          </Link>
        ) : null}
      </nav>
    </Container>
  );
}
