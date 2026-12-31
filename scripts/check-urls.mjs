// Verifies that every token URL in the variant index actually resolves.
// Run: node scripts/check-urls.mjs [sampleSize]
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/token-variants.json'), 'utf8'));

const sampleArg = Number(process.argv[2] || 0);
const urls = [];
const seen = new Set();
for (const entries of Object.values(index.monsters)) {
  for (const e of entries) {
    const url = `https://raw.githubusercontent.com/5etools-mirror-2/5etools-img/refs/heads/main/bestiary/tokens/${e.source}/${encodeURIComponent(e.name.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))}.webp`;
    if (seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
  }
}

const targets = sampleArg > 0
  ? Array.from({ length: sampleArg }, () => urls[Math.floor(Math.random() * urls.length)])
  : urls;

console.log(`checking ${targets.length} of ${urls.length} distinct token URLs...`);

let bad = 0;
let done = 0;
const queue = [...targets];

async function worker() {
  while (queue.length) {
    const url = queue.shift();
    try {
      const res = await fetch(url, { method: 'HEAD' });
      if (!res.ok) {
        console.log(`  MISS ${res.status} ${url}`);
        bad++;
      }
    } catch (err) {
      console.log(`  ERR  ${err.message} ${url}`);
      bad++;
    }
    done++;
    if (done % 100 === 0) console.log(`  ...${done}/${targets.length} (${bad} bad)`);
  }
}

await Promise.all(Array.from({ length: 12 }, worker));
console.log(bad === 0 ? `\nAll ${targets.length} URLs resolve.` : `\n${bad} broken URL(s).`);
process.exit(bad === 0 ? 0 : 1);
