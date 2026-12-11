'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowUpRight } from './icons';

export type InlineToken =
  | { kind: 'text'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'code'; value: string }
  | { kind: 'link'; label: string; href: string; internal: boolean };

/** Allows only relative internal site paths ("/...") and https:// URLs. */
export function classifyHref(raw: string): { safe: true; href: string; internal: boolean } | { safe: false } {
  const href = raw.trim();
  if (href.startsWith('/') && !href.startsWith('//')) {
    return { safe: true, href, internal: true };
  }
  if (/^https:\/\/[^\s]+$/i.test(href)) {
    return { safe: true, href, internal: false };
  }
  return { safe: false };
}

/** Parses inline bold, inline code, and markdown links without HTML injection. */
export function parseInlineTokens(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern = /(\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\))/g;
  let cursor = 0;

  for (const match of input.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      tokens.push({ kind: 'text', value: input.slice(cursor, start) });
    }
    if (match[2] !== undefined) {
      tokens.push({ kind: 'bold', value: match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ kind: 'code', value: match[3] });
    } else if (match[4] !== undefined && match[5] !== undefined) {
      const checked = classifyHref(match[5]);
      if (checked.safe) {
        tokens.push({ kind: 'link', label: match[4], href: checked.href, internal: checked.internal });
      } else {
        tokens.push({ kind: 'text', value: match[4] });
      }
    }
    cursor = start + match[0].length;
  }

  if (cursor < input.length) {
    tokens.push({ kind: 'text', value: input.slice(cursor) });
  }
  return tokens;
}

function renderInline(text: string, onNavigate?: () => void): ReactNode[] {
  return parseInlineTokens(text).map((token, idx) => {
    if (token.kind === 'bold') {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {renderInline(token.value, onNavigate)}
        </strong>
      );
    }
    if (token.kind === 'code') {
      return (
        <code key={idx} className="rounded bg-sunken px-1.5 py-0.5 font-mono text-[12.5px] text-ink">
          {token.value}
        </code>
      );
    }
    if (token.kind === 'link') {
      if (token.internal) {
        return (
          <Link
            key={idx}
            href={token.href}
            onClick={onNavigate}
            className="font-medium text-ink underline decoration-line-strong hover:decoration-ink"
          >
            {token.label}
          </Link>
        );
      }
      return (
        <a
          key={idx}
          href={token.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 font-medium text-ink underline decoration-line-strong hover:decoration-ink"
        >
          {token.label}
          <ArrowUpRight size={12} className="shrink-0" />
        </a>
      );
    }
    return <span key={idx}>{token.value}</span>;
  });
}

type Block =
  | { kind: 'paragraph'; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; items: string[] };

function parseBlocks(markdown: string): Block[] {
  const blocks: Block[] = [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]?.trim() ?? '';
    if (!line) {
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push({ kind: 'ul', items });
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({ kind: 'ol', items });
      continue;
    }

    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !/^[-*•]\s+/.test((lines[i] ?? '').trim()) &&
      !/^\d+\.\s+/.test((lines[i] ?? '').trim())
    ) {
      // Strip leading markdown heading markers so headings render cleanly inside compact bubbles.
      paragraphLines.push((lines[i] ?? '').trim().replace(/^#{1,4}\s+/, ''));
      i += 1;
    }
    if (paragraphLines.length > 0) {
      blocks.push({ kind: 'paragraph', text: paragraphLines.join(' ') });
    }
  }

  return blocks;
}

export function ChatMarkdown({ content, onNavigate }: { content: string; onNavigate?: () => void }) {
  const blocks = parseBlocks(content);
  return (
    <div className="space-y-3 text-[16.5px] leading-relaxed text-pretty">
      {blocks.map((block, index) => {
        if (block.kind === 'ul') {
          return (
            <ul key={index} className="list-dash space-y-1.5 text-ink-2">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInline(item, onNavigate)}</li>
              ))}
            </ul>
          );
        }
        if (block.kind === 'ol') {
          return (
            <ol key={index} className="list-decimal space-y-1.5 pl-4 text-ink-2">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInline(item, onNavigate)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={index} className="text-ink-2">
            {renderInline(block.text, onNavigate)}
          </p>
        );
      })}
    </div>
  );
}
