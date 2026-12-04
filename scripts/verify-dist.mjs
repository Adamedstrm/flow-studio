// Checks that dist/ is a deployable production build for GitHub Pages:
// index.html must load compiled, hashed assets under the base path (never the
// /src/main.tsx development entry), and every referenced asset must exist.
//
// Usage: node scripts/verify-dist.mjs [base]   (default: BASE_PATH or /flow-studio/)
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] || process.env.BASE_PATH || '/flow-studio/';
const dist = 'dist';
const indexPath = join(dist, 'index.html');
const problems = [];

if (!existsSync(indexPath)) {
  console.error(`✗ ${indexPath} not found. Run "npm run build" first.`);
  process.exit(1);
}

const html = readFileSync(indexPath, 'utf8');

if (/\/src\/|main\.tsx/.test(html)) {
  problems.push('index.html still references source files (/src/main.tsx): this is not a production build');
}

const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
const assets = refs.filter((r) => /\.(js|css)$/.test(r));
const scripts = assets.filter((r) => r.endsWith('.js'));
const styles = assets.filter((r) => r.endsWith('.css'));

if (scripts.length === 0) problems.push('index.html loads no compiled JavaScript');
if (styles.length === 0) problems.push('index.html loads no compiled CSS');

for (const ref of assets) {
  if (!ref.startsWith(`${base}assets/`)) {
    problems.push(`${ref} is not under ${base}assets/ (wrong Vite base path?)`);
    continue;
  }
  const file = join(dist, ref.slice(base.length));
  if (!existsSync(file)) problems.push(`${ref} is referenced but ${file} does not exist`);
}

if (problems.length) {
  console.error(`✗ dist/ is not ready for ${base}:`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}

console.log(`✓ dist/ is a production build for ${base}: ${scripts.length} script(s), ${styles.length} stylesheet(s), all present`);
