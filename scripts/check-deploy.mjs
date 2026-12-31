// Verifies that every asset the extension hands to Owlbear resolves at the
// deployment base, and that no root-absolute asset paths survive the build.
//
// This targets the bug where the extension "installed" but showed no sidebar
// icon: the manifest and tool icons used root-absolute paths ('/dice.svg'),
// which 404 under a subpath deployment, so Owlbear could not render the tool.
//
// Rather than booting the bundled SDK in a browser (which needs a real Owlbear
// host), this inspects the built output and HEAD-checks the asset URLs.
//
// Usage: node scripts/check-deploy.mjs [baseUrl]
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const BASE = (process.argv[2] || '').replace(/\/+$/, '');

if (!fs.existsSync(DIST)) {
  console.error('dist/ not found - run `npm run build` first.');
  process.exit(1);
}

let bad = 0;
const check = (label, cond, detail = '') => {
  if (cond) console.log(`  PASS  ${label}`);
  else { console.log(`  FAIL  ${label} ${detail}`); bad++; }
};

console.log(`deployment base: ${BASE || '(none - local)'}`);

console.log('\n== manifest ==');
const manifest = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
for (const field of ['background_url', 'icon']) {
  const value = manifest[field];
  if (!value) continue;
  check(`${field} is not root-absolute (${value})`, !value.startsWith('/'),
    '(leading / 404s under a subpath)');
}

console.log('\n== built entry pages use relative asset paths ==');
for (const page of ['index.html', 'choose-monster.html']) {
  const html = fs.readFileSync(path.join(DIST, page), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]);
  const absolute = refs.filter(r => r.startsWith('/'));
  check(`${page} has no root-absolute refs`, absolute.length === 0, `(${absolute.join(', ')})`);
}

console.log('\n== bundled js registers only resolvable icons ==');
// Every icon the app passes to OBR.tool.* must go through assetUrl(), so the
// bundle must not contain hardcoded absolute icon literals.
//
// Note: '/monster-data.json' appears as a deliberate fallback for the Node test
// harness (when `document` is undefined) and is never used in a browser, so this
// check targets icon/page assets only.
const assetsDir = path.join(DIST, 'assets');
const jsFiles = fs.readdirSync(assetsDir).filter(f => f.endsWith('.js'));
let hardcoded = [];
for (const file of jsFiles) {
  const src = fs.readFileSync(path.join(assetsDir, file), 'utf8');
  for (const m of src.matchAll(/["'](\/[A-Za-z0-9_-]+\.(?:svg|png|html))["']/g)) {
    hardcoded.push(`${file}: ${m[1]}`);
  }
}
check('no hardcoded absolute icon/page literals', hardcoded.length === 0,
  `(${hardcoded.join(', ')})`);
check('assetUrl resolves against document.baseURI',
  jsFiles.some(f => fs.readFileSync(path.join(assetsDir, f), 'utf8').includes('baseURI')));

console.log('\n== every icon file ships in dist ==');
const iconNames = ['circle-question-mark.svg', 'arrow-down.svg', 'dice.svg'];
for (const icon of iconNames) {
  check(`${icon} present`, fs.existsSync(path.join(DIST, icon)));
}

if (BASE) {
  console.log(`\n== live asset URLs resolve at ${BASE} ==`);
  const urls = [
    `${BASE}/manifest.json`,
    `${BASE}/index.html`,
    `${BASE}/choose-monster.html`,
    `${BASE}/token-variants.json`,
    `${BASE}/monster-data.json`,
    ...iconNames.map(i => `${BASE}/${i}`),
    ...jsFiles.map(f => `${BASE}/assets/${f}`),
  ];
  for (const url of urls) {
    let status = 0;
    try {
      const res = await fetch(url, { method: 'HEAD' });
      status = res.status;
    } catch { status = -1; }
    check(url.replace(BASE, ''), status === 200, `(HTTP ${status})`);
  }
}

console.log(bad === 0 ? '\nDeployment assets verified.' : `\n${bad} check(s) failed.`);
process.exit(bad === 0 ? 0 : 1);
