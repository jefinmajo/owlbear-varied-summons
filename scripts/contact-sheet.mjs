// Renders a contact sheet of every token for a given monster, so the art can be
// eyeballed without opening Owlbear.
// Usage: node scripts/contact-sheet.mjs "Guard" "Commoner" ...
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/token-variants.json'), 'utf8'));
const BASE = 'https://raw.githubusercontent.com/5etools-mirror-2/5etools-img/refs/heads/main/bestiary/tokens';

const monsters = process.argv.slice(2);
if (monsters.length === 0) {
  console.error('pass at least one monster name');
  process.exit(1);
}

const rows = [];
// Upstream names are third-party data; escape before they land in HTML.
const esc = s => String(s).replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

for (const monster of monsters) {
  const entries = idx.monsters[monster] || [{ source: idx.books ? 'MM' : 'MM', name: monster }];
  const cells = entries.map(e => {
    const url = `${BASE}/${encodeURIComponent(e.source)}/${encodeURIComponent(e.name.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))}.webp`;
    return `<figure>
      <img src="${esc(url)}" alt="${esc(e.name)}">
      <figcaption><strong>${esc(e.source)}</strong><br>${esc(e.name)}</figcaption>
    </figure>`;
  }).join('\n');
  rows.push(`<section><h2>${esc(monster)} <span>(${entries.length} token${entries.length === 1 ? '' : 's'})</span></h2><div class="row">${cells}</div></section>`);
}

const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Token contact sheet</title>
<style>
  body { background:#161616; color:#eee; font:13px Arial, sans-serif; padding:16px; }
  h2 { font-size:15px; margin:18px 0 8px; border-bottom:1px solid #333; padding-bottom:4px; }
  h2 span { color:#888; font-weight:normal; }
  .row { display:flex; flex-wrap:wrap; gap:12px; }
  figure { margin:0; width:140px; text-align:center; }
  img { width:140px; height:140px; border-radius:50%; border:2px solid #a53; background:#222; }
  figcaption { font-size:11px; color:#bbb; margin-top:4px; line-height:1.25; }
  figcaption strong { color:#e90; }
</style></head>
<body>${rows.join('\n')}</body></html>`;

const out = path.join(ROOT, '.cache', 'contact-sheet.html');
fs.writeFileSync(out, html);
console.log(`wrote ${path.relative(ROOT, out)}`);
