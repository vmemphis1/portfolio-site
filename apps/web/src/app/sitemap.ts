import type { MetadataRoute } from 'next';
import { config } from '@/lib/config';
import { getContent } from '@/lib/content';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { content } = await getContent();
  const pages = ['', '/projects', '/skills', '/stack', '/contact'].map((path) => ({
    url: `${config.siteUrl}${path}`,
    changeFrequency: 'monthly' as const,
    priority: path === '' ? 1 : 0.7,
  }));
  const projects = content.projects.map((p) => ({
    url: `${config.siteUrl}/projects/${p.slug}`,
    changeFrequency: 'monthly' as const,
    priority: p.featured ? 0.8 : 0.6,
  }));
  return [...pages, ...projects];
}
