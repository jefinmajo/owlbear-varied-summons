// Spot-checks real TooManyTokens URLs built the same way the app builds them.
// Run: node scripts/check-variety-urls.mjs [perMonster]
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/token-variants.json'), 'utf8'));
const BASE = 'https://raw.githubusercontent.com/IsThisMyRealName/too-many-tokens-dnd/main';

const perMonster = Number(process.argv[2] || 2);

function expand(monster) {
  const fams = index.variety[monster] || [];
  const out = [];
  for (const [prefix, indices] of fams) {
    if (Array.isArray(indices)) for (const i of indices) out.push(`${prefix} (${i})`);
    else if (indices === 0) out.push(prefix);
    else for (let i = 1; i <= indices; i++) out.push(`${prefix} (${i})`);
  }
  return out;
}

const monsters = Object.keys(index.variety);
const urls = [];
for (const monster of monsters) {
  const names = expand(monster);
  // first and last from each monster catches off-by-one on the count
  const picks = [names[0], names[names.length - 1]].slice(0, perMonster);
  for (const name of picks) {
    urls.push(`${BASE}/${encodeURIComponent(monster)}/${encodeURIComponent(name)}.webp`);
  }
}

console.log(`checking ${urls.length} variety URLs across ${monsters.length} monsters...`);

let bad = 0;
let done = 0;
const queue = [...urls];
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
      console.log(`  ERR ${err.message} ${url}`);
      bad++;
    }
    done++;
    if (done % 100 === 0) console.log(`  ...${done}/${urls.length} (${bad} bad)`);
  }
}
await Promise.all(Array.from({ length: 10 }, worker));
console.log(bad === 0 ? `\nAll ${urls.length} variety URLs resolve.` : `\n${bad} broken of ${urls.length}.`);
process.exit(bad === 0 ? 0 : 1);
