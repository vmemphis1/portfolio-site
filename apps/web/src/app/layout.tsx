import type { Metadata, Viewport } from 'next';
import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import { Newsreader } from 'next/font/google';
import type { ReactNode } from 'react';
import { profile, type ChatKnowledge } from '@portfolio/content';
import { RevealObserver } from '@/components/motion';
import { ChatProvider } from '@/components/portfolio-chat';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { themeScript } from '@/components/theme-toggle';
import { VisitorPassProvider } from '@/components/visitor-pass';
import { config } from '@/lib/config';
import { getContent } from '@/lib/content';
import { getGithubActivity } from '@/lib/github';
import './globals.css';

const newsreader = Newsreader({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['opsz'],
  display: 'swap',
  variable: '--font-newsreader',
});

export const metadata: Metadata = {
  metadataBase: new URL(config.siteUrl),
  title: { default: `${profile.name} · ${profile.role}`, template: `%s · ${profile.name}` },
  description: profile.intro,
  openGraph: { type: 'website', siteName: profile.name, title: `${profile.name} · ${profile.role}`, description: profile.intro, locale: 'en_AU' },
  twitter: { card: 'summary_large_image' },
  alternates: { canonical: '/', types: { 'text/plain': '/llms.txt' } },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f6f2' },
    { media: '(prefers-color-scheme: dark)', color: '#121110' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [{ content }, github] = await Promise.all([getContent(), getGithubActivity()]);
  // Strip media metadata from the chat payload to keep serialized layout props lean.
  const chatKnowledge: ChatKnowledge = {
    content: { ...content, projects: content.projects.map((project) => ({ ...project, media: [] })) },
    github: github.repos,
  };

  return (
    <html
      lang="en-AU"
      className={`${newsreader.variable} ${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded focus:bg-ink focus:px-3 focus:py-2 focus:text-page"
        >
          Skip to content
        </a>
        <VisitorPassProvider>
          <ChatProvider knowledge={chatKnowledge}>
            <SiteHeader />
            <main id="main" className="flex-1">
              {children}
            </main>
            <SiteFooter />
          </ChatProvider>
        </VisitorPassProvider>
        <RevealObserver />
      </body>
    </html>
  );
}
