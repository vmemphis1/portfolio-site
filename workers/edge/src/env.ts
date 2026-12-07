export interface Env {
  CACHE: KVNamespace;
  MEDIA: R2Bucket;
  ALLOWED_ORIGINS?: string;
  SITE_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_KEY?: string;
  GITHUB_TOKEN?: string;
  REVALIDATE_SECRET?: string;
}
