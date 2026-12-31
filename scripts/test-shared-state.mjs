// Regression tests for state that is shared between the popover document and
// the background (placement) document.
//
// The popover and the map are separate documents with separate VariantPicker
// instances. Anything the GM decides explicitly has to round-trip through tool
// metadata, or the two sides disagree and summons use the wrong art.
//
// Run: node scripts/test-shared-state.mjs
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

const placement = read('src/place-monsters/place-monsters.js');
const popover = read('src/choose-monster/autocomplete.js');
const main = read('src/main.js');

console.log('\n== bug 1: pinned art reaches the placement path ==');
{
  // The popover writes pinnedArt; placement must actually read it back.
  check('placement reads metadata.pinnedArt',
    /metadata\.pinnedArt/.test(placement),
    '(pinned art is written but never read, so summons go random)');

  check('pinned option is used verbatim, not looked up in the pool',
    /mode === 'pinned'[\s\S]{0,400}?return \{/.test(placement),
    '(looking it up means toggling alternates off silently unpins)');

  check('popover persists the folder for TMT pins',
    /pinnedArt:\s*\{[^}]*folder:/.test(popover),
    '(TMT urls need the monster folder)');
}

console.log('\n== bug 2: reroll commits what it announces ==');
{
  check('reroll writes pinnedArt',
    /rerollActionID[\s\S]*?setMetadata[\s\S]*?pinnedArt/.test(main),
    '(announcing a token that the next summon will not use)');

  check('reroll switches mode to pinned',
    /rerollActionID[\s\S]*?variantMode:\s*'pinned'/.test(main));
}

console.log('\n== bug 3: sticky choice is shared, not per-document ==');
{
  check('placement reads metadata.stickyArt',
    /metadata\.stickyArt/.test(placement),
    '(sticky choice lived only in the background picker)');

  check('placement records the first sticky choice',
    /setMetadata\(toolID,\s*\{\s*stickyArt/.test(placement));

  check('popover mirrors stickyArt',
    /sharedSticky\s*=\s*metadata\.stickyArt/.test(popover));

  check('mode changes clear stickyArt',
    /writeMetadata\(\s*\{\s*variantMode:\s*mode[\s\S]{0,80}stickyArt:\s*null/.test(popover),
    '(stale sticky token survives a mode change)');

  check('preview honours the shared sticky token',
    /sharedPreview/.test(popover) && /sharedSticky/.test(popover));
}

console.log('\n== bug 4: pinning does not disable random art for the next monster ==');
{
  check('popover remembers the pre-pin mode',
    /lastUnpinnedMode/.test(popover));

  check('clearing a pin restores the previous mode, not "default"',
    /restored\s*=\s*lastUnpinnedMode/.test(popover),
    '(hardcoding default silently turns off random art)');

  check('selectMonster falls back to the pre-pin mode',
    /variantMode === 'pinned'[\s\S]{0,120}lastUnpinnedMode/.test(popover));

  check('grid ignores mode when deciding to show alternates',
    /artOptions\(variantIndex,\s*monster\.name,\s*canonicalOf\(monster\),\s*showVariety\)/.test(popover),
    '(hiding alternates in default mode makes the header lie)');
}

console.log('\n== build script keeps unsuffixed art alongside numbered files ==');
{
  const build = read('scripts/build-variants.mjs');
  check('unsuffixed files tracked separately from numbered sets',
    /singles\s*=\s*new Map\(\)/.test(build),
    '(a "single" marker overwrites the numbered set and loses tokens)');
}

console.log('\n== data: recovered tokens are present ==');
{
  const index = JSON.parse(read('public/token-variants.json'));
  const total = Object.values(index.variety)
    .reduce((n, fams) => n + fams.reduce((m, [, idx]) => m + (Array.isArray(idx) ? idx.length : Math.max(idx, 1)), 0), 0);
  check(`variety token count is ${total} (>= 15605)`, total >= 15605);

  // Families that were previously clobbered by an unsuffixed file.
  const druid = index.variety.Druid || [];
  const elfMale = druid.find(([p]) => p === 'DruidElfMale');
  check('DruidElfMale family survived', Boolean(elfMale),
    '(was dropped when DruidElfMale.webp clobbered the numbered set)');
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
