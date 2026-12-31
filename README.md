# Varied Summons - Owlbear Rodeo Extension

Instantly summon DnD 5e monster tokens onto your battlemap, with **alternate token
art per stat block**.

This is a fork of [Instant Summons](https://github.com/christian-doucette/owlbear-instant-summons)
by Christian Doucette. The original always uses the single canonical token for a
monster. This version can pick a different official illustration each time you
summon, so a fight with six guards does not look like six clones.## What counts as a variant

Variants come in two tiers. **Both are keyed on the exact stat block name**, so a
summoned `Veteran` is always a `Veteran` — never an `Ashen Veteran`.

### Official tier

The same stat block illustrated differently:

- **Reprints.** 5etools ships separate art per sourcebook, so `Guard` from the
  2014 Monster Manual and `Guard` from the 2024 Monster Manual are two
  illustrations of the same stat block.
- **Explicit alternate art.** Entries like `Myconid Adult (Alt)`.

Related-but-different creatures are deliberately **not** pooled. `Ashen Veteran`,
`Veteran of the Gauntlet` and `Warrior Veteran` are their own stat blocks with
their own art. Likewise `Guard Drake` is not a `Guard`, and crossover reskins
(`Guard (Stranger Things)`) are excluded.

612 of the 711 monsters have 2+ official tokens.

### Variety tier

The [TooManyTokens-DnD](https://github.com/IsThisMyRealName/too-many-tokens-dnd)
library (MIT, 16k AI-generated tokens) files its art one folder per stat block.
Those folders are matched by exact name too, so `Veteran/` supplies 299 alternate
Veterans — 11 ancestries × melee/ranged × variations.

This tier is what makes the humanoids work. `Veteran`, `Thug` and `Tribal Warrior`
have exactly one official token each, but 299, 353 and 362 alternates.

Toggle it off with the **Include alternate art** checkbox if you only want official
art. That choice is saved to the tool metadata, so it applies to what actually
gets summoned and survives closing the popover.

**Combined: 667 of 711 monsters (93.8%) have 2+ tokens.**

Filtering applied to this tier: NSFW art is dropped, and files that don't belong
to their folder's stat block (`Frog/Toad (1).webp`, `Knight/KightHalfling…`) are
rejected.

## Staying lightweight

The original extension was one 54 KB JSON file. This fork adds one more, and the
naive way to do it would have been ~441 KB of file paths.

Instead the variety tier stores `prefix + count` rather than every filename, and
expands lazily — only the one monster you're looking at.

| | Original | This fork |
| --- | --- | --- |
| Payload | 54 KB (5.3 KB gz) | 176 KB (**23.9 KB gz**) |
| JSON.parse | ~0.3 ms | **0.7 ms** |
| Per-summon expansion | — | **0.01 ms** (worst case, 1009 tokens) |
| Images loaded | 1 | 48 per page, lazy |

The popover renders 48 tiles at a time with a "show more" row, so a 1,000-token
pool never requests 1,000 images. Summoning itself costs the same as before: one
image URL, no extra requests.

In practice that's a ~19 KB gzipped addition to a file that was already loading.

## Usage

Pick a monster from the dropdown, choose how you want its art varied, then double
click a square to summon it.

Three modes:

| Mode | Behaviour |
| --- | --- |
| **Random each** | A different official token every summon. Never repeats the previous one. |
| **Random once** | One token picked at random, then kept for that monster. |
| **Same art** | Always the canonical token - identical to the original extension. |

You can also click any token in the grid to **pin** it, which overrides the mode
and always summons that specific illustration. Click the first (default) token to
unpin.

**Include alternate art** adds the variety tier to the pool. It is on by default;
uncheck it to restrict summoning to official reprints only.

The **Reroll Token Art** tool action reports which token the next summon will use.

The mode is remembered across monster changes, and pinned art is stored per
monster in the tool metadata, so it survives closing the popover.

## Installing

Paste this into Owlbear Rodeo under **Settings → Extensions → Add Custom
Extension**:

```
https://jefinmajo.github.io/owlbear-varied-summons/manifest.json
```

The extension is GM-only, matching the original (the monster list is a spoiler).
Rooms you already created also need it enabled under **Room settings →
Extensions**.

That URL is the live GitHub Pages deployment. To host your own, see
[DEPLOY.md](DEPLOY.md).

## Deploying

The build produces relative asset paths so it works at a domain root or under a
subpath. The manifest is the one exception: Owlbear resolves its paths
inconsistently, so it is rewritten with fully qualified URLs at deploy time.

```
npm run build
node scripts/write-manifest.mjs https://<your-base>
node scripts/check-deploy.mjs https://<your-base>
```

`check-deploy.mjs` HEAD-checks every asset and flags root-absolute paths, which
otherwise fail silently: the manifest loads, but the background page never
registers its tool, so the extension appears installed with no sidebar icon.

## Running Locally

```
npm install
npm run dev
```

Then add `http://localhost:5173/manifest.json` as a custom extension in Owlbear.

### Previewing the picker UI without Owlbear

```
npm run dev:ui
```

This serves the popover in a normal browser with the Owlbear SDK stubbed out.
Append `?monster=Guard` to preview a specific creature, and `&mode=sticky` to
preview a mode.

```
npm run build      # production build
npm run lint       # eslint over src/
npm test           # 57 headless checks (variant logic, toggle, shared state)
npm run benchmark  # payload size and per-summon cost
npm run check-urls # HEAD-check every token URL in the index
```

### Interactive checks

With `npm run dev:ui` running in another terminal:

```
node scripts/e2e.mjs
```

This drives the popover in headless Chrome and verifies the things static tests
cannot: that clicking a tile actually pins it, that the pin survives toggling
alternates off, that the toggle persists, and that pagination works.

## Regenerating the variant index

`public/token-variants.json` is generated, not hand-written:

```
npm run variants
```

It reads the [5etools image library](https://github.com/5etools-mirror-2/5etools-img)
and [TooManyTokens-DnD](https://github.com/IsThisMyRealName/too-many-tokens-dnd)
trees (both cached in `.cache/`) and cross-references `public/monster-data.json`.
To change which creatures count as variants, edit the rules in
`scripts/build-variants.mjs`.

Useful companions:

```
npm run check-urls          # HEAD-check every token URL in the index
node scripts/contact-sheet.mjs "Guard" "Commoner"   # visual contact sheet
```

## How it fits together

| File | Role |
| --- | --- |
| `scripts/build-variants.mjs` | Builds the variant index from the 5etools library |
| `src/place-monsters/variants.js` | Variant selection, modes, recent-repeat memory |
| `src/place-monsters/monster.js` | Token geometry (size, dpi, offset) and URLs |
| `src/place-monsters/place-monsters.js` | Builds and places the image item |
| `src/choose-monster/autocomplete.js` | Popover: search, mode buttons, art grid |

Token art is 280x280 per square, so a Huge creature is rendered at 3x280 with a
matching dpi, exactly as in the original.

## Credits

- Original extension: [Christian Doucette](https://github.com/christian-doucette)
- Official token art: [5etools](https://github.com/5etools-mirror-2/5etools-img),
  which mirrors Wizards of the Coast artwork.
- Alternate token art: [TooManyTokens-DnD](https://github.com/IsThisMyRealName/too-many-tokens-dnd)
  by Jonathan Held, MIT licensed.

No artwork is redistributed here — the extension links to both libraries at
runtime.

## Licence

MIT, inherited from the original. See `LICENSE`.
