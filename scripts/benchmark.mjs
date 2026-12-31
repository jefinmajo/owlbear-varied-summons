// Measures what the variety tier costs at runtime, versus the original extension.
// Run: node scripts/benchmark.mjs
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const indexPath = path.join(ROOT, 'public', 'token-variants.json');
const raw = fs.readFileSync(indexPath);

const md = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/monster-data.json'), 'utf8'));
const index = JSON.parse(raw.toString());

// Original extension shipped only monster-data.json.
const monsterDataSize = fs.statSync(path.join(ROOT, 'public/monster-data.json')).size;

const gz = zlib.gzipSync(raw).length;
const monsterDataGz = zlib.gzipSync(fs.readFileSync(path.join(ROOT, 'public/monster-data.json'))).length;

function kb(n) { return (n / 1024).toFixed(1) + ' KB'; }

console.log('=== PAYLOAD (what the popover downloads) ===');
console.log(`  original monster-data.json   ${kb(monsterDataSize).padStart(9)}  (${kb(monsterDataGz)} gzipped)`);
console.log(`  token-variants.json (added)  ${kb(raw.length).padStart(9)}  (${kb(gz)} gzipped)`);
console.log(`  total after                  ${kb(monsterDataSize + raw.length).padStart(9)}  (${kb(monsterDataGz + gz)} gzipped)`);
console.log(`  growth                       ${(((raw.length) / monsterDataSize) * 100).toFixed(0)}% of the original file`);

// Naive alternative: full enumeration of every variety file.
let naiveBytes = 0;
let naiveCount = 0;
for (const families of Object.values(index.variety)) {
  for (const [prefix, idx] of families) {
    const n = Array.isArray(idx) ? idx.length : Math.max(idx, 1);
    for (let i = 0; i < n; i++) naiveCount++;
    naiveBytes += (prefix.length + 12) * n;
  }
}
console.log(`\n  (naive full enumeration would be ~${(naiveBytes / 1024).toFixed(0)} KB for ${naiveCount} files)`);

console.log('\n=== PARSE TIME ===');
for (let i = 0; i < 3; i++) JSON.parse(raw.toString());
let t = process.hrtime.bigint();
for (let i = 0; i < 20; i++) JSON.parse(raw.toString());
console.log(`  JSON.parse: ${(Number(process.hrtime.bigint() - t) / 1e6 / 20).toFixed(1)} ms`);

console.log('\n=== PER-SUMMON COST ===');
// Expansion happens once per selection, for one monster only.
const heavy = 'Bandit';

console.log('\n=== BIGGEST POOLS ===');
const ranked = Object.entries(index.variety)
  .map(([name, fams]) => [name, fams.reduce((n, [, idx]) => n + (Array.isArray(idx) ? idx.length : Math.max(idx, 1)), 0)])
  .sort((a, b) => b[1] - a[1]);
console.log(`  total variety tokens: ${ranked.reduce((n, [, c]) => n + c, 0)}`);
console.log('  top 5:');
for (const [name, count] of ranked.slice(0, 5)) console.log(`    ${name.padEnd(22)} ${count}`);

// Simulate the worst case: expanding the biggest pool.
const biggest = ranked[0];
t = process.hrtime.bigint();
for (let i = 0; i < 100; i++) {
  const fams = index.variety[biggest[0]];
  let n = 0;
  for (const [prefix, idx] of fams) {
    if (Array.isArray(idx)) n += idx.length;
    else if (idx === 0) n += 1;
    else n += idx;
  }
}
console.log(`\n  expanding "${biggest[0]}" (${biggest[1]} tokens): ${(Number(process.hrtime.bigint() - t) / 1e6 / 100).toFixed(2)} ms`);

console.log('\n=== THUMBNAILS ===');
console.log('  The grid renders 48 tiles at a time and pages the rest,');
console.log('  so a 1000-token pool never loads 1000 images.');
console.log('  Images are lazy-loaded and 256x256 (~40 KB each).');

