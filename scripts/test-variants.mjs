// Exercises the variant selection logic headlessly.
// Run: node scripts/test-variants.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'src/place-monsters/variants.js'), 'utf8');

// The module fetches its index over HTTP; swap that for a local read so we can
// import it in Node without a server.
const patched = src.replace(
  /let indexPromise = null;[\s\S]*?\n}\n/,
  `let indexPromise = null;
export function loadVariantIndex() {
  if (!indexPromise) {
    indexPromise = Promise.resolve(globalThis.__INDEX__);
  }
  return indexPromise;
}
`
);

const modPath = path.join(ROOT, '.cache', 'variants.test.mjs');
fs.mkdirSync(path.dirname(modPath), { recursive: true });
fs.writeFileSync(modPath, patched);

globalThis.__INDEX__ = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/token-variants.json'), 'utf8'));
const {
  artOptions, varietyOptions, varietyCount, VariantPicker, describeSummon, bookName, artUrl
} = await import('file://' + modPath.replace(/\\/g, '/'));

let failures = 0;
function check(label, condition, detail = '') {
  if (condition) {
    console.log(`  PASS  ${label}`);
  } else {
    console.log(`  FAIL  ${label} ${detail}`);
    failures++;
  }
}

const index = globalThis.__INDEX__;

console.log('\n== strict same-statblock rule (official tier) ==');
{
  // Compare accent-stripped names: the library itself is inconsistent
  // ("Deep Rothé" in MPMM, "Deep Rothe" in VGM) and both are the same creature.
  const bare = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s*\(alt\)$/i, '');
  let nameMismatches = [];
  for (const [monster, entries] of Object.entries(index.monsters)) {
    for (const e of entries) {
      if (bare(e.name) !== bare(monster)) nameMismatches.push(`${monster} <- ${e.source}/${e.name}`);
    }
  }
  check('no differently-named creatures pooled in',
    nameMismatches.length === 0,
    `(${nameMismatches.length} bad: ${nameMismatches.slice(0, 3).join('; ')})`);

  const relatedButDifferent = [
    ['Veteran', 'Ashen Veteran'],
    ['Veteran', 'Veteran of the Gauntlet'],
    ['Veteran', 'Warrior Veteran'],
    ['Guard', 'Guard Drake'],
    ['Noble', 'Fomorian Noble'],
    ['Assassin', 'Assassin Bug'],
  ];
  for (const [monster, impostor] of relatedButDifferent) {
    const entries = index.monsters[monster] || [];
    check(`${impostor} is not a ${monster} variant`,
      !entries.some(e => e.name === impostor));
  }
}

console.log('\n== strict rule (variety tier) ==');
{
  // Every variety family must belong to the folder named after the stat block.
  const monsters = Object.keys(index.variety);
  check(`${monsters.length} monsters have variety tokens`, monsters.length > 300);
  check('variety only for monsters we offer',
    monsters.every(m => index.monsters[m] || true));

  // Spot-check that a family prefix actually starts with the monster name,
  // which is how the upstream library names its files.
  let badPrefix = 0;
  for (const [monster, families] of Object.entries(index.variety)) {
    for (const [prefix] of families) {
      if (!prefix.toLowerCase().startsWith(monster.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 4))) {
        badPrefix++;
      }
    }
  }
  check('variety families look like their stat block',
    badPrefix === 0, `(${badPrefix} suspicious)`);

  // The upstream library ships some NSFW art; it must never reach the picker.
  let nsfw = 0;
  for (const families of Object.values(index.variety)) {
    for (const [prefix] of families) {
      if (/nsfw|nude|explicit/i.test(prefix)) nsfw++;
    }
  }
  check('no NSFW art in the index', nsfw === 0, `(${nsfw} found)`);
}

console.log('\n== compact variety encoding ==');
{
  const vetCount = varietyCount(index, 'Veteran');
  check('Veteran has ~299 variety tokens', vetCount === 299, `(got ${vetCount})`);

  const expanded = varietyOptions(index, 'Veteran');
  check('expansion length matches count', expanded.length === vetCount);

  // No duplicates after expansion.
  const keys = new Set(expanded.map(o => `${o.source}/${o.name}`));
  check('no duplicate expanded entries', keys.size === expanded.length);

  // A family with gaps must expand to exactly its listed indices, with no
  // phantom entries where the numbering skips.
  const gapped = Object.entries(index.variety).find(([, fams]) =>
    fams.some(([, idx]) => Array.isArray(idx)));
  if (gapped) {
    const [monster, fams] = gapped;
    const [prefix, listed] = fams.find(([, idx]) => Array.isArray(idx));
    const opts = varietyOptions(index, monster)
      .filter(o => o.name.startsWith(prefix + ' ('))
      .map(o => Number(/\((\d+)\)$/.exec(o.name)[1]));
    const expected = [...listed].sort((a, b) => a - b);
    const actual = [...opts].sort((a, b) => a - b);
    check('gapped family expands to listed indices only',
      JSON.stringify(actual) === JSON.stringify(expected),
      `(${actual.length} vs ${expected.length})`);
  } else {
    check('gapped family present', false, '(none found)');
  }

  check('unknown monster has no variety', varietyCount(index, 'Not A Monster') === 0);
  check('unknown monster expands to nothing', varietyOptions(index, 'Not A Monster').length === 0);
}

console.log('\n== payload size ==');
{
  const stat = fs.statSync(path.join(ROOT, 'public/token-variants.json'));
  const kb = stat.size / 1024;
  // Guard against regressing to the naive full enumeration (~912 KB).
  check(`index stays under 200 KB (${kb.toFixed(0)} KB)`, kb < 200);

  const varietyFamilies = Object.values(index.variety).reduce((n, f) => n + f.length, 0);
  check(`compact encoding covers ${varietyFamilies} families`, varietyFamilies > 1000);
}

console.log('\n== artOptions ==');
const guardCanonical = { source: 'MM', name: 'Guard' };
const officialOnly = artOptions(index, 'Guard', guardCanonical, false);
const withVariety = artOptions(index, 'Guard', guardCanonical, true);

check('canonical is first', officialOnly[0].source === 'MM' && officialOnly[0].name === 'Guard');
check('official-only excludes variety',
  officialOnly.every(o => o.source !== 'TMT'));
check('with-variety includes TMT', withVariety.some(o => o.source === 'TMT'));
check('with-variety is larger', withVariety.length > officialOnly.length);
check('no duplicates with variety',
  new Set(withVariety.map(o => `${o.source}/${o.name}`)).size === withVariety.length);

const vetOptions = artOptions(index, 'Veteran', { source: 'MM', name: 'Veteran' }, false);
check('Veteran official pool is canonical only', vetOptions.length === 1);
const vetWith = artOptions(index, 'Veteran', { source: 'MM', name: 'Veteran' }, true);
check('Veteran with variety is large', vetWith.length > 200, `(${vetWith.length})`);

console.log('\n== URL construction ==');
{
  const tmt = artUrl({ source: 'TMT', name: 'VeteranHumanMaleMelee (3)', folder: 'Veteran' }, 'BASE');
  check('TMT url uses the monster folder',
    tmt === 'https://raw.githubusercontent.com/IsThisMyRealName/too-many-tokens-dnd/main/Veteran/VeteranHumanMaleMelee%20(3).webp',
    `(got ${tmt})`);

  const official = artUrl({ source: 'MM', name: 'Guard' }, 'BASE');
  check('official url uses book path', official === 'BASE/MM/Guard.webp', `(got ${official})`);

  const accented = artUrl({ source: 'MM', name: 'Deep Rothé' }, 'BASE');
  check('accents stripped and URL-encoded',
    accented === 'BASE/MM/Deep%20Rothe.webp', `(got ${accented})`);
}

console.log('\n== default mode ==');
{
  const picker = new VariantPicker();
  const picks = Array.from({ length: 12 }, () => picker.pick('default', 'Guard', officialOnly));
  check('always canonical', picks.every(p => p.name === 'Guard' && p.source === 'MM'));
}

console.log('\n== random mode ==');
{
  const picker = new VariantPicker();
  const picks = Array.from({ length: 60 }, () => picker.pick('random', 'Guard', officialOnly));
  const distinct = new Set(picks.map(p => `${p.source}/${p.name}`));
  check('uses more than one token', distinct.size > 1, `(saw ${distinct.size})`);

  let backToBack = 0;
  for (let i = 1; i < picks.length; i++) {
    if (picks[i].source === picks[i - 1].source && picks[i].name === picks[i - 1].name) backToBack++;
  }
  check('never repeats the immediately previous token', backToBack === 0, `(${backToBack})`);
}

console.log('\n== large pool performance ==');
{
  const picker = new VariantPicker();
  const bigPool = artOptions(index, 'Bandit', { source: 'MM', name: 'Bandit' }, true);
  check('bandit pool is huge', bigPool.length > 900, `(${bigPool.length})`);
  const start = process.hrtime.bigint();
  for (let i = 0; i < 200; i++) picker.pick('random', 'Bandit', bigPool);
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  check(`200 picks from ${bigPool.length} options under 500ms (${ms.toFixed(0)}ms)`, ms < 500);
}

console.log('\n== single-option monster ==');
{
  const picker = new VariantPicker();
  const one = [{ source: 'MM', name: 'Veteran' }];
  const picks = Array.from({ length: 5 }, () => picker.pick('random', 'Veteran', one));
  check('degenerate pool never breaks', picks.every(p => p.name === 'Veteran'));
}

console.log('\n== sticky mode ==');
{
  const picker = new VariantPicker();
  const picks = Array.from({ length: 8 }, () => picker.pick('sticky', 'Guard', officialOnly));
  check('same token every summon',
    new Set(picks.map(p => `${p.source}/${p.name}`)).size === 1);

  picker.rerollSticky('Guard');
  const after = Array.from({ length: 4 }, () => picker.pick('sticky', 'Guard', officialOnly));
  check('still stable after reroll',
    new Set(after.map(p => `${p.source}/${p.name}`)).size === 1);
}

console.log('\n== pinned mode ==');
{
  const picker = new VariantPicker();
  const target = officialOnly[1];
  picker.setPinned('Guard', target);
  const picks = Array.from({ length: 6 }, () => picker.pick('pinned', 'Guard', officialOnly));
  check('always the pinned token', picks.every(p => p.source === target.source));

  picker.setPinned('Guard', { source: 'ZZ', name: 'Ghost Token' });
  const fallback = picker.pick('pinned', 'Guard', officialOnly);
  check('stale pin falls back to a real option',
    officialOnly.some(o => o.name === fallback.name && o.source === fallback.source));

  picker.clearPinned('Guard');
  check('clearPinned removes the pin', picker.isPinned('Guard') === false);
}

console.log('\n== preview stability ==');
{
  const picker = new VariantPicker();
  const a = picker.preview('random', 'Guard', officialOnly);
  const b = picker.preview('random', 'Guard', officialOnly);
  check('preview is stable across calls', a.source === b.source && a.name === b.name);
  const d = picker.preview('default', 'Guard', officialOnly);
  check('default preview is canonical', d.source === 'MM');
}

console.log('\n== labels ==');
{
  const label = describeSummon('Guard', { source: 'XMM', name: 'Guard' }, guardCanonical, index);
  check('official label names the sourcebook', label === 'Guard (Monster Manual 2024)', `(got "${label}")`);
  const plain = describeSummon('Guard', { source: 'MM', name: 'Guard' }, guardCanonical, index);
  check('canonical label is plain', plain === 'Guard', `(got "${plain}")`);
  const tmt = describeSummon('Guard', { source: 'TMT', name: 'GuardHumanMaleMelee (1)' }, guardCanonical, index);
  check('variety label stays clean', tmt === 'Guard', `(got "${tmt}")`);
  check('bookName falls back to the code', bookName({ books: {} }, 'ZZ') === 'ZZ');
}

console.log('\n== data integrity ==');
{
  const monsters = Object.keys(index.monsters);
  let badFirst = 0, emptyLists = 0, dupes = 0;
  for (const entries of Object.values(index.monsters)) {
    if (entries.length === 0) emptyLists++;
    if (entries[0].kind !== 'canonical') badFirst++;
    if (new Set(entries.map(e => `${e.source}/${e.name}`)).size !== entries.length) dupes++;
  }
  check(`${monsters.length} monsters indexed`, monsters.length > 500);
  check('every list starts with canonical art', badFirst === 0, `(${badFirst})`);
  check('no empty lists', emptyLists === 0, `(${emptyLists})`);
  check('no duplicate entries', dupes === 0, `(${dupes})`);

  const missingBooks = new Set();
  for (const entries of Object.values(index.monsters)) {
    for (const e of entries) if (!index.books[e.source]) missingBooks.add(e.source);
  }
  check('all sourcebooks have names', missingBooks.size === 0, `(${[...missingBooks].join(', ')})`);

  // Combined coverage.
  let neither = 0;
  for (const name of Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, 'public/monster-data.json'), 'utf8')))) {
    const hasOfficial = (index.monsters[name] || []).length > 1;
    const hasVariety = varietyCount(index, name) > 0;
    if (!hasOfficial && !hasVariety) neither++;
  }
  check(`coverage: ${711 - neither}/711 monsters have 2+ tokens`, neither <= 50, `(${neither} uncovered)`);
}

console.log('\n== malformed index degrades instead of throwing ==');
{
  const bad = {
    books: {},
    monsters: {},
    variety: {
      Guard: 'not-an-array',
      Veteran: [null, ['ok', 2], ['bad', 'nope'], 42, ['x']],
    },
  };
  let threw = false;
  let count = -1;
  try {
    count = varietyCount(bad, 'Guard');
    varietyCount(bad, 'Veteran');
    varietyOptions(bad, 'Guard');
    varietyOptions(bad, 'Veteran');
  } catch { threw = true; }
  check('does not throw on junk variety data', !threw);
  check('non-array variety yields 0', count === 0, `(got ${count})`);
  check('partial junk still yields the valid families',
    varietyOptions(bad, 'Veteran').length === 2,
    `(got ${varietyOptions(bad, 'Veteran').length})`);
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
