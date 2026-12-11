import type { Profile } from './types';

export const profile: Profile = {
  name: 'Vahid Teunisse',
  role: 'Software developer',
  location: 'Brisbane, Australia',
  education: 'The University of Queensland',
  headline: ['I build data tools for finance and research.', 'Forecasting studies, trading simulations and web apps.'],
  intro:
    'I build data tools for finance and research, from forecasting studies and trading simulations to web apps that run on serverless platforms.',
  about: [
    'My projects start with a question and end with evidence. I write the tests that prove a model cannot see the future, keep an untouched hold-out until the end, and report the result even when the simple baseline wins.',
    'On the web side I ship small, fast apps on serverless platforms and keep them inside free tiers. This site is an example: each part runs on the platform that suits it best.',
  ],
  stack: ['Python', 'TypeScript', 'SQL', 'PyTorch', 'React and Next.js', 'Cloudflare', 'AWS', 'PostgreSQL'],
  links: [{ label: 'GitHub', href: 'https://github.com/vmemphis1' }],
};
