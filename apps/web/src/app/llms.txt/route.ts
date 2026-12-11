import { repoUrl } from '@portfolio/content';
import { config } from '@/lib/config';
import { getContent } from '@/lib/content';

export const revalidate = 3600;

/** A plain-text summary of the whole site for AI agents, following the llms.txt convention. */
export async function GET() {
  const { content } = await getContent();
  const { profile, projects } = content;
  const lines: string[] = [
    `# ${profile.name}`,
    '',
    `> ${profile.role} in ${profile.location}. ${profile.headline.join(' ')}`,
    '',
    ...profile.about.flatMap((p) => [p, '']),
    '## Work',
    '',
  ];
  for (const project of projects) {
    const code = repoUrl(project);
    lines.push(
      `### ${project.title} (${project.year})`,
      '',
      `${config.siteUrl}/projects/${project.slug}`,
      '',
      project.tagline,
      '',
      ...project.summary.flatMap((p) => [p, '']),
      ...(project.highlights.length ? [project.highlights.map((h) => `${h.label}: ${h.value}`).join('. ') + '.', ''] : []),
      'Findings:',
      ...project.takeaways.map((t) => `- ${t}`),
      '',
      `Built with: ${project.tech.join(', ')}.`,
      ...(code ? [`Code: ${code}`] : []),
      ...(project.demoUrl ? [`Live: ${project.demoUrl}`] : []),
      '',
    );
  }
  lines.push('## Links', '', ...profile.links.map((l) => `- ${l.label}: ${l.href}`), `- Contact: ${config.siteUrl}/contact`, `- How this site runs: ${config.siteUrl}/stack`, '');
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
