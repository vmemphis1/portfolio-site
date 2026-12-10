import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // The Workers runtime provides this module. Under Node, tests use a small stand-in.
    alias: { 'cloudflare:workers': fileURLToPath(new URL('./test/cloudflare-workers.ts', import.meta.url)) },
  },
  test: {
    include: ['test/**/*.test.ts'],
    // The Durable Object tests run real SQL on Node's built-in SQLite, which still prints an experimental warning.
    execArgv: ['--disable-warning=ExperimentalWarning'],
  },
});
