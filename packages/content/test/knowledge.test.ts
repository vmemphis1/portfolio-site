import { describe, expect, it } from 'vitest';
import {
  answerLocally,
  buildSystemPrompt,
  localContent,
  providers,
  retrieveKnowledge,
  type ChatRepoActivity,
} from '../src';

const activity = (repo: string, commits: number, message: string): ChatRepoActivity => ({
  repo,
  url: `https://github.com/${repo}`,
  stars: 3,
  forks: 0,
  openIssues: 0,
  license: 'MIT',
  pushedAt: '2026-12-06T22:15:39Z',
  commits,
  latestCommit: { sha: 'bd29bf1', message, date: '2026-12-07T08:15:36+10:00' },
});

const github = {
  'vmemphis1/kindred': activity('vmemphis1/kindred', 42, 'Polish navigation and interaction animations'),
  'vmemphis1/carrybot': activity('vmemphis1/carrybot', 17, 'Tighten the slippage model'),
};

const ask = (question: string) =>
  answerLocally({ content: localContent, github, messages: [{ role: 'user', content: question }] });

describe('retrieveKnowledge', () => {
  it('matches projects via natural aliases and boosts the current project page', () => {
    const byAlias = retrieveKnowledge({
      content: localContent,
      messages: [{ role: 'user', content: 'What did the HAR-X volatility study find?' }],
    });
    expect(byAlias.hasProjectMatch).toBe(true);
    expect(byAlias.projects[0]?.slug).toBe('transformer-volatility-forecasting');

    const byPath = retrieveKnowledge({
      content: localContent,
      currentPath: '/projects/carrybot',
      messages: [{ role: 'user', content: 'What were the takeaways from this project?' }],
    });
    expect(byPath.currentProject?.slug).toBe('carrybot');
    expect(byPath.projects[0]?.slug).toBe('carrybot');
  });

  it('includes stack details when asked about hosting or free tiers', () => {
    const result = retrieveKnowledge({
      content: localContent,
      messages: [{ role: 'user', content: 'Why did Vahid pick AWS Lambda for the contact form?' }],
    });
    expect(result.includeStack).toBe(true);
  });

  it('includes stack details on the multi-cloud portfolio page, which explains the stack', () => {
    const onPage = retrieveKnowledge({
      content: localContent,
      currentPath: '/projects/multi-cloud-portfolio',
      messages: [{ role: 'user', content: 'What was learned here?' }],
    });
    expect(onPage.includeStack).toBe(true);

    const elsewhere = retrieveKnowledge({
      content: localContent,
      currentPath: '/projects/kindred',
      messages: [{ role: 'user', content: 'What was learned here?' }],
    });
    expect(elsewhere.includeStack).toBe(false);
  });
});

describe('buildSystemPrompt', () => {
  it('always includes profile, skills and every project index while keeping prompts compact', () => {
    const prompt = buildSystemPrompt({
      content: localContent,
      providers,
      messages: [{ role: 'user', content: 'Tell me about Kindred' }],
    });
    expect(prompt).toContain('Vahid Teunisse');
    expect(prompt).toContain('Brisbane, Australia');
    for (const project of localContent.projects) {
      expect(prompt).toContain(`/projects/${project.slug}`);
    }
    expect(prompt).toContain('### Kindred (/projects/kindred)');
    expect(prompt).not.toContain('## Platform Details & Free Limits');
    // Stays comfortably within a small neuron budget (~2.5k-4k tokens max).
    expect(prompt.length).toBeLessThan(18_000);
  });

  it('adds full platform details when asked about the stack', () => {
    const prompt = buildSystemPrompt({
      content: localContent,
      providers,
      messages: [{ role: 'user', content: 'How does Cloudflare free tier work here?' }],
    });
    expect(prompt).toContain('## Platform Details & Free Limits');
    expect(prompt).toContain('10,000 neurons a day');
  });
});

describe('answerLocally', () => {
  it('answers profile, project, skill and stack questions accurately from site content', () => {
    const who = answerLocally({
      content: localContent,
      messages: [{ role: 'user', content: 'Who is Vahid and where is he based?' }],
    });
    expect(who).toContain('Vahid Teunisse');
    expect(who).toContain('Brisbane, Australia');
    expect(who).toContain(localContent.profile.education!);

    const project = answerLocally({
      content: localContent,
      messages: [{ role: 'user', content: 'What were the takeaways from the volatility forecasting study?' }],
    });
    expect(project).toContain('HAR-X');
    expect(project).toContain('/projects/transformer-volatility-forecasting');

    const python = answerLocally({
      content: localContent,
      messages: [{ role: 'user', content: 'Does Vahid have experience with Python?' }],
    });
    expect(python).toContain('Python');
    expect(python).toContain('/projects/');

    const unknown = answerLocally({
      content: localContent,
      messages: [{ role: 'user', content: 'Does Vahid know Rust?' }],
    });
    expect(unknown).toContain('does not mention');
    expect(unknown).toContain('/contact');

    const offTopic = answerLocally({
      content: localContent,
      messages: [{ role: 'user', content: 'What is the capital of Mars?' }],
    });
    expect(offTopic).toContain('couldn’t find information');
  });

  it('answers GitHub questions about a named project from its activity instead of the contact reply', () => {
    const commits = ask('How many commits does Kindred have on GitHub?');
    expect(commits).toContain('42 commits');
    expect(commits).toContain('https://github.com/vmemphis1/kindred');
    expect(commits).not.toContain('/contact');

    // "message" used to send this to the contact reply as well.
    const latest = ask('What was the latest commit message for carrybot?');
    expect(latest).toContain('Tighten the slippage model');
    expect(latest).not.toContain('/contact');
  });

  it('still gives contact details for a plain request to get in touch', () => {
    expect(ask('How can I contact Vahid about Kindred?')).toContain('[Contact](/contact)');
    expect(ask('Can I hire Vahid to build something like carrybot?')).toContain('[Contact](/contact)');

    const profileLink = ask('Where can I find Vahid on GitHub?');
    expect(profileLink).toContain('[Contact](/contact)');
    expect(profileLink).toContain('https://github.com/');
  });

  it('links the repository or says there is none when a project has no activity data', () => {
    const noData = answerLocally({
      content: localContent,
      messages: [{ role: 'user', content: 'Is Kindred on GitHub?' }],
    });
    expect(noData).toContain('[GitHub](https://github.com/vmemphis1/kindred)');

    expect(ask('Is the life story collection on GitHub?')).toContain(
      'This site does not list a public repository for Life story collection.',
    );
  });
});
