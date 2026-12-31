// Guards against root-absolute asset paths, which work at a domain root but
// 404 under a subpath deployment (GitHub Pages project sites).
//
// This exact bug shipped once: the manifest used '/index.html' and the tool
// icons used '/dice.svg'. Owlbear loaded the manifest, then failed to fetch the
// background page, so the extension appeared to install but never registered its
// tool or sidebar icon.
//
// Run: node scripts/test-asset-paths.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

let failures = 0;
function check(label, cond, detail = '') {
  if (cond) console.log(`  PASS  ${label}`);
  else { console.log(`  FAIL  ${label} ${detail}`); failures++; }
}

console.log('\n== source: no root-absolute asset references ==');
{
  const main = read('src/main.js');
  // Icons and popover urls must go through assetUrl().
  const badIcons = [...main.matchAll(/icon:\s*'(\/[^']*)'/g)].map(m => m[1]);
  const badUrls = [...main.matchAll(/url:\s*'(\/[^']*)'/g)].map(m => m[1]);
  check('no absolute icon paths in main.js', badIcons.length === 0, `(${badIcons.join(', ')})`);
  check('no absolute popover url in main.js', badUrls.length === 0, `(${badUrls.join(', ')})`);

  // assetUrl must be imported and used for each icon.
  check('assetUrl imported', /import \{ assetUrl \}/.test(main));
  const uses = (main.match(/assetUrl\(/g) || []).length;
  check(`assetUrl used for all 5 references (${uses})`, uses >= 5);
}

console.log('\n== source: data fetches resolve relative to the page ==');
{
  const variants = read('src/place-monsters/variants.js');
  const monsterData = read('src/choose-monster/monster-data.js');
  check('token-variants fetch uses document.baseURI',
    /document\.baseURI/.test(variants));
  check('monster-data fetch uses document.baseURI',
    /document\.baseURI/.test(monsterData));
}

console.log('\n== manifest template: relative, not root-absolute ==');
{
  const manifest = JSON.parse(read('public/manifest.json'));
  for (const field of ['icon', 'background_url']) {
    const value = manifest[field];
    if (!value) continue;
    check(`${field} is not root-absolute (${value})`, !value.startsWith('/'),
      '(leading / breaks subpath hosting)');
  }
}

console.log('\n== vite: relative asset base ==');
{
  const vite = read('vite.config.js');
  check("vite base is './'", /base:\s*'\.\/'/.test(vite));
}

console.log('\n== deploy script produces absolute urls ==');
{
  const script = read('scripts/write-manifest.mjs');
  check('write-manifest exists and takes a base', /process\.argv\[2\]/.test(script));
  check('write-manifest writes to dist', /dist',\s*'manifest\.json'/.test(script)
    || /'dist',\s*'manifest\.json'/.test(script));
}

console.log(failures === 0 ? '\nAsset paths are deployment-safe.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
