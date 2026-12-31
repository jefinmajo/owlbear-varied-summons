import OBR from '@owlbear-rodeo/sdk';
import { allMonsterNames, findMonster } from './monster-data.js';
import Trie from './trie.js';
import {
  loadVariantIndex,
  artOptions,
  varietyCount,
  bookName,
  VariantPicker,
  MODES
} from '/src/place-monsters/variants.js';
import { canonicalImageUrl } from '/src/place-monsters/monster.js';

const ID = 'dev.pages.instant-summons';
const popoverID = `${ID}/popover`;
const toolID = `${ID}/tool`;

// How many tiles to render at once. Some monsters have 1,000+ variety tokens,
// so the grid is capped and a "show more" row pages through the rest.
const PAGE_SIZE = 48;

const MODE_LABELS = {
  random: 'Random each',
  sticky: 'Random once',
  default: 'Same art',
  pinned: 'Picked'
};

const MODE_HINTS = {
  random: 'A different token every time you summon.',
  sticky: 'One random token, kept for every summon of this monster.',
  default: 'Always the original official token art.',
  pinned: 'Always the token you picked below.'
};

let allMonstersTrie = null;
let variantIndex = { books: {}, monsters: {}, variety: {} };
let currentMonster = null;
let picker = new VariantPicker();
let pinnedKey = null;
let showVariety = true;
let renderLimit = PAGE_SIZE;
// The mode to fall back to when a pin is cleared, so pinning does not silently
// disable random art for the next monster.
let lastUnpinnedMode = 'random';
// The sticky token chosen by the map, mirrored from tool metadata.
let sharedSticky = null;

function popoverSetToListHeight(listOffsetHeight, inputFieldOffsetHeight, windowOuterHeight) {
  const emptyHeight = inputFieldOffsetHeight + 15;
  const listHeight = listOffsetHeight + emptyHeight;
  const cutOffListHeight = Math.min(listHeight, windowOuterHeight - 250);
  OBR.popover.setHeight(popoverID, cutOffListHeight);
}

function popoverSetToDetailsHeight() {
  OBR.popover.setHeight(popoverID, 560);
}

async function readMetadata() {
  return (await OBR.tool.getMetadata(toolID)) || {};
}

async function writeMetadata(patch) {
  await OBR.tool.setMetadata(toolID, patch);
}

function keyOf(option) {
  return VariantPicker.key(option);
}

// The token the map will actually place, as far as the popover can know.
// Sticky and pinned choices live in tool metadata because the popover and the
// background page are separate documents.
function sharedPreview(options) {
  const mode = currentMonster ? currentMonster.mode : 'random';

  if (mode === 'sticky' && sharedSticky) {
    const found = options.find(o => keyOf(o) === `${sharedSticky.source}/${sharedSticky.name}`);
    if (found) return found;
  }

  return picker.preview(mode, currentMonster.name, options);
}

function canonicalOf(monster) {
  return { source: monster.source, name: monster.name };
}

function optionsFor(monster) {
  // The grid shows whatever the toggle says, regardless of mode. Hiding
  // alternates in "Same art" mode made the header claim tokens were available
  // while the grid showed only one tile.
  return artOptions(variantIndex, monster.name, canonicalOf(monster), showVariety);
}

function renderModeButtons(mode) {
  const container = document.getElementById('monsterMode');
  const effective = mode === 'pinned' ? 'pinned' : mode;
  container.textContent = MODE_LABELS[effective] || MODE_LABELS.random;

  for (const button of document.querySelectorAll('.mode-button')) {
    const isActive = mode === 'pinned' ? false : button.dataset.mode === mode;
    button.classList.toggle('active', Boolean(isActive));
    button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }

  const hint = document.getElementById('modeHint');
  if (hint) hint.textContent = MODE_HINTS[effective] || MODE_HINTS.random;
}

function renderVarietyToggle() {
  const input = document.getElementById('varietyToggle');
  if (!input) return;
  input.checked = showVariety;

  const note = document.getElementById('varietyNote');
  if (note) {
    note.textContent = showVariety
      ? 'Alternates include AI-generated art from TooManyTokens.'
      : 'Official reprints only.';
  }
}

// Persisting this matters: the summon path reads the same flag, so a toggle
// that only lived in the popover would silently disagree with what gets placed.
async function onVarietyToggle(checked) {
  showVariety = checked;
  renderLimit = PAGE_SIZE;
  await writeMetadata({ useVariety: checked });
  renderVarietyToggle();
  renderDetails();
}

function tileFor(option, canonical, preview) {
  const isCanonical = option.source === canonical.source && option.name === canonical.name;
  const tile = document.createElement('button');
  tile.type = 'button';
  tile.className = 'art-tile';
  if (preview && keyOf(option) === keyOf(preview)) tile.classList.add('preview');
  if (pinnedKey && keyOf(option) === pinnedKey) tile.classList.add('selected');
  if (option.source === 'TMT') tile.classList.add('variety');

  const img = document.createElement('img');
  img.src = canonicalImageUrl(option.source, option.name, currentMonster.name);
  img.alt = option.name;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('error', () => tile.classList.add('broken'));
  tile.appendChild(img);

  const caption = document.createElement('span');
  caption.className = 'art-tile-caption';
  if (isCanonical) caption.textContent = 'Default';
  else if (option.source === 'TMT') caption.textContent = 'Alt';
  else caption.textContent = bookName(variantIndex, option.source);
  tile.appendChild(caption);

  const sub = document.createElement('span');
  sub.className = 'art-tile-book';
  sub.textContent = option.source === 'TMT' ? option.name : option.name;
  tile.appendChild(sub);

  tile.title = `${option.name} — ${option.source === 'TMT' ? 'TooManyTokens' : bookName(variantIndex, option.source)}`;
  tile.addEventListener('click', () => onArtClick(option));
  return tile;
}

function renderArtGrid() {
  const grid = document.getElementById('artGrid');
  grid.replaceChildren();
  if (!currentMonster) return;

  const canonical = canonicalOf(currentMonster);
  const officialCount = artOptions(variantIndex, currentMonster.name, canonical, false).length;
  const varietyTotal = varietyCount(variantIndex, currentMonster.name);
  const options = optionsFor(currentMonster);

  const preview = pinnedKey
    ? options.find(o => keyOf(o) === pinnedKey)
    : sharedPreview(options);

  // Header
  const header = document.createElement('div');
  header.className = 'art-grid-header';

  const label = document.createElement('span');
  if (officialCount <= 1 && varietyTotal === 0) {
    label.textContent = 'Only one official token for this monster';
  } else {
    label.textContent = `${officialCount} official`;
    if (varietyTotal > 0) {
      label.textContent += showVariety ? ` · ${varietyTotal} alternates` : ` · ${varietyTotal} hidden`;
    }
  }
  header.appendChild(label);
  grid.appendChild(header);

  const tiles = document.createElement('div');
  tiles.className = 'art-tiles';

  const visible = options.slice(0, renderLimit);
  for (const option of visible) {
    tiles.appendChild(tileFor(option, canonical, preview));
  }
  grid.appendChild(tiles);

  if (options.length > renderLimit) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'show-more';
    more.textContent = `Show ${Math.min(PAGE_SIZE, options.length - renderLimit)} more (${options.length - renderLimit} left)`;
    more.addEventListener('click', () => {
      renderLimit += PAGE_SIZE;
      renderArtGrid();
    });
    grid.appendChild(more);
  }
}

async function onArtClick(option) {
  if (!currentMonster) return;

  const canonical = canonicalOf(currentMonster);
  const isCanonical = option.source === canonical.source && option.name === canonical.name;

  if (isCanonical) {
    pinnedKey = null;
    picker.clearPinned(currentMonster.name);
    // Restore the mode in use before pinning instead of forcing "Same art",
    // so pinning one monster does not turn off random art for the next.
    const restored = lastUnpinnedMode || 'random';
    await writeMetadata({ variantMode: restored, pinnedArt: null, stickyArt: null });
    currentMonster.mode = restored;
  } else {
    if (currentMonster.mode !== 'pinned') lastUnpinnedMode = currentMonster.mode;
    pinnedKey = keyOf(option);
    picker.setPinned(currentMonster.name, option);
    await writeMetadata({
      variantMode: 'pinned',
      pinnedArt: { source: option.source, name: option.name, folder: option.folder || currentMonster.name },
      stickyArt: null
    });
    currentMonster.mode = 'pinned';
  }

  renderModeButtons(currentMonster.mode);
  renderArtGrid();

  const where = option.source === 'TMT' ? 'alternate' : bookName(variantIndex, option.source);
  OBR.notification.show(`Set ${currentMonster.name} to ${isCanonical ? 'default art' : `${where} art`}.`);
}

async function onModeClick(mode) {
  if (!currentMonster) return;
  if (!MODES.includes(mode)) return;
  if (mode === 'pinned') return;

  pinnedKey = null;
  picker.clearPinned(currentMonster.name);
  // Random mode always rerolls; switching into sticky starts a fresh choice.
  // Both must clear the shared stickyArt, otherwise the placement path keeps
  // using the old token and the popover cannot show the right tile.
  await writeMetadata({ variantMode: mode, pinnedArt: null, stickyArt: null });

  currentMonster.mode = mode;
  renderLimit = PAGE_SIZE;

  renderModeButtons(mode);
  renderArtGrid();
}

function renderDetails() {
  const details = document.getElementById('monsterDetails');
  const title = document.getElementById('monsterTitle');
  const subtitle = document.getElementById('monsterSubtitle');

  if (!currentMonster) {
    details.hidden = true;
    return;
  }

  details.hidden = false;
  title.textContent = currentMonster.name;

  const canonical = canonicalOf(currentMonster);
  const official = artOptions(variantIndex, currentMonster.name, canonical, false).length;
  const variety = varietyCount(variantIndex, currentMonster.name);

  if (official <= 1 && variety === 0) {
    subtitle.textContent = 'No alternate art for this monster';
  } else {
    const parts = [];
    if (official > 1) parts.push(`${official} official tokens`);
    if (variety > 0) parts.push(`${variety} alternates`);
    subtitle.textContent = parts.join(' · ');
  }

  renderModeButtons(currentMonster.mode || 'random');
  renderVarietyToggle();
  renderArtGrid();
}

async function selectMonster(monsterName) {
  const monsterData = await findMonster(monsterName);
  const previous = await readMetadata();

  currentMonster = {
    name: monsterData.name,
    source: monsterData.source,
    size: monsterData.size,
    // Keep the mode the GM was using; only the per-monster pin resets.
    mode: previous.variantMode === 'pinned'
      ? lastUnpinnedMode
      : (MODES.includes(previous.variantMode) ? previous.variantMode : 'random')
  };
  pinnedKey = null;
  sharedSticky = null;
  renderLimit = PAGE_SIZE;

  await writeMetadata({
    name: monsterData.name,
    source: monsterData.source,
    size: monsterData.size,
    variantMode: currentMonster.mode,
    pinnedArt: null,
    stickyArt: null
  });

  renderDetails();
  popoverSetToDetailsHeight();
}

async function onOptionClick(newMonsterName) {
  const inputField = document.getElementById('monsterInputField');
  const autocompleteList = document.getElementById('monsterInputAutocomplete');

  autocompleteList.replaceChildren();
  autocompleteList.hidden = true;
  inputField.value = newMonsterName;

  await selectMonster(newMonsterName);

  OBR.notification.show(`Set monster to ${newMonsterName}. Double click on the map to place.`);
}

function autocomplete(inputField, autocompleteList, optionsTrie) {
  const inputText = inputField.value;
  autocompleteList.replaceChildren();

  if (inputText.length === 0) {
    autocompleteList.hidden = true;
    return;
  }

  autocompleteList.hidden = false;

  for (let match of optionsTrie.prefixMatches(inputText)) {
    const matchElement = document.createElement('DIV');

    const matchStartIndex = match.toUpperCase().indexOf(inputText.toUpperCase());
    const matchEndIndex = matchStartIndex + inputText.length;
    const beforeMatch = match.substring(0, matchStartIndex);
    const duringMatch = match.substring(matchStartIndex, matchEndIndex);
    const afterMatch = match.substring(matchEndIndex);

    // Built with text nodes rather than innerHTML: monster names come from
    // monster-data.json, and a name containing markup should render literally
    // instead of being parsed as HTML.
    if (beforeMatch) matchElement.appendChild(document.createTextNode(beforeMatch));
    const bold = document.createElement('b');
    bold.textContent = duringMatch;
    matchElement.appendChild(bold);
    if (afterMatch) matchElement.appendChild(document.createTextNode(afterMatch));

    matchElement.addEventListener('click', async function () {
      onOptionClick(match);
    });

    autocompleteList.appendChild(matchElement);
  }

  popoverSetToListHeight(autocompleteList.offsetHeight, inputField.offsetHeight, window.outerHeight);
}

OBR.onReady(async () => {
  const allMonsters = await allMonsterNames();
  allMonstersTrie = new Trie(allMonsters);

  variantIndex = await loadVariantIndex();

  const inputField = document.getElementById('monsterInputField');
  const autocompleteList = document.getElementById('monsterInputAutocomplete');

  const metadata = await readMetadata();
  showVariety = metadata.useVariety !== false;

  if (metadata && metadata.name && metadata.source && metadata.size) {
    currentMonster = {
      name: metadata.name,
      source: metadata.source,
      size: metadata.size,
      mode: metadata.variantMode && MODES.includes(metadata.variantMode)
        ? metadata.variantMode
        : 'random'
    };
    pinnedKey = metadata.variantMode === 'pinned' && metadata.pinnedArt
      ? `${metadata.pinnedArt.source}/${metadata.pinnedArt.name}`
      : null;
    sharedSticky = metadata.stickyArt || null;
    if (metadata.variantMode && metadata.variantMode !== 'pinned') {
      lastUnpinnedMode = metadata.variantMode;
    }

    inputField.value = metadata.name;
    renderDetails();
    popoverSetToDetailsHeight();
  }

  for (const button of document.querySelectorAll('.mode-button')) {
    button.addEventListener('click', () => onModeClick(button.dataset.mode));
  }

  const varietyToggle = document.getElementById('varietyToggle');
  if (varietyToggle) {
    varietyToggle.checked = showVariety;
    varietyToggle.addEventListener('change', () => onVarietyToggle(varietyToggle.checked));
  }
  renderVarietyToggle();

  inputField.focus({ focusVisible: true });

  inputField.addEventListener('input', function () {
    autocomplete(inputField, autocompleteList, allMonstersTrie);
  });
});
