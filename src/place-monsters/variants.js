// Decides which piece of token art to use for a given monster.
//
// The variant index (public/token-variants.json) is built by
// scripts/build-variants.mjs and has two tiers, both keyed by the exact stat
// block name so a summoned Veteran is always a Veteran:
//
//   monsters: { Guard: [ {source:'MM', name:'Guard', kind:'canonical'}, ... ] }
//     "official" art - the same stat block reprinted in another sourcebook,
//     plus explicit "(Alt)" entries. Small, fully enumerated.
//
//   variety: { Guard: [ ["GuardHumanMaleMelee", 12], ... ] }
//     Compact encoding of the TooManyTokens-DnD library: each entry is a
//     filename prefix plus either a count (1..n) or an explicit index list for
//     the few families with gaps. Expanding this naively would be ~912 KB of
//     JSON; kept compact it is ~37 KB, and we only expand the ONE monster the
//     GM is currently looking at.
//
// Index 0 of every official list is always the canonical token, so a missing or
// stale index never breaks summoning.

// Absolute '/token-variants.json' would resolve against the origin root, which
// breaks when the extension is hosted under a subpath (GitHub Pages project
// sites). Resolve relative to the current page instead.
//
// Guarded for the Node test harness, which imports this module without a DOM.
function assetUrl(file) {
  if (typeof document !== 'undefined' && document.baseURI) {
    return new URL(file, document.baseURI).href;
  }
  return `/${file}`;
}

const VARIANTS_URL = () => assetUrl('token-variants.json');
const TMT_BASE = 'https://raw.githubusercontent.com/IsThisMyRealName/too-many-tokens-dnd/main';

// How many tokens of the same creature we remember per scene, so that summoning
// three guards gives three different guards.
const RECENT_MEMORY = 24;

let indexPromise = null;

export function loadVariantIndex() {
  if (!indexPromise) {
    indexPromise = fetch(VARIANTS_URL())
      .then(response => (response.ok ? response.json() : { books: {}, monsters: {}, variety: {} }))
      .catch(() => ({ books: {}, monsters: {}, variety: {} }));
  }
  return indexPromise;
}

export function variantsFor(index, name) {
  return (index && index.monsters && index.monsters[name]) || [];
}

export function bookName(index, source) {
  return (index && index.books && index.books[source]) || source;
}

// Expands one monster's compact variety families into concrete art options.
// Called per selection, not for the whole index.
//
// The index is generated data served from our own origin, so this is about
// robustness rather than trust: a stale or malformed file should degrade to
// "no alternates" instead of throwing in the middle of a summon.
export function varietyOptions(index, name) {
  const families = (index && index.variety && index.variety[name]) || [];
  if (!Array.isArray(families)) return [];
  const options = [];

  const push = tokenName => options.push({ source: 'TMT', name: tokenName, folder: name });

  for (const family of families) {
    if (!Array.isArray(family) || family.length < 2) continue;
    const [prefix, indices] = family;
    if (typeof prefix !== 'string') continue;

    if (Array.isArray(indices)) {
      for (const i of indices) {
        if (Number.isFinite(i)) push(`${prefix} (${i})`);
      }
    } else if (indices === 0) {
      // Single file with no numeric suffix.
      push(prefix);
    } else if (Number.isFinite(indices) && indices > 0) {
      for (let i = 1; i <= indices; i++) push(`${prefix} (${i})`);
    }
  }

  return options;
}

// Number of variety tokens available without expanding the list.
export function varietyCount(index, name) {
  const families = (index && index.variety && index.variety[name]) || [];
  if (!Array.isArray(families)) return 0;
  let total = 0;
  for (const family of families) {
    if (!Array.isArray(family) || family.length < 2) continue;
    const [, indices] = family;
    if (Array.isArray(indices)) total += indices.length;
    else if (Number.isFinite(indices)) total += Math.max(indices, 1);
  }
  return total;
}

export function hasVariety(index, name) {
  return varietyCount(index, name) > 0;
}

// Builds the flat, de-duplicated list of art options for a monster, always
// starting with the canonical token.
//
// includeVariety pulls in the (large) alternate-interpretation pool.
export function artOptions(index, name, canonical, includeVariety = false) {
  const options = [];
  const seen = new Set();

  const add = (source, tokenName, folder) => {
    const key = `${source}/${tokenName}`;
    if (seen.has(key)) return;
    seen.add(key);
    options.push(folder ? { source, name: tokenName, folder } : { source, name: tokenName });
  };

  add(canonical.source, canonical.name);
  for (const entry of variantsFor(index, name)) add(entry.source, entry.name);
  if (includeVariety) {
    for (const entry of varietyOptions(index, name)) add(entry.source, entry.name, entry.folder);
  }

  return options;
}

// Deterministic hash so a monster's preview art stays put between popover opens.
function hashKey(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Modes:
//   'random'  - a different token each summon, avoiding recent repeats
//   'sticky'  - one token chosen at random, then kept for that monster
//   'default' - always the canonical token (original extension behaviour)
//   'pinned'  - a specific token the GM picked by hand
export const MODES = ['random', 'sticky', 'default', 'pinned'];

export class VariantPicker {
  constructor() {
    this.recent = new Map();   // monster name -> array of recent art keys
    this.sticky = new Map();   // monster name -> art key
    this.pinned = new Map();   // monster name -> art key
  }

  static key(option) {
    return `${option.source}/${option.name}`;
  }

  #remember(name, key) {
    const list = this.recent.get(name) || [];
    list.push(key);
    while (list.length > RECENT_MEMORY) list.shift();
    this.recent.set(name, list);
  }

  #recentlyUsed(name, key, windowSize) {
    const list = this.recent.get(name);
    if (!list) return false;
    const window = list.slice(-Math.min(windowSize, list.length));
    return window.includes(key);
  }

  setPinned(name, option) {
    this.pinned.set(name, VariantPicker.key(option));
  }

  clearPinned(name) {
    this.pinned.delete(name);
  }

  isPinned(name) {
    return this.pinned.has(name);
  }

  rerollSticky(name) {
    this.sticky.delete(name);
    this.recent.delete(name);
  }

  // options must be non-empty and start with the canonical token.
  pick(mode, name, options) {
    if (options.length === 1) {
      this.#remember(name, VariantPicker.key(options[0]));
      return options[0];
    }

    if (mode === 'default') {
      this.#remember(name, VariantPicker.key(options[0]));
      return options[0];
    }

    if (mode === 'pinned') {
      const pinnedKey = this.pinned.get(name);
      const found = pinnedKey && options.find(o => VariantPicker.key(o) === pinnedKey);
      const choice = found || this.#randomAvoiding(name, options);
      this.#remember(name, VariantPicker.key(choice));
      return choice;
    }

    if (mode === 'sticky') {
      const stickyKey = this.sticky.get(name);
      const existing = stickyKey && options.find(o => VariantPicker.key(o) === stickyKey);
      if (existing) {
        this.#remember(name, VariantPicker.key(existing));
        return existing;
      }
      const choice = this.#randomAvoiding(name, options);
      this.sticky.set(name, VariantPicker.key(choice));
      this.#remember(name, VariantPicker.key(choice));
      return choice;
    }

    // 'random' and any unknown mode
    const choice = this.#randomAvoiding(name, options);
    this.#remember(name, VariantPicker.key(choice));
    return choice;
  }

  // Picks uniformly at random, then prefers anything not used in the last few
  // summons of this monster.
  //
  // The lookback has to stay smaller than the pool: with a 2-token pool, a
  // 3-deep history covers every option and the "avoid" filter would always
  // come up empty, which is how you end up repeating art anyway.
  #randomAvoiding(name, options) {
    const windowSize = Math.min(2, options.length - 1);
    const fresh = options.filter(o => !this.#recentlyUsed(name, VariantPicker.key(o), windowSize));
    const pool = fresh.length > 0 ? fresh : options;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Stable default used for previews and for the popover's initial selection.
  preview(mode, name, options) {
    if (mode === 'default' || options.length === 1) return options[0];

    if (mode === 'pinned') {
      const pinnedKey = this.pinned.get(name);
      const found = pinnedKey && options.find(o => VariantPicker.key(o) === pinnedKey);
      if (found) return found;
    }

    if (mode === 'sticky') {
      const stickyKey = this.sticky.get(name);
      const existing = stickyKey && options.find(o => VariantPicker.key(o) === stickyKey);
      if (existing) return existing;
    }

    // Anything stable per monster beats a thumbnail that reshuffles on reopen.
    const index = hashKey(name) % options.length;
    return options[index];
  }
}

// Resolves the URL for a token option.
//   official: 5etools path layout
//   TMT:      <Monster>/<Prefix> (n).webp, one folder per stat block
export function artUrl(option, officialBase, monsterName) {
  if (option.source === 'TMT') {
    const folder = option.folder || monsterName || '';
    const encoded = encodeURIComponent(option.name);
    return folder
      ? `${TMT_BASE}/${encodeURIComponent(folder)}/${encoded}.webp`
      : `${TMT_BASE}/${encoded}.webp`;
  }
  const safe = option.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return `${officialBase}/${option.source}/${encodeURIComponent(safe)}.webp`;
}

// Shared label used in notifications, e.g. "Guard (Monster Manual 2024)".
export function describeSummon(name, option, canonical, index) {
  if (option.source === canonical.source && option.name === canonical.name) return name;
  if (option.source === 'TMT') return name;
  const book = index ? bookName(index, option.source) : option.source;
  return `${name} (${book})`;
}
