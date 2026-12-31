// Drives the popover through a scripted session and screenshots each step.
// Usage: node scripts/shoot.mjs
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT = path.join(ROOT, '.cache', 'shots');
fs.mkdirSync(OUT, { recursive: true });

const steps = [
  { name: '01-default-veteran', url: '/preview.html?monster=Veteran' },
  { name: '02-mage-many', url: '/preview.html?monster=Mage' },
  { name: '03-guard', url: '/preview.html?monster=Guard' },
  { name: '04-single', url: '/preview.html?monster=Gas%20Spore' },
  { name: '05-sticky-mode', url: '/preview.html?monster=Knight&mode=sticky' },
];

function shoot(step) {
  return new Promise((resolve, reject) => {
    const file = path.join(OUT, `${step.name}.png`);
    const child = spawn(CHROME, [
      '--headless=new', '--disable-gpu', '--hide-scrollbars',
      '--window-size=420,560',
      `--screenshot=${file}`,
      '--virtual-time-budget=9000',
      `http://localhost:5173${step.url}`,
    ], { stdio: 'ignore' });
    child.on('exit', code => {
      if (code !== 0) reject(new Error(`chrome exited ${code}`));
      else resolve(file);
    });
  });
}

for (const step of steps) {
  const file = await shoot(step);
  console.log(`shot ${path.relative(ROOT, file)} (${(fs.statSync(file).size / 1024).toFixed(0)} KB)`);
}
