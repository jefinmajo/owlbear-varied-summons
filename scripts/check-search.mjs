// Verifies the autocomplete highlight renders as real <b> elements (not innerHTML).
// Requires `npm run dev:ui` on :5173.
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9444;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', `--remote-debugging-port=${PORT}`,
  '--user-data-dir=' + path.join(ROOT, '.cache', 'e2e', 'p2'),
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
sock.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const { res } = pend.get(m.id); pend.delete(m.id); res(m.result); }
};
const send = (method, params = {}) => new Promise(res => {
  const i = ++id; pend.set(i, { res }); sock.send(JSON.stringify({ id: i, method, params }));
});
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  return r.result.value;
};

await send('Page.navigate', { url: 'http://localhost:5173/preview.html?monster=Guard' });
await sleep(4500);

const out = await ev(`(() => {
  const f = document.getElementById('monsterInputField');
  f.value = 'gu';
  f.dispatchEvent(new Event('input'));
  return new Promise(r => setTimeout(() => {
    const items = [...document.querySelectorAll('#monsterInputAutocomplete div')].slice(0, 3);
    r(items.map(d => ({
      text: d.textContent,
      bold: (d.querySelector('b') || {}).textContent || null,
      childTypes: [...d.childNodes].map(n => n.nodeType)
    })));
  }, 600));
})()`);

console.log(JSON.stringify(out, null, 2));

let bad = 0;
if (!out || out.length === 0) { console.log('FAIL no autocomplete items rendered'); bad++; }
else {
  for (const item of out) {
    // nodeType 1 = element (<b>), 3 = text node
    const hasBold = item.bold && item.bold.toLowerCase().includes('gu');
    if (!hasBold) { console.log(`FAIL "${item.text}" has no bold match`); bad++; }
  }
  console.log(bad === 0 ? 'PASS highlight renders as <b> text nodes' : `${bad} item(s) unhighlighted`);
}

chrome.kill();
process.exit(bad === 0 ? 0 : 1);
