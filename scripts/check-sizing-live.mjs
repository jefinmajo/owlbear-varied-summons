// End-to-end sizing check against REAL art files from both libraries.
// Confirms a Huge dragon occupies 3 cells whether it uses 560px 5etools art or
// 256px TooManyTokens art.
//
// Run: node scripts/check-sizing-live.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Load the real module with artUrl stubbed out.
const src = fs.readFileSync(path.join(ROOT, 'src/place-monsters/monster.js'), 'utf8');
const patched = src.replace(
  /import \{ artUrl \} from '\.\/variants\.js';/,
  `const artUrl = (o) => 'stub://' + o.source + '/' + o.name;`
);
const modPath = path.join(ROOT, '.cache', 'monster.live.mjs');
fs.mkdirSync(path.dirname(modPath), { recursive: true });
fs.writeFileSync(modPath, patched);
const { default: Monster, webpDimensions, measureImage } =
  await import('file://' + modPath.replace(/\\/g, '/'));

const FIVE = 'https://raw.githubusercontent.com/5etools-mirror-2/5etools-img/refs/heads/main/bestiary/tokens';
const TMT = 'https://raw.githubusercontent.com/IsThisMyRealName/too-many-tokens-dnd/main';
const SQUARES = { T: 1, S: 1, M: 1, L: 2, H: 3, G: 4 };

const cases = [
  ['Commoner', 'M', `${FIVE}/MM/Commoner.webp`],
  ['Adult Red Dragon', 'H', `${FIVE}/MM/Adult Red Dragon.webp`],
  ['Ancient Red Dragon', 'G', `${FIVE}/MM/Ancient Red Dragon.webp`],
  ['Ogre', 'L', `${FIVE}/MM/Ogre.webp`],
  ['Goblin', 'S', `${FIVE}/MM/Goblin.webp`],
  ['Veteran (TMT)', 'M', `${TMT}/Veteran/VeteranHumanMaleMelee%20(1).webp`],
  ['Guard (TMT)', 'M', `${TMT}/Guard/GuardHumanMaleMelee%20(1).webp`],
];

let bad = 0;
console.log('creature             size  art px    dpi     cells  want  result');
console.log('-------------------  ----  --------  ------  -----  ----  ------');

for (const [label, size, url] of cases) {
  const measured = await measureImage(url);
  const m = new Monster(label, 'MM', size);
  if (measured) m.measured = measured;

  const cells = m.width() / m.dpi();
  const want = SQUARES[size];
  const ok = Math.abs(cells - want) < 1e-9;
  if (!ok) bad++;

  console.log(
    `${label.padEnd(19)}  ${size}     ${(measured ? `${measured.width}x${measured.height}` : 'UNMEASURED').padEnd(8)}  ${m.dpi().toFixed(1).padEnd(6)}  ${cells.toFixed(2).padEnd(5)}  ${String(want).padEnd(4)}  ${ok ? 'OK' : 'FAIL'}`
  );
}

console.log(bad === 0 ? '\nAll real-world footprints correct.' : `\n${bad} case(s) wrong.`);
process.exit(bad === 0 ? 0 : 1);
