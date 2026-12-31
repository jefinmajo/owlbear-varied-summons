// Drives the popover in headless Chrome via CDP to verify interactive behaviour
// that static screenshots cannot show: pinning, the variety toggle, pagination.
// Usage: node scripts/e2e.mjs   (requires `npm run dev:ui` on :5173)
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9333;
const OUT = path.join(ROOT, '.cache', 'e2e');
fs.mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`,
  '--user-data-dir=' + path.join(OUT, 'profile'),
  '--window-size=420,620',
  'about:blank',
], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find(t => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('chrome devtools never came up');
}

class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const cdp = new CDP(ws);
    ws.onmessage = e => {
      const msg = JSON.parse(e.data);
      if (msg.id && cdp.pending.has(msg.id)) {
        const { resolve, reject } = cdp.pending.get(msg.id);
        cdp.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      }
    };
    return cdp;
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', {
      expression: expr, awaitPromise: true, returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' :: ' + expr);
    return r.result.value;
  }
}

let failures = 0;
function check(label, cond, detail = '') {
  if (cond) console.log(`  PASS  ${label}`);
  else { console.log(`  FAIL  ${label} ${detail}`); failures++; }
}

const cdp = await CDP.connect(await getWsUrl());
await cdp.send('Page.enable');
await cdp.send('Runtime.enable');

async function open(url) {
  await cdp.send('Page.navigate', { url });
  // Wait for the grid to render.
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    const ready = await cdp.eval(`document.querySelectorAll('#artGrid .art-tile').length`);
    if (ready > 0) return;
  }
}

console.log('\n== pinning a specific token ==');
await open('http://localhost:5173/preview.html?monster=Guard');

const initial = await cdp.eval(`(() => {
  const tiles = [...document.querySelectorAll('#artGrid .art-tile')];
  return { count: tiles.length, mode: window.__metadata.variantMode };
})()`);
check('grid rendered', initial.count > 0, `(${initial.count})`);

// Click the second tile (first non-default) to pin it.
const pinned = await cdp.eval(`(() => {
  const tiles = [...document.querySelectorAll('#artGrid .art-tile')];
  tiles[1].click();
  return new Promise(r => setTimeout(() => r({
    mode: window.__metadata.variantMode,
    pinned: window.__metadata.pinnedArt,
  }), 400));
})()`);
check('clicking a tile enters pinned mode', pinned.mode === 'pinned', `(got ${pinned.mode})`);
check('pinnedArt written to metadata', Boolean(pinned.pinned), '(none)');
check('pinnedArt carries the folder for TMT urls',
  pinned.pinned && pinned.pinned.folder === 'Guard',
  `(folder=${pinned.pinned && pinned.pinned.folder})`);

// The pin must survive turning alternates off (bug 1 regression).
const survivesToggle = await cdp.eval(`(() => {
  const cb = document.getElementById('varietyToggle');
  cb.checked = false;
  cb.dispatchEvent(new Event('change'));
  return new Promise(r => setTimeout(() => r({
    mode: window.__metadata.variantMode,
    pinned: window.__metadata.pinnedArt,
  }), 400));
})()`);
check('pin survives turning alternates off',
  survivesToggle.mode === 'pinned' && Boolean(survivesToggle.pinned));

console.log('\n== variety toggle persists ==');
await open('http://localhost:5173/preview.html?monster=Veteran');
const withVariety = await cdp.eval(`document.querySelectorAll('#artGrid .art-tile').length`);
const toggled = await cdp.eval(`(() => {
  const cb = document.getElementById('varietyToggle');
  cb.checked = false;
  cb.dispatchEvent(new Event('change'));
  return new Promise(r => setTimeout(() => r({
    useVariety: window.__metadata.useVariety,
    tiles: document.querySelectorAll('#artGrid .art-tile').length,
  }), 400));
})()`);
check('toggling off persists useVariety=false', toggled.useVariety === false);
check('toggling off shrinks the grid', toggled.tiles < withVariety,
  `(${withVariety} -> ${toggled.tiles})`);

console.log('\n== pagination ==');
await open('http://localhost:5173/preview.html?monster=Bandit');
const paged = await cdp.eval(`(() => {
  const before = document.querySelectorAll('#artGrid .art-tile').length;
  const more = document.querySelector('.show-more');
  if (!more) return { before, after: before, hadMore: false };
  more.click();
  return new Promise(r => setTimeout(() => r({
    before,
    after: document.querySelectorAll('#artGrid .art-tile').length,
    hadMore: true,
  }), 400));
})()`);
check('grid is capped on first render', paged.before <= 48, `(${paged.before})`);
check('show more adds another page', !paged.hadMore || paged.after > paged.before,
  `(${paged.before} -> ${paged.after})`);

console.log('\n== single-token monster ==');
// Androsphinx genuinely has no alternate art in either library.
await open('http://localhost:5173/preview.html?monster=Androsphinx');
const single = await cdp.eval(`({
  tiles: document.querySelectorAll('#artGrid .art-tile').length,
  header: (document.querySelector('.art-grid-header') || {}).textContent || '',
})`);
check('only one tile for a monster with no alternates', single.tiles === 1, `(${single.tiles})`);
check('header explains why', /Only one official token/.test(single.header), `("${single.header}")`);

// Screenshot the final state.
const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(path.join(OUT, 'final.png'), Buffer.from(shot.data, 'base64'));
console.log(`\nscreenshot: ${path.relative(ROOT, path.join(OUT, 'final.png'))}`);

chrome.kill();
console.log(failures === 0 ? '\nAll e2e checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
