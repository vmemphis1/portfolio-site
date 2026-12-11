import type { Profile } from './types';

export const profile: Profile = {
  name: 'Vahid Teunisse',
  role: 'Software developer',
  location: 'Brisbane, Australia',
  education: 'BE (Hons I) Software Engineering & BCom Finance',
  headline: ['Full-stack software engineer', 'building solutions to complex problems in AI and finance.'],
  intro:
    'Brisbane-based engineer working across full-stack software, machine learning, and finance-focused on turning complex problems into fast, reliable products.',
  about: [
    'I studied Software Engineering (First Class Honours) and Finance at the University of Queensland. Most of my work sits where software engineering, applied AI, and data meet – from backend pipelines and PyTorch models to clean web interfaces.', 'I prefer shipping real systems over side decks: writing solid Python and TypeScript, wirign up PostgreSQL, AWS, and Cloudflare, and sweating the details that make software feel effortless.'
  ],
  stack: ['Python', 'TypeScript', 'SQL', 'PyTorch', 'React and Next.js', 'Cloudflare', 'AWS', 'PostgreSQL'],
  links: [{ label: 'GitHub', href: 'https://github.com/vmemphis1' }],
};
