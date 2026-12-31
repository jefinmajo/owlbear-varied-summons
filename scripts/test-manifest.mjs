// Validates public/manifest.json against the Owlbear Rodeo schema.
//
// Owlbear rejects the manifest outright if a field is too long, and the failure
// is easy to miss because it only shows up when a user pastes the URL. Limits
// come from the official schema: name/author 45, description 128, version 16.
//
// Run: node scripts/test-manifest.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(ROOT, 'public', 'manifest.json');

let failures = 0;
function check(label, cond, detail = '') {
  if (cond) console.log(`  PASS  ${label}`);
  else { console.log(`  FAIL  ${label} ${detail}`); failures++; }
}

let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
} catch (err) {
  console.log(`  FAIL  manifest.json is not valid JSON: ${err.message}`);
  process.exit(1);
}

const LIMITS = { name: 45, author: 45, description: 128, version: 16 };
const ALLOWED = new Set([
  'name', 'version', 'manifest_version', 'description', 'icon', 'author',
  'homepage_url', 'action', 'background_url', 'permissions',
]);

console.log('\n== required fields ==');
for (const field of ['name', 'version', 'manifest_version']) {
  check(`${field} present`, manifest[field] !== undefined, '(missing)');
}
check('manifest_version is 1', manifest.manifest_version === 1,
  `(got ${manifest.manifest_version})`);

console.log('\n== length limits ==');
for (const [field, max] of Object.entries(LIMITS)) {
  const value = manifest[field];
  if (value === undefined) {
    console.log(`  SKIP  ${field} (optional, absent)`);
    continue;
  }
  const len = String(value).length;
  check(`${field} within ${max} chars (${len})`, len <= max,
    `("${value}" is ${len}, ${len - max} over)`);
}

console.log('\n== unknown fields ==');
// Owlbear's schema sets additionalProperties: false, so a stray key is fatal.
const unknown = Object.keys(manifest).filter(k => !ALLOWED.has(k));
check('no unknown fields', unknown.length === 0, `(${unknown.join(', ')})`);

console.log('\n== assets referenced exist ==');
// icon lives in public/; background_url points at a Vite entry page at the
// project root. Check both locations.
for (const field of ['icon', 'background_url']) {
  const value = manifest[field];
  if (!value) continue;
  const rel = value.replace(/^\//, '');
  const exists = fs.existsSync(path.join(ROOT, 'public', rel))
    || fs.existsSync(path.join(ROOT, rel));
  check(`${field} points at a real file (${value})`, exists, '(not found)');
}

console.log(failures === 0 ? '\nManifest is valid.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
