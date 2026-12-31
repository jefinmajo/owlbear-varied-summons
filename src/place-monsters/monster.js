import { artUrl } from './variants.js';

const TOKEN_BASE = 'https://raw.githubusercontent.com/5etools-mirror-2/5etools-img/refs/heads/main/bestiary/tokens';

// Token art is 280px per square, so a Huge creature is 3 * 280.
const PIXEL_SIZE = {
  'T': 280,
  'S': 280,
  'M': 280,
  'L': 560,
  'H': 560,
  'G': 560
};

const NUM_SQUARES = {
  'T': 1,
  'S': 1,
  'M': 1,
  'L': 2,
  'H': 3,
  'G': 4
};

function sanitizedName(name) {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function canonicalImageUrl(source, name, monsterName) {
  return artUrl({ source, name }, TOKEN_BASE, monsterName);
}

export { TOKEN_BASE };

export default class Monster {
  // art is an optional { source, name } pair picked from the variant list.
  // When omitted the canonical token for this monster is used.
  constructor(name, source, size, art) {
    this.name = name;
    this.source = source;
    this.size = size;
    this.art = art || { source, name };
  }

  // The creature's own name, regardless of which variant art is showing.
  get displayName() {
    return this.name;
  }

  // Name of the token art currently in use ("Ashen Veteran" for a Veteran).
  get artName() {
    return this.art.name;
  }

  get artSource() {
    return this.art.source;
  }

  // True when the art comes from a different source than the canonical token.
  get isVariant() {
    return this.art.name !== this.name || this.art.source !== this.source;
  }

  imageUrl() {
    return artUrl(this.art, TOKEN_BASE, this.name);
  }

  #pixelSize() {
    return PIXEL_SIZE[this.size];
  }

  #numSquares() {
    return NUM_SQUARES[this.size];
  }

  dpi() {
    return this.#pixelSize() / this.#numSquares();
  }

  evenNumSquares() {
    return this.#numSquares() % 2 == 0;
  }

  offset() {
    return {
      x: this.#pixelSize() / 2.0,
      y: this.#pixelSize() / 2.0
    };
  }

  height() {
    return this.#pixelSize();
  }

  width() {
    return this.#pixelSize();
  }
}

// Kept for callers that only need the sanitised name.
export { sanitizedName };
