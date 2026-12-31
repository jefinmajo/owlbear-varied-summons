// Generates dist/manifest.json with fully qualified asset URLs.
//
// Owlbear resolves manifest paths inconsistently, and a root-absolute
// '/index.html' breaks under subpath hosting (GitHub Pages project sites).
// Baking the deployment URL into the manifest at build time works for both a
// domain root and a subpath, without guessing how Owlbear resolves things.
//
// public/manifest.json stays relative so local dev works with no extra step.
//
// Usage (run after `npm run build`):
//   node scripts/write-manifest.mjs https://user.github.io/repo
//   node scripts/write-manifest.mjs https://my-ext.pages.dev
//   node scripts/write-manifest.mjs            (no base -> keep relative)

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE = path.join(ROOT, 'public', 'manifest.json');
const OUT = path.join(ROOT, 'dist', 'manifest.json');

const base = (process.argv[2] || '').replace(/\/+$/, '');

if (!fs.existsSync(path.join(ROOT, 'dist'))) {
  console.error('dist/ not found - run `npm run build` first.');
  process.exit(1);
}

const template = JSON.parse(fs.readFileSync(TEMPLATE, 'utf8'));

function resolveAsset(value) {
  if (!value) return value;
  if (/^https?:\/\//i.test(value)) return value;
  const clean = value.replace(/^\//, '');
  return base ? `${base}/${clean}` : clean;
}

const out = { ...template };
out.background_url = resolveAsset(template.background_url);
out.icon = resolveAsset(template.icon);

fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');

console.log(`wrote ${path.relative(ROOT, OUT)}`);
console.log(`  background_url: ${out.background_url}`);
console.log(`  icon:           ${out.icon}`);
