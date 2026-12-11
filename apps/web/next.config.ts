import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const config: NextConfig = {
  // The shared content package is TypeScript source, so Next compiles it with the app.
  transpilePackages: ['@portfolio/content'],
  poweredByHeader: false,
  async redirects() {
    // The old Skills page now lives on the home page.
    return [{ source: '/skills', destination: '/#about', permanent: true }];
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default config;
