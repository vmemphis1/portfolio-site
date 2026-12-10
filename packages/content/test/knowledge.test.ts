import { describe, expect, it } from 'vitest';
import { answerLocally, buildSystemPrompt, localContent, providers, retrieveKnowledge } from '../src';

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
    expect(who).toContain('The University of Queensland');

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
});
