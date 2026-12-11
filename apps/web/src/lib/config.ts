/**
 * Runtime configuration. Every value is optional: without them the site uses bundled content,
 * local screenshots and a GitHub snapshot. NEXT_PUBLIC_ values are written out in full so that
 * Next.js can inline them into the browser bundle.
 */
const trimSlash = (value: string | undefined): string | null => {
  const v = value?.trim();
  return v ? v.replace(/\/+$/, '') : null;
};

export const config = {
  siteUrl: trimSlash(process.env.NEXT_PUBLIC_SITE_URL) ?? 'http://localhost:3000',
  supabaseUrl: trimSlash(process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabaseKey: process.env.NEXT_PUBLIC_SUPABASE_KEY?.trim() || null,
  supabaseRegion: process.env.NEXT_PUBLIC_SUPABASE_REGION?.trim() || 'ap-southeast-2',
  edgeUrl: trimSlash(process.env.NEXT_PUBLIC_EDGE_URL),
  mediaUrl: trimSlash(process.env.NEXT_PUBLIC_MEDIA_URL) ?? '/media',
  contactUrl: trimSlash(process.env.NEXT_PUBLIC_CONTACT_URL),
  turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || null,
} as const;

/** The one-per-visit Turnstile check needs both the Worker and a site key. The chat and contact form rely on it. */
export const passEnabled = Boolean(config.edgeUrl && config.turnstileSiteKey);

/** How long statically generated pages and cached fetches stay fresh before Next.js regenerates them. */
export const REVALIDATE_SECONDS = 3600;
