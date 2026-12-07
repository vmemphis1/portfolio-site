import { config } from './config';

/** Screenshots live in R2 behind the Cloudflare Worker in production, and in /public/media locally. */
export const mediaUrl = (src: string): string => `${config.mediaUrl}/${src.replace(/^\/+/, '')}`;
