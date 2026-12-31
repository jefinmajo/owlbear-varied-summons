// Verifies the variety toggle is persisted, not just local UI state.
// Regression test for: the popover toggled its own copy while the summon path
// read a different default, so turning alternates off had no effect on placement.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

let failures = 0;
function check(label, condition, detail = '') {
  if (condition) console.log(`  PASS  ${label}`);
  else { console.log(`  FAIL  ${label} ${detail}`); failures++; }
}

const popover = read('src/choose-monster/autocomplete.js');
const placement = read('src/place-monsters/place-monsters.js');
const main = read('src/main.js');

console.log('\n== toggle is persisted ==');
{
  check('popover writes useVariety to tool metadata',
    /writeMetadata\(\s*\{\s*useVariety:/.test(popover),
    '(no writeMetadata({ useVariety }) found)');

  check('popover reads it back on open',
    /metadata\.useVariety/.test(popover));

  check('placement reads the same key',
    /metadata\.useVariety/.test(placement));

  check('both default to enabled',
    /useVariety !== false/.test(popover) && /useVariety !== false/.test(placement));

  check('tool defaultMetadata declares it',
    /useVariety:\s*true/.test(main));
}

console.log('\n== toggle actually gates the pool ==');
{
  // The popover must build its grid from showVariety alone. It used to also
  // require mode !== 'default', which made the header advertise alternates
  // that the grid then refused to show.
  check('popover passes showVariety into artOptions',
    /artOptions\(variantIndex,\s*monster\.name,\s*canonicalOf\(monster\),\s*showVariety\)/.test(popover));

  // The placement path must not enumerate variety in default mode either.
  check('placement skips variety in default mode',
    /mode !== 'default'/.test(placement));
}

console.log('\n== the switch is wired to a real input ==');
{
  const html = read('choose-monster.html');
  check('checkbox exists in the popover markup',
    /id="varietyToggle"/.test(html) && /type="checkbox"/.test(html));
  check('checkbox has an accessible label',
    /<label[^>]*for="varietyToggle"/.test(html) || /aria-label/.test(html));
  check('listener attached to the checkbox',
    /varietyToggle\.addEventListener\('change'/.test(popover));
  check('preview page mirrors the markup',
    /id="varietyToggle"/.test(read('preview.html')));
}

console.log('\n== no stale local-only toggle left behind ==');
{
  check('old variety-toggle button class is gone',
    !/className = 'variety-toggle'/.test(popover),
    '(still creating a local-only toggle button)');
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
