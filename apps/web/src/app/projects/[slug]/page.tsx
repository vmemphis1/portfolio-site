import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { repoUrl, type MediaItem, type ProjectStatus } from '@portfolio/content';
import { CountUp } from '@/components/motion';
import { MULTI_CLOUD_SLUG, MultiCloudDetails } from '@/components/multi-cloud-details';
import { Container, ExternalLink, PageTitle, stagger } from '@/components/ui';
import { getContent, getProject } from '@/lib/content';
import { mediaUrl } from '@/lib/media';
import { softLabel, splitLead } from '@/lib/work';

export const revalidate = 3600;

const statusLabel: Record<ProjectStatus, string> = { live: 'Live', active: 'In progress', complete: 'Complete' };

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

function Figure({ item }: { item: MediaItem }) {
  const src = mediaUrl(item.src);
  // Tall screenshots, such as phone views, would fill the screen at full column width.
  return (
    <figure data-reveal className={item.height > item.width ? 'max-w-[22rem]' : undefined}>
      <a href={src} target="_blank" rel="noopener noreferrer" className="group block overflow-hidden border border-line bg-surface" aria-label={`Open full size: ${item.alt}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- served from R2 through the Worker, sized at upload time */}
        <img
          src={src}
          alt={item.alt}
          width={item.width}
          height={item.height}
          loading="lazy"
          decoding="async"
          className="h-auto w-full transition-transform duration-[1.2s] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.015]"
        />
      </a>
      {item.caption ? <figcaption className="mt-3 text-[15px] leading-snug text-ink-3">{item.caption}</figcaption> : null}
    </figure>
  );
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = await getProject(slug);
  if (!found) notFound();
  const { project, projects } = found;

  const index = projects.findIndex((p) => p.slug === project.slug);
  const previous = index > 0 ? projects[index - 1] : null;
  const next = index < projects.length - 1 ? projects[index + 1] : null;
  const code = repoUrl(project);

  return (
    <Container className="pt-14 sm:pt-20">
      <nav aria-label="Breadcrumb" className="rise">
        <Link href="/projects" className="group inline-flex items-baseline gap-1.5 text-[15px] text-ink-3 transition-colors hover:text-ink">
          <span aria-hidden className="transition-transform duration-500 group-hover:-translate-x-1">
            ←
          </span>
          Work
        </Link>
      </nav>

      <header className="pt-10">
        <PageTitle>{project.title}</PageTitle>
        <p className="rise mt-5 text-[20px] leading-snug text-pretty text-ink-2" style={stagger(2)}>
          {project.tagline}
        </p>
        <ul className="rise mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-ink-3" style={stagger(3)}>
          <li className="tabular">{project.year}</li>
          <li>{project.category}</li>
          <li>{statusLabel[project.status]}</li>
          {code ? (
            <li>
              <ExternalLink href={code} className="text-ink">
                Code
              </ExternalLink>
            </li>
          ) : null}
          {project.demoUrl ? (
            <li>
              <ExternalLink href={project.demoUrl} className="text-ink">
                Live
              </ExternalLink>
            </li>
          ) : null}
        </ul>
      </header>

      <div className="rise mt-14 space-y-5 text-[19px] leading-[1.65] text-pretty" style={stagger(4)}>
        {project.summary.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>

      {project.highlights.length > 0 ? (
        <dl className="mt-16 flex flex-wrap gap-x-12 gap-y-8 border-y border-line py-8">
          {project.highlights.map((h, i) => (
            <div key={h.label} data-reveal style={stagger(i)} className="flex flex-col-reverse">
              <dt className="mt-2 text-[14px] text-ink-3">{softLabel(h.label)}</dt>
              <dd className="text-[2.4rem] leading-none tracking-[-0.02em] tabular">
                <CountUp value={h.value} />
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <section aria-labelledby="findings" className="mt-16" data-reveal>
        <h2 id="findings" className="mb-2 text-[13px] tracking-[0.14em] text-ink-3 uppercase">
          Findings
        </h2>
        <ol>
          {project.takeaways.map((item, i) => {
            const [leadText, rest] = splitLead(item);
            return (
              <li key={item} data-reveal style={stagger(i)} className="grid grid-cols-[2.25rem_minmax(0,1fr)] items-baseline border-b border-line py-5 text-[17px] leading-[1.6]">
                <span className="tabular text-[14px] text-ink-3">{String(i + 1).padStart(2, '0')}</span>
                <p className="text-pretty">
                  <strong className="font-semibold">{leadText}</strong> {rest}
                </p>
              </li>
            );
          })}
        </ol>
      </section>

      {project.slug === MULTI_CLOUD_SLUG ? <MultiCloudDetails projects={projects} /> : null}

      {project.media.length > 0 ? (
        <div className="mt-16 space-y-12">
          {project.media.map((item) => (
            <Figure key={item.src} item={item} />
          ))}
        </div>
      ) : null}

      <p className="mt-6 text-[15px] leading-relaxed text-ink-3" data-reveal>
        {project.tech.join(', ')}.
      </p>

      <nav aria-label="More work" className="mt-24 grid grid-cols-2 gap-6">
        {previous ? (
          <Link href={`/projects/${previous.slug}`} className="group">
            <span className="block text-[13px] tracking-[0.14em] text-ink-3 uppercase">Previous</span>
            <span className="mt-2 block text-[18px] leading-snug transition-transform duration-500 group-hover:-translate-x-1">{previous.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={`/projects/${next.slug}`} className="group text-right">
            <span className="block text-[13px] tracking-[0.14em] text-ink-3 uppercase">Next</span>
            <span className="mt-2 block text-[18px] leading-snug transition-transform duration-500 group-hover:translate-x-1">{next.title}</span>
          </Link>
        ) : null}
      </nav>
    </Container>
  );
}
