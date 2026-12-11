/** The four platforms this site runs on, plus "local" for projects that run on the owner's machine. */
export type ProviderId = 'vercel' | 'supabase' | 'cloudflare' | 'aws';
export type HostId = ProviderId | 'local';

export type ProjectStatus = 'live' | 'active' | 'complete';

export type SkillCategory =
  | 'Languages'
  | 'Data and machine learning'
  | 'Web and APIs'
  | 'Cloud and delivery'
  | 'Engineering practice'
  | 'Domain knowledge';

export interface Skill {
  id: string;
  name: string;
  category: SkillCategory;
}

/** A skill as it was developed in one project, with a sentence of evidence an employer can check. */
export interface ProjectSkill {
  skillId: string;
  evidence: string;
}

export interface Highlight {
  label: string;
  value: string;
}

export interface MediaItem {
  /** Path relative to the media root, for example "kindred/discover.webp". */
  src: string;
  alt: string;
  /** A short caption, shown under the project's main figure. */
  caption?: string;
  width: number;
  height: number;
}

export interface Hosting {
  /** Where the demo or the project itself runs. */
  host: HostId;
  /** Why that host suits this workload. */
  rationale: string;
  /** For projects that run locally: the platform that would suit a hosted version, and why. */
  suggested?: { host: ProviderId; rationale: string };
}

export interface Project {
  slug: string;
  title: string;
  tagline: string;
  /** One or more paragraphs. */
  summary: string[];
  category: string;
  status: ProjectStatus;
  year: number;
  repo: { owner: string; name: string } | null;
  demoUrl: string | null;
  hosting: Hosting;
  highlights: Highlight[];
  tech: string[];
  learningObjectives: string[];
  skills: ProjectSkill[];
  takeaways: string[];
  media: MediaItem[];
  featured: boolean;
  sortOrder: number;
}

export interface ProfileLink {
  label: string;
  href: string;
}

export interface Profile {
  name: string;
  role: string;
  location: string;
  education: string | null;
  /** The home page headline, in two tones: the statement, then what it covers. */
  headline: [string, string];
  intro: string;
  about: string[];
  /** The one-line stack list on the home page. */
  stack: string[];
  links: ProfileLink[];
}

export interface ProviderProfile {
  id: ProviderId;
  name: string;
  /** What this site uses the provider for. */
  role: string;
  services: string[];
  strengths: string[];
  weaknesses: string[];
  /** What happens when the free allowance runs out. */
  atTheLimit: string;
  /** The free allowances that matter for this site, and this site's expected use of each. */
  limits: FreeTierLimit[];
  region: string;
  docsUrl: string;
}

export interface FreeTierLimit {
  resource: string;
  allowance: string;
  expectedUse: string;
}

export interface Content {
  profile: Profile;
  skills: Skill[];
  projects: Project[];
}
