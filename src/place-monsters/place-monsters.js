import OBR, { buildImage } from '@owlbear-rodeo/sdk';
import Monster from './monster.js';
import {
  loadVariantIndex,
  artOptions,
  varietyCount,
  VariantPicker,
  describeSummon
} from './variants.js';

const ID = 'dev.pages.instant-summons';
const toolID = `${ID}/tool`;

export const METADATA_KEY = `${ID}/metadata`;

// One picker for the whole session so that "random" keeps handing out
// different art while the scene is open.
const picker = new VariantPicker();

function roundCoordinate(coordinate, evenNumSquares, squareSize) {
  // decides rounding strategy based on whether token takes up an even number of squares or not
  if (evenNumSquares) {
    const closestSquareSide = Math.round(coordinate / squareSize) * squareSize;
    return closestSquareSide;
  } else {
    const roundedDownSquareSide = Math.floor(coordinate / squareSize) * squareSize;
    return roundedDownSquareSide + (squareSize / 2.0);
  }
}

function getRoundedPosition(pointerPosition, evenNumSquares, squareSize) {
  return {
    x: roundCoordinate(pointerPosition.x, evenNumSquares, squareSize),
    y: roundCoordinate(pointerPosition.y, evenNumSquares, squareSize)
  };
}

function buildMonsterImage(monster, pointerPosition, squareSize) {
  return buildImage(
    {
      height: monster.height(),
      width: monster.width(),
      url: monster.imageUrl(),
      mime: 'image/webp',
    },
    {
      dpi: monster.dpi(),
      offset: monster.offset()
    }
  )
    .layer('CHARACTER')
    .name(monster.displayName)
    .plainText(monster.displayName)
    .position(getRoundedPosition(pointerPosition, monster.evenNumSquares(), squareSize))
    .metadata({ [METADATA_KEY]: { name: monster.displayName, art: monster.artName, source: monster.artSource } })
    .build();
}

// Whether the GM wants the large alternate-interpretation pool included.
// Defaults to on: that is the whole point of this fork.
function includeVariety(metadata) {
  return metadata.useVariety !== false;
}

// Resolves the art to use for the monster currently in the tool metadata.
// Returns { monster, option } or null when nothing is selected.
//
// The popover and this background page are separate documents with separate
// VariantPicker instances, so any decision the GM made explicitly has to come
// from the shared tool metadata rather than from picker state.
export async function resolveCurrentMonster() {
  const metadata = await OBR.tool.getMetadata(toolID);
  if (!metadata || !metadata.name || !metadata.source || !metadata.size) return null;

  const index = await loadVariantIndex();
  const canonical = { source: metadata.source, name: metadata.name };
  const mode = metadata.variantMode || 'random';

  // A pinned token is used verbatim. It is deliberately NOT looked up in the
  // option list, because toggling "include alternate art" off would otherwise
  // drop a pinned alternate and silently fall back to random art.
  if (mode === 'pinned' && metadata.pinnedArt && metadata.pinnedArt.source && metadata.pinnedArt.name) {
    const option = {
      source: metadata.pinnedArt.source,
      name: metadata.pinnedArt.name,
      folder: metadata.pinnedArt.folder || metadata.name
    };
    return {
      monster: new Monster(metadata.name, metadata.source, metadata.size, option),
      canonical,
      option,
      index
    };
  }

  // Only expand the (potentially huge) variety pool when it can actually be used.
  const wantsVariety = includeVariety(metadata) && varietyCount(index, metadata.name) > 0;
  const useVariety = wantsVariety && mode !== 'default';

  const options = artOptions(index, metadata.name, canonical, useVariety);

  // Sticky is shared through metadata so the popover and the map agree on which
  // token "random once" actually chose.
  if (mode === 'sticky' && metadata.stickyArt && metadata.stickyArt.source && metadata.stickyArt.name) {
    const sticky = options.find(o => o.source === metadata.stickyArt.source && o.name === metadata.stickyArt.name);
    if (sticky) {
      return {
        monster: new Monster(metadata.name, metadata.source, metadata.size, sticky),
        canonical,
        option: sticky,
        index
      };
    }
  }

  const option = picker.pick(mode, metadata.name, options);

  // Record the first sticky choice so the popover can show it.
  if (mode === 'sticky' && !metadata.stickyArt) {
    OBR.tool.setMetadata(toolID, { stickyArt: { source: option.source, name: option.name } }).catch(() => { });
  }

  return {
    monster: new Monster(metadata.name, metadata.source, metadata.size, option),
    canonical,
    option,
    index
  };
}

// Constructs the image of the monster currently in the extension metadata
// and places it at the square that was clicked.
export default async function placeCurrentMonster(pointerPosition) {
  const squareSize = await OBR.scene.grid.getDpi();
  const resolved = await resolveCurrentMonster();

  if (!resolved) {
    OBR.notification.show('No monster selected yet. Pick one with the Choose Monster tool.');
    return;
  }

  const { monster, canonical, option, index } = resolved;
  const monsterImage = buildMonsterImage(monster, pointerPosition, squareSize);
  await OBR.scene.items.addItems([monsterImage]);

  const label = describeSummon(monster.displayName, option, canonical, index);
  if (option.source !== canonical.source || option.name !== canonical.name) {
    OBR.notification.show(`Summoned ${label}`);
  }
}
