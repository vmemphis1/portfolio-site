import type { Skill, SkillCategory } from './types';

export const skillCategories: SkillCategory[] = [
  'Languages',
  'Data and machine learning',
  'Web and APIs',
  'Cloud and delivery',
  'Engineering practice',
  'Domain knowledge',
];

export const skills: Skill[] = [
  { id: 'python', name: 'Python', category: 'Languages' },
  { id: 'typescript', name: 'TypeScript', category: 'Languages' },
  { id: 'javascript', name: 'JavaScript', category: 'Languages' },
  { id: 'sql', name: 'SQL', category: 'Languages' },
  { id: 'sparql', name: 'SPARQL and RDF', category: 'Languages' },

  { id: 'deep-learning', name: 'Deep learning with PyTorch', category: 'Data and machine learning' },
  { id: 'statistics', name: 'Statistics and econometrics', category: 'Data and machine learning' },
  { id: 'data-pipelines', name: 'Data pipelines', category: 'Data and machine learning' },
  { id: 'data-visualisation', name: 'Data visualisation', category: 'Data and machine learning' },
  { id: 'evaluation', name: 'Backtesting and model evaluation', category: 'Data and machine learning' },

  { id: 'react', name: 'React and Next.js', category: 'Web and APIs' },
  { id: 'frontend', name: 'Front-end engineering', category: 'Web and APIs' },
  { id: 'api-design', name: 'API design', category: 'Web and APIs' },
  { id: 'realtime', name: 'Real-time data and WebSockets', category: 'Web and APIs' },
  { id: 'auth', name: 'Authentication', category: 'Web and APIs' },

  { id: 'cloudflare', name: 'Cloudflare Workers, D1, KV and R2', category: 'Cloud and delivery' },
  { id: 'aws', name: 'AWS serverless', category: 'Cloud and delivery' },
  { id: 'postgres', name: 'PostgreSQL and Supabase', category: 'Cloud and delivery' },
  { id: 'iac', name: 'Infrastructure as code', category: 'Cloud and delivery' },
  { id: 'ci', name: 'CI with GitHub Actions', category: 'Cloud and delivery' },
  { id: 'packaging', name: 'Python packaging and CLIs', category: 'Cloud and delivery' },

  { id: 'testing', name: 'Automated testing', category: 'Engineering practice' },
  { id: 'reproducibility', name: 'Reproducible research', category: 'Engineering practice' },
  { id: 'security', name: 'Security by design', category: 'Engineering practice' },
  { id: 'cost-control', name: 'Cloud cost control', category: 'Engineering practice' },

  { id: 'quant-finance', name: 'Quantitative finance', category: 'Domain knowledge' },
  { id: 'property-markets', name: 'Property market analysis', category: 'Domain knowledge' },
  { id: 'knowledge-graphs', name: 'Ontologies and knowledge graphs', category: 'Domain knowledge' },
];
