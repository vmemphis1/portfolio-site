import type { Project } from '@portfolio/content';
import type { WorkItem } from '@/components/work-list';
import { mediaUrl } from './media';

export const toWorkItem = (project: Project): WorkItem => {
  const image = project.media[0];
  return {
    slug: project.slug,
    title: project.title,
    tagline: project.tagline,
    year: project.year,
    image: image ? { src: mediaUrl(image.src), alt: image.alt } : null,
  };
};

/** Splits "Lead sentence. The rest." so the lead can be set in bold. */
export function splitLead(text: string): [string, string] {
  const match = text.match(/^(.+?[.:])\s+(.+)$/s);
  return match ? [match[1]!, match[2]!] : [text, ''];
}

/** "Series" becomes "series", while "CPU limit" keeps its capitals. */
export const softLabel = (label: string): string =>
  /^[A-Z][a-z]/.test(label) ? label[0]!.toLowerCase() + label.slice(1) : label;
