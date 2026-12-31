// Builds public/token-variants.json from two free token libraries.
//
// TIER 1 - "official": the same stat block illustrated differently, i.e. the
// creature reprinted in another sourcebook, or explicit "(Alt)" art. Strict:
// only the exact same stat block name is ever used.
//
// TIER 2 - "variety": TooManyTokens-DnD (MIT), 16k AI-generated tokens filed one
// folder per stat block. Same strict name rule - the folder name must match the
// stat block exactly - but these are alternate interpretations rather than
// official art.
//
// The variety tier is stored compactly. A naive file list would be ~912 KB;
// storing "family prefix + count" instead brings it to ~37 KB, which keeps the
// popover payload small enough to load instantly.
//
// Index 0 of every list is always the canonical token, so the extension keeps
// working even if this file is missing.
//
// Usage: node scripts/build-variants.mjs

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const IMG_TREE_URL = 'https://api.github.com/repos/5etools-mirror-2/5etools-img/git/trees/main?recursive=1';
const TMT_TREE_URL = 'https://api.github.com/repos/IsThisMyRealName/too-many-tokens-dnd/git/trees/main?recursive=1';

export const TMT_BASE = 'https://raw.githubusercontent.com/IsThisMyRealName/too-many-tokens-dnd/main';

// Sourcebooks that only exist to reskin existing stat blocks for a licensed
// crossover. "Guard" in WttHC is "Guard (Stranger Things)" - a different
// creature wearing a familiar name - so these books never contribute variants.
const RESKIN_BOOKS = new Set(['WttHC']);

// Sourcebook abbreviations -> readable names for the picker UI.
const BOOK_NAMES = {
  MM: 'Monster Manual',
  MPMM: 'Mordenkainen Presents',
  XMM: 'Monster Manual 2024',
  VGM: 'Volo\'s Guide to Monsters',
  MTF: 'Mordenkainen\'s Tome of Foes',
  TCE: 'Tasha\'s Cauldron of Everything',
  XPHB: 'Player\'s Handbook 2024',
  PHB: 'Player\'s Handbook',
  XDMG: 'Dungeon Master\'s Guide 2024',
  XGE: 'Xanathar\'s Guide to Everything',
  DMG: 'Dungeon Master\'s Guide',
  CoS: 'Curse of Strahd',
  OotA: 'Out of the Abyss',
  SKT: 'Storm King\'s Thunder',
  PotA: 'Princes of the Apocalypse',
  ToA: 'Tomb of Annihilation',
  WDH: 'Waterdeep: Dragon Heist',
  WDMM: 'Waterdeep: Dungeon of the Mad Mage',
  WBtW: 'The Wild Beyond the Witchlight',
  IDRotF: 'Icewind Dale: Rime of the Frostmaiden',
  EGW: 'Explorer\'s Guide to Wildemount',
  GGR: 'Guildmasters\' Guide to Ravnica',
  ERLW: 'Eberron: Rising from the Last War',
  SCC: 'Strixhaven',
  VRGR: 'Van Richten\'s Guide to Ravenloft',
  FTD: 'Fizban\'s Treasury of Dragons',
  JttRC: 'Journeys through the Radiant Citadel',
  KftGV: 'Keys from the Golden Vault',
  QftIS: 'Quests from the Infinite Staircase',
  BGG: 'Bigby Presents: Glory of the Giants',
  DSotDQ: 'Dragonlance: Shadow of the Dragon Queen',
  AATM: 'Adventures in the Astral Plane',
  BMT: 'The Book of Many Things',
  MCV1SC: 'Monstrous Compendium Vol. 1',
  MCV2DC: 'Monstrous Compendium Vol. 2',
  MCV3MC: 'Monstrous Compendium Vol. 3',
  MCV4EC: 'Monstrous Compendium Vol. 4',
  FRAiF: 'Forgotten Realms: Adventures in Faerun',
  RMBRE: 'Ravenloft: Monsters of the Black Rose',
  WttHC: 'Waterdeep: Haunting of Castle',
  LMoP: 'Lost Mine of Phandelver',
  HftT: 'Hunt for the Thessalhydra',
  GoS: 'Ghosts of Saltmarsh',
  DIP: 'Dungeon in a Pinch',
  CM: 'Candlekeep Mysteries',
  NF: 'Night Falls on Evernight',
  VEoR: 'Vecna: Eve of Ruin',
  RHW: 'Ravenloft',
  LFL: 'Lost Laboratory of Kwalish',
  BAM: 'Boo\'s Astral Menagerie',
  ICC: 'Infernal Contract',
  RoT: 'The Rise of Tiamat',
  TftYP: 'Tales from the Yawning Portal',
  EFA: 'Eberron: Forge of the Artificer',
  DC: 'Dragon Compendium',
  DoSI: 'Dragons of Stormwreck Isle',
  DoD: 'Dragon of Icespire Peak',
  LoX: 'Light of Xaryxis',
  PaBTSO: 'Phandelver and Below',
  MisMV1: 'Misplaced Monsters Vol. 1',
  MisMV2: 'Misplaced Monsters Vol. 2',
  PSX: 'Planescape: Adventures in the Multiverse',
  PSI: 'Planescape: Sigil',
  PSD: 'Planescape',
  PSA: 'Planescape',
  PSK: 'Planescape',
  PSZ: 'Planescape',
  MFF: 'Mordenkainen\'s Fiend Folio',
  MPP: 'Morte\'s Planar Parade',
  MOT: 'Mythic Odysseys of Theros',
  LR: 'Locathah Rising',
  LRDT: 'The Lost Caverns of Tsojcanth',
  TTP: 'The Tortle Package',
  ToFW: 'Turn of Fortune\'s Wheel',
  VD: 'Vecna Dossier',
  WGE: 'Wild Beyond the Witchlight',
  WoW: 'Worlds of Web',
  MaBJoV: 'Minsc and Boo\'s Journal',
  KKW: 'Kobold Konfidential',
  LLK: 'Lost Laboratory',
  PL: 'Planegea',
  GotSF: 'Glory of the Small Folk',
  AU: 'Astral Unleashed',
  AUD: 'Astral Unleashed',
  AWM: 'Astral Wanderer',
  ABH: 'Abyssal Horror',
  AI: 'Acquisitions Incorporated',
  CoA: 'Champions of the Abyss',
  CRCotN: 'Critical Role: Call of the Netherdeep',
  DitLCoT: 'Descent into the Lost Caverns',
  ESK: 'Essentials Kit',
  SDW: 'Starter Set',
  SLW: 'Starter Set',
  BGDIA: 'Baldur\'s Gate: Descent into Avernus',
  IMR: 'Infernal Machine Rebuild',
  RtG: 'Return to Glory',
  RWG: 'Ravnica',
  SADS: 'Sargauth',
  'HAT-TG': 'Honor Among Thieves',
  OoW: 'Out of the Woods',
  MGELFT: 'Mordenkainen\'s Gift',
};

function bookName(source) {
  return BOOK_NAMES[source] || source;
}

function sanitize(name) {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Upstream directory names come from a third-party repo and are only filtered
// as `[^/]+`, so quotes and angle brackets can pass through. Constrain them to
// a conservative charset before they end up in URLs or generated HTML.
const SAFE_SOURCE = /^[A-Za-z0-9_-]+$/;

function isSafeSource(source) {
  return typeof source === 'string' && SAFE_SOURCE.test(source);
}

async function fetchTree(url, cacheName, label) {
  const cachePath = path.join(ROOT, '.cache', cacheName);
  if (fs.existsSync(cachePath)) {
    console.log(`using cached ${label} tree`);
    return JSON.parse(fs.readFileSync(cachePath, 'utf8'));
  }
  console.log(`fetching ${label} tree from GitHub...`);
  const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`${label} tree fetch failed: ${res.status}`);
  const json = await res.json();
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify(json));
  return json;
}

// "Myconid Adult (Alt)" -> base "Myconid Adult", alt true
function splitAlt(name) {
  const match = /^(.*?)\s*\((alt)\)$/i.exec(name);
  if (match) return { base: match[1], alt: true };
  return { base: name, alt: false };
}

// A token whose full-body art is filed under a qualified name like
// "Guard (Stranger Things)" is a reskin of some other stat block, even though
// the token file itself is just "Guard.webp". Detect those and skip them.
function reskinnedTokens(paths) {
  const reskinned = new Set();
  for (const p of paths) {
    if (!/^bestiary\/[^/]+\/[^/]+\.webp$/.test(p) || p.startsWith('bestiary/tokens/')) continue;
    const rel = p.replace(/^bestiary\//, '').replace(/\.webp$/, '');
    const i = rel.indexOf('/');
    const source = rel.slice(0, i);
    const name = rel.slice(i + 1);
    const m = /^(.*?)\s*\(([^)]+)\)$/.exec(name);
    if (!m) continue;
    if (/^alt$/i.test(m[2])) continue;
    reskinned.add(`${source}/${m[1]}`);
  }
  return reskinned;
}

// Turns the flat file list into { folder: [[prefix, indices], ...] } where
// indices is a number (meaning 1..n) or an explicit array when the numbering
// has gaps. This is what keeps the payload at ~37 KB instead of ~912 KB.
//
// Skips:
//   - NSFW art. The upstream library ships some, and a summoned monster is not
//     the place for it.
//   - Families whose filename does not belong to the folder's stat block, e.g.
//     "Frog/Toad (1).webp" or "Knight/KightHalflingFemaleGood (1).webp". Those
//     are a different creature or a typo, and this fork's whole promise is that
//     a summoned Veteran is always a Veteran.
function buildVarietyIndex(paths) {
  const families = new Map(); // "folder|prefix" -> Set(indices)
  const singles = new Map();  // "folder|prefix" -> true, for unsuffixed files

  for (const p of paths) {
    if (!/\.webp$/.test(p)) continue;
    const slash = p.indexOf('/');
    if (slash === -1) continue;
    const folder = p.slice(0, slash);
    const file = p.slice(slash + 1).replace(/\.webp$/, '');
    // Skip nested directories; we only want <Monster>/<file>.webp
    if (file.includes('/')) continue;
    if (/nsfw|nude|explicit/i.test(file)) continue;

    const m = /^(.*?)\s*\((\d+)\)$/.exec(file);
    const prefix = m ? m[1] : file;

    // Reject art filed under a folder it does not belong to.
    if (!prefixMatchesMonster(folder, prefix)) continue;

    const key = `${folder}|${prefix}`;
    if (m) {
      if (!families.has(key)) families.set(key, new Set());
      families.get(key).add(Number(m[2]));
    } else {
      // An unsuffixed file can coexist with numbered ones; record it
      // separately instead of clobbering the set.
      singles.set(key, true);
    }
  }

  const byFolder = {};
  const push = (folder, entry) => {
    if (!byFolder[folder]) byFolder[folder] = [];
    byFolder[folder].push(entry);
  };

  for (const [key, value] of families) {
    const sep = key.indexOf('|');
    const folder = key.slice(0, sep);
    const prefix = key.slice(sep + 1);
    const indices = [...value].sort((a, b) => a - b);
    const max = indices[indices.length - 1];
    // Contiguous 1..max? Store just the count, otherwise store the list.
    const contiguous = indices.length === max && indices[0] === 1;
    push(folder, contiguous ? [prefix, max] : [prefix, indices]);
  }

  // Unsuffixed files: emit only when no numbered family already covers them.
  for (const key of singles.keys()) {
    const sep = key.indexOf('|');
    const folder = key.slice(0, sep);
    const prefix = key.slice(sep + 1);
    if (families.has(key)) continue;
    push(folder, [prefix, 0]);
  }

  // Sort for stable diffs.
  for (const folder of Object.keys(byFolder)) {
    byFolder[folder].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  }
  return byFolder;
}

// Loose check that a token filename belongs to its folder's stat block:
// the leading word should match, allowing for upstream typos.
function prefixMatchesMonster(folder, prefix) {
  const firstWord = folder.split(/\s+/)[0].toLowerCase();
  const hay = prefix.toLowerCase();
  if (hay.startsWith(firstWord)) return true;

  // Tolerate the known typo pattern (Femorian/Fomorian, Guradian/Guardian)
  // but not a genuinely different creature name (Frog/Toad).
  const head = prefix.replace(/([A-Z][a-z]+).*/, '$1').toLowerCase();
  if (head.length > 3 && firstWord.length > 3) {
    const shorter = head.slice(0, 4);
    return firstWord.startsWith(shorter) || head.startsWith(firstWord.slice(0, 4));
  }
  return false;
}

async function main() {
  const imgTree = await fetchTree(IMG_TREE_URL, '5etools-img-tree.json', '5etools-img');
  const allPaths = imgTree.tree.map(t => t.path);
  const reskinned = reskinnedTokens(allPaths);

  const tokens = allPaths
    .filter(p => /^bestiary\/tokens\/[^/]+\/[^/]+\.webp$/.test(p))
    .map(p => {
      const rel = p.replace(/^bestiary\/tokens\//, '').replace(/\.webp$/, '');
      const i = rel.indexOf('/');
      const name = rel.slice(i + 1);
      const { base, alt } = splitAlt(name);
      return { source: rel.slice(0, i), name, base, alt };
    })
    .filter(t => {
      if (RESKIN_BOOKS.has(t.source)) return false;
      if (reskinned.has(`${t.source}/${t.base}`)) return false;
      if (!isSafeSource(t.source)) return false;
      return true;
    });
  console.log(`${tokens.length} usable 5etools tokens`);
  const monsterData = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'monster-data.json'), 'utf8'));

  // Group every token by its base name, ignoring "(Alt)". Keyed on the
  // accent-stripped name because the library files "Deep Rothé" as
  // "Deep Rothe.webp".
  const byBase = new Map();
  for (const t of tokens) {
    const key = sanitize(t.base);
    if (!byBase.has(key)) byBase.set(key, []);
    byBase.get(key).push(t);
  }

  const variants = {};
  let single = 0;

  for (const [monsterName, data] of Object.entries(monsterData)) {
    const candidates = byBase.get(sanitize(monsterName)) || [];
    const seen = new Set();
    const entries = [];

    const add = (source, name, kind) => {
      const key = `${source}/${sanitize(name)}`;
      if (seen.has(key)) return;
      seen.add(key);
      entries.push({ source, name, kind });
    };

    add(data.source, monsterName, 'canonical');

    for (const t of candidates) {
      add(t.source, t.name, t.alt ? 'alt' : 'reprint');
    }

    entries.sort((a, b) => {
      const rank = e => (e.kind === 'canonical' ? 0 : e.kind === 'alt' ? 1 : 2);
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      return bookName(a.source).localeCompare(bookName(b.source));
    });

    if (entries.length > 1) variants[monsterName] = entries;
    else single++;
  }

  // ---- variety tier ----
  let variety = {};
  let varietyMonsters = 0;
  let varietyTokens = 0;
  try {
    const tmtTree = await fetchTree(TMT_TREE_URL, 'too-many-tokens-tree.json', 'too-many-tokens');
    const tmtPaths = tmtTree.tree.map(t => t.path);
    const fullIndex = buildVarietyIndex(tmtPaths);

    // Only keep monsters the extension actually offers.
    for (const name of Object.keys(monsterData)) {
      if (fullIndex[name]) {
        variety[name] = fullIndex[name];
        varietyMonsters++;
        for (const [, idx] of fullIndex[name]) {
          varietyTokens += Array.isArray(idx) ? idx.length : Math.max(idx, 1);
        }
      }
    }
    console.log(`${varietyMonsters} monsters have variety tokens (${varietyTokens} tokens)`);
  } catch (err) {
    console.warn(`variety tier skipped: ${err.message}`);
    variety = {};
  }

  const out = {
    _generated: new Date().toISOString().slice(0, 10),
    _note: 'Alternate token art. Index 0 is always the canonical token. "official" = same stat block reprinted elsewhere; "variety" = alternate interpretations from TooManyTokens-DnD.',
    _sources: {
      official: 'https://github.com/5etools-mirror-2/5etools-img',
      variety: 'https://github.com/IsThisMyRealName/too-many-tokens-dnd',
    },
    books: {},
    monsters: variants,
    variety,
  };

  for (const entries of Object.values(variants)) {
    for (const e of entries) out.books[e.source] = bookName(e.source);
  }

  const outPath = path.join(ROOT, 'public', 'token-variants.json');
  fs.writeFileSync(outPath, JSON.stringify(out));
  const total = Object.keys(monsterData).length;
  const kb = (fs.statSync(outPath).size / 1024).toFixed(0);
  console.log(`${total - single} of ${total} monsters have 2+ official tokens`);
  console.log(`${single} monsters have only one official token`);
  console.log(`wrote ${path.relative(ROOT, outPath)} (${kb} KB)`);

  // Coverage summary.
  let both = 0, neither = 0;
  for (const name of Object.keys(monsterData)) {
    const a = Boolean(variants[name]);
    const b = Boolean(variety[name]);
    if (a && b) both++;
    if (!a && !b) neither++;
  }
  console.log(`coverage: ${total - neither}/${total} monsters have 2+ tokens from some tier`);
  console.log(`  ${both} have both tiers`);

  for (const m of ['Veteran', 'Guard', 'Bandit']) {
    const o = variants[m] ? variants[m].length : 0;
    const v = variety[m]
      ? variety[m].reduce((sum, [, idx]) => sum + (Array.isArray(idx) ? idx.length : Math.max(idx, 1)), 0)
      : 0;
    console.log(`  ${m}: official=${o} variety=${v}`);
  }
}

main().catch(err => { console.error(err); process.exit(1); });
