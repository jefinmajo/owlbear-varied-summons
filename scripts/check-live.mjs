// Verifies the LIVE GitHub Pages deployment, not the local dev server.
// Loads the deployed popover, injects a minimal Owlbear SDK stub via CDP so it
// can boot without the real host, and checks the subpath-relative data fetches.
//
// Usage: node scripts/check-live.mjs [url]
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9455;
const URL_BASE = process.argv[2] || 'https://jefinmajo.github.io/owlbear-varied-summons';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', `--remote-debugging-port=${PORT}`,
  '--user-data-dir=' + path.join(ROOT, '.cache', 'live-profile'),
  '--window-size=420,620', 'about:blank',
], { stdio: 'ignore' });

let ws;
for (let i = 0; i < 40; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    const l = await r.json();
    const p = l.find(t => t.type === 'page');
    if (p) { ws = p.webSocketDebuggerUrl; break; }
  } catch { /* retry */ }
  await sleep(250);
}

const sock = new WebSocket(ws);
await new Promise(r => { sock.onopen = r; });
let id = 0;
const pend = new Map();
const netFail = [];
sock.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const { res } = pend.get(m.id); pend.delete(m.id); res(m.result); return; }
  if (m.method === 'Network.loadingFailed') netFail.push(m.params);
};
const send = (method, params = {}) => new Promise(res => {
  const i = ++id; pend.set(i, { res }); sock.send(JSON.stringify({ id: i, method, params }));
});
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return { __error: r.exceptionDetails.text };
  return r.result.value;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');

// Load the page first so we can learn its origin, then reload with the stub.
await send('Page.navigate', { url: `${URL_BASE}/choose-monster.html` });
await sleep(2500);

const stub = `
window.OBR = {
  tool: {
    getMetadata: async () => ({ name: 'Veteran', source: 'MM', size: 'M', variantMode: 'random', useVariety: true }),
    setMetadata: async () => {},
  },
  popover: { setHeight: async () => {}, close: async () => {}, open: async () => {} },
  notification: { show: () => {} },
  player: { getRole: async () => 'GM' },
  onReady: fn => fn(),
};
window.__sdkStub = true;
`;

const lib = `
export default window.OBR;
export function buildImage() {
  const chain = new Proxy({}, { get: () => () => chain });
  return new Proxy({}, { get: (_t, p) => (p === 'build' ? () => ({}) : () => chain) });
}
`;

// Serve the stub by intercepting the module request for the SDK bundle.
await send('Fetch.enable', { patterns: [{ urlPattern: '*/assets/*' }] });
sock.addEventListener('message', async e => {
  const m = JSON.parse(e.data);
  if (m.method !== 'Fetch.requestPaused') return;
  const { requestId, request } = m.params;
  if (/selector-.*\.js$/.test(request.url)) {
    const body = Buffer.from(stub + '\n' + lib).toString('base64');
    await send('Fetch.fulfillRequest', {
      requestId, responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }],
      body,
    }).catch(() => { });
  } else {
    await send('Fetch.continueRequest', { requestId }).catch(() => { });
  }
});

await send('Page.navigate', { url: `${URL_BASE}/choose-monster.html` });
await sleep(6000);

const result = await ev(`(async () => {
  const out = { stub: Boolean(window.__sdkStub), tiles: 0, header: '', subtitle: '', title: '' };
  try {
    const res = await fetch(new URL('token-variants.json', document.baseURI).href);
    out.variantsOk = res.ok;
    const j = await res.json();
    out.variantMonsters = Object.keys(j.monsters || {}).length;
    const md = await fetch(new URL('monster-data.json', document.baseURI).href);
    out.monsterDataOk = md.ok;
    out.baseURI = document.baseURI;
  } catch (e) { out.fetchError = String(e); }
  return out;
})()`);

console.log('deployment:', URL_BASE);
console.log(JSON.stringify(result, null, 2));

let bad = 0;
const check = (label, cond, detail = '') => {
  if (cond) console.log(`  PASS  ${label}`);
  else { console.log(`  FAIL  ${label} ${detail}`); bad++; }
};

console.log('');
check('page loaded from the subpath',
  (result.baseURI || '').includes('/owlbear-varied-summons/'), `(${result.baseURI})`);
check('token-variants.json resolves relative to the page', result.variantsOk === true);
check('token-variants.json parsed', (result.variantMonsters || 0) > 500, `(${result.variantMonsters})`);
check('monster-data.json resolves relative to the page', result.monsterDataOk === true);
check('no failed network requests', netFail.filter(f => !/favicon/.test(f.errorText || '')).length === 0,
  `(${netFail.length} failed)`);

const png = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(path.join(ROOT, '.cache', 'shots', 'live-final.png'), Buffer.from(png.data, 'base64'));

chrome.kill();
console.log(bad === 0 ? '\nLive deployment verified.' : `\n${bad} check(s) failed.`);
process.exit(bad === 0 ? 0 : 1);
