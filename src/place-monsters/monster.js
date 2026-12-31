import { artUrl } from './variants.js';

const TOKEN_BASE = 'https://raw.githubusercontent.com/5etools-mirror-2/5etools-img/refs/heads/main/bestiary/tokens';

// How many grid squares each creature size occupies.
const NUM_SQUARES = {
  'T': 1,
  'S': 1,
  'M': 1,
  'L': 2,
  'H': 3,
  'G': 4
};

// Pixel size of 5etools art per creature size. The art library ships
// correctly-sized files for these, so this doubles as a fallback when the
// real image dimensions are not known yet.
const FIVEETOOLS_PIXEL_SIZE = {
  'T': 280,
  'S': 280,
  'M': 280,
  'L': 560,
  'H': 560,
  'G': 560
};

function sanitizedName(name) {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function canonicalImageUrl(source, name, monsterName) {
  return artUrl({ source, name }, TOKEN_BASE, monsterName);
}

export { TOKEN_BASE, NUM_SQUARES, FIVEETOOLS_PIXEL_SIZE };

// Cache of measured image dimensions, keyed by URL. Measuring costs one HEAD
// request per distinct image, which is fine because summoning is a deliberate
// user action and the result is reused for the rest of the session.
const dimensionCache = new Map();

// Reads the intrinsic width/height of a webp by parsing its header. Avoids
// decoding the image twice (once to measure, once to display).
//
// Uses DataView rather than Buffer so this runs in the browser as well as Node.
export function webpDimensions(buffer) {
  if (!buffer || buffer.byteLength < 30) return null;
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);

  if (chunk === 'VP8L') {
    const bits = view.getUint32(21, true);
    return { width: (bits & 0x3FFF) + 1, height: ((bits >> 14) & 0x3FFF) + 1 };
  }
  if (chunk === 'VP8X') {
    return {
      width: bytes[24] + (bytes[25] << 8) + (bytes[26] << 16) + 1,
      height: bytes[27] + (bytes[28] << 8) + (bytes[29] << 16) + 1,
    };
  }
  if (chunk === 'VP8 ') {
    return {
      width: view.getUint16(26, true) & 0x3FFF,
      height: view.getUint16(28, true) & 0x3FFF,
    };
  }
  return null;
}

// Measures a token image, or returns null if it cannot be read.
// Results are cached for the session.
export async function measureImage(url) {
  if (dimensionCache.has(url)) return dimensionCache.get(url);

  try {
    const res = await fetch(url);
    if (!res.ok) {
      dimensionCache.set(url, null);
      return null;
    }
    const buffer = new Uint8Array(await res.arrayBuffer());
    const size = webpDimensions(buffer);
    dimensionCache.set(url, size);
    return size;
  } catch {
    dimensionCache.set(url, null);
    return null;
  }
}

export default class Monster {
  // art is an optional { source, name } pair picked from the variant list.
  // When omitted the canonical token for this monster is used.
  constructor(name, source, size, art) {
    this.name = name;
    this.source = source;
    this.size = size;
    this.art = art || { source, name };
    // Real pixel dimensions of the art, once measured. Null until then.
    this.measured = null;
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

  // Measures the art so the token footprint can be derived from the real image
  // rather than an assumed size. Safe to call more than once.
  async measure() {
    if (!this.measured) {
      this.measured = await measureImage(this.imageUrl());
    }
    return this.measured;
  }

  get #numSquares() {
    return NUM_SQUARES[this.size] || 1;
  }

  // Intrinsic pixel size of the art. Falls back to the 5etools convention when
  // the image has not been measured (or could not be).
  get pixelWidth() {
    return this.measured ? this.measured.width : FIVEETOOLS_PIXEL_SIZE[this.size];
  }

  get pixelHeight() {
    return this.measured ? this.measured.height : FIVEETOOLS_PIXEL_SIZE[this.size];
  }

  // Dots per inch, chosen so the image occupies exactly #numSquares cells.
  //
  // Owlbear renders an IMAGE at (declaredWidth / dpi) grid cells, so deriving
  // dpi from the REAL image width is what keeps a dragon large and a commoner
  // small. The previous version divided an assumed pixel size by the square
  // count, which rendered too small whenever the art was not that exact size
  // (TooManyTokens art is 256x256 for every creature, including Huge dragons).
  dpi() {
    return this.pixelWidth / this.#numSquares;
  }

  evenNumSquares() {
    return this.#numSquares % 2 == 0;
  }

  offset() {
    return {
      x: this.pixelWidth / 2.0,
      y: this.pixelHeight / 2.0
    };
  }

  height() {
    return this.pixelHeight;
  }

  width() {
    return this.pixelWidth;
  }
}

// Kept for callers that only need the sanitised name.
export { sanitizedName };
