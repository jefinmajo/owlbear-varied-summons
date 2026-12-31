// Verifies token footprints match the creature's size category.
//
// Regression test for: a dragon rendering the same size as a commoner.
// Owlbear renders an IMAGE at (declaredWidth / dpi) grid cells, so dpi must be
// derived from the REAL image width, not an assumed one. TooManyTokens art is
// 256x256 for every creature, so dividing an assumed 560px by 3 squares made a
// Huge dragon occupy 256/186.7 = 1.37 cells.
//
// Run: node scripts/test-sizing.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let failures = 0;
function check(label, cond, detail = '') {
  if (cond) console.log(`  PASS  ${label}`);
  else { console.log(`  FAIL  ${label} ${detail}`); failures++; }
}

// Load the real module, stubbing the network-dependent parts.
const src = fs.readFileSync(path.join(ROOT, 'src/place-monsters/monster.js'), 'utf8');
const patched = src.replace(
  /import \{ artUrl \} from '\.\/variants\.js';/,
  `const artUrl = (o) => 'stub://' + o.source + '/' + o.name;`
);
const modPath = path.join(ROOT, '.cache', 'monster.test.mjs');
fs.mkdirSync(path.dirname(modPath), { recursive: true });
fs.writeFileSync(modPath, patched);

const { default: Monster, NUM_SQUARES, FIVEETOOLS_PIXEL_SIZE, webpDimensions } =
  await import('file://' + modPath.replace(/\\/g, '/'));

const SQUARES = { T: 1, S: 1, M: 1, L: 2, H: 3, G: 4 };

console.log('\n== footprint uses real image size ==');
{
  // A Huge creature rendered from 256px alternate art must still occupy 3 cells.
  const m = new Monster('Adult Red Dragon', 'MM', 'H');
  m.measured = { width: 256, height: 256 };
  const cells = m.width() / m.dpi();
  check('Huge from 256px art occupies 3 cells', Math.abs(cells - 3) < 1e-9,
    `(got ${cells.toFixed(2)})`);

  // The old behaviour is what we are guarding against.
  const assumedDpi = FIVEETOOLS_PIXEL_SIZE.H / SQUARES.H;
  const oldCells = 256 / assumedDpi;
  check('old formula would have been wrong (regression guard)', Math.abs(oldCells - 3) > 1,
    `(old rendered ${oldCells.toFixed(2)} cells)`);
}

console.log('\n== every size category renders its square count ==');
{
  const cases = [
    ['Tiny', 'T'], ['Small', 'S'], ['Medium', 'M'],
    ['Large', 'L'], ['Huge', 'H'], ['Gargantuan', 'G'],
  ];
  // Both a 5etools-sized image and a 256px alternate image.
  for (const [label, size] of cases) {
    const fivePx = FIVEETOOLS_PIXEL_SIZE[size];
    const m1 = new Monster('X', 'MM', size);
    m1.measured = { width: fivePx, height: fivePx };
    const c1 = m1.width() / m1.dpi();

    const m2 = new Monster('X', 'MM', size);
    m2.measured = { width: 256, height: 256 };
    const c2 = m2.width() / m2.dpi();

    const want = SQUARES[size];
    check(`${label} (${size}) = ${want} cells from ${fivePx}px and 256px`,
      Math.abs(c1 - want) < 1e-9 && Math.abs(c2 - want) < 1e-9,
      `(got ${c1.toFixed(2)} and ${c2.toFixed(2)})`);
  }
}

console.log('\n== unmeasured art falls back to the 5etools convention ==');
{
  const m = new Monster('Ogre', 'MM', 'L');
  check('fallback width is 560 for Large', m.width() === 560);
  const cells = m.width() / m.dpi();
  check('fallback still yields 2 cells', Math.abs(cells - 2) < 1e-9, `(got ${cells})`);
}

console.log('\n== odd square counts are centred on a corner ==');
{
  const even = new Monster('Ogre', 'MM', 'L');   // 2 squares
  const odd = new Monster('Goblin', 'MM', 'S');  // 1 square
  check('Large uses even-square rounding', even.evenNumSquares() === true);
  check('Medium uses odd-square rounding', odd.evenNumSquares() === false);
  const huge = new Monster('Dragon', 'MM', 'H');
  check('Huge (3 squares) uses odd-square rounding', huge.evenNumSquares() === false);
  const garg = new Monster('Tarrasque', 'MM', 'G');
  check('Gargantuan (4 squares) uses even-square rounding', garg.evenNumSquares() === true);
}

console.log('\n== offset is half the real image ==');
{
  const m = new Monster('X', 'MM', 'H');
  m.measured = { width: 256, height: 256 };
  const o = m.offset();
  check('offset centres 256px art', o.x === 128 && o.y === 128, `(got ${o.x},${o.y})`);

  const m2 = new Monster('X', 'MM', 'H');
  const o2 = m2.offset();
  check('offset falls back to 280 for unmeasured Huge', o2.x === 280, `(got ${o2.x})`);
}

console.log('\n== webp header parsing ==');
{
  // VP8L (5etools tokens)
  const vp8l = Buffer.alloc(40);
  vp8l.write('RIFF', 0); vp8l.write('WEBP', 8); vp8l.write('VP8L', 12);
  vp8l.writeUInt32LE(((280 - 1) | ((280 - 1) << 14)), 21);
  const d1 = webpDimensions(vp8l);
  check('VP8L 280x280 parsed', d1 && d1.width === 280 && d1.height === 280,
    `(${JSON.stringify(d1)})`);

  // VP8X (TooManyTokens)
  const vp8x = Buffer.alloc(40);
  vp8x.write('RIFF', 0); vp8x.write('WEBP', 8); vp8x.write('VP8X', 12);
  vp8x[24] = 256 - 1; vp8x[27] = 256 - 1;
  const d2 = webpDimensions(vp8x);
  check('VP8X 256x256 parsed', d2 && d2.width === 256 && d2.height === 256,
    `(${JSON.stringify(d2)})`);

  check('garbage returns null', webpDimensions(Buffer.alloc(40)) === null);
  check('too-short buffer returns null', webpDimensions(Buffer.alloc(4)) === null);
}

console.log(failures === 0 ? '\nSizing is correct for every category.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
