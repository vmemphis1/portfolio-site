// Uploads every screenshot in apps/web/public/media to the R2 bucket, keeping the same paths.
// Run after the first deploy: npm run upload-media -w @portfolio/edge
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const bucket = process.env.MEDIA_BUCKET ?? 'portfolio-media';
const root = fileURLToPath(new URL('../../../apps/web/public/media/', import.meta.url));
const types = {
  avif: 'image/avif',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  mp4: 'video/mp4',
  png: 'image/png',
  svg: 'image/svg+xml',
  webm: 'video/webm',
  webp: 'image/webp',
};

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}

let uploaded = 0;
for (const file of walk(root)) {
  const key = relative(root, file).split(sep).join('/');
  const type = types[key.split('.').pop()?.toLowerCase() ?? ''];
  if (!type) {
    console.log(`Skipping ${key}, unknown file type`);
    continue;
  }
  console.log(`Uploading ${key}`);
  execFileSync(
    'npx',
    ['wrangler', 'r2', 'object', 'put', `${bucket}/${key}`, '--file', file, '--content-type', type, '--cache-control', 'public, max-age=604800', '--remote'],
    { stdio: 'inherit' },
  );
  uploaded += 1;
}
console.log(`Uploaded ${uploaded} files to ${bucket}.`);
