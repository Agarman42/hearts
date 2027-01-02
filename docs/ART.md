# Art inventory

Every image, texture, font, and icon Card Parlour ships, with source and license after the 0.3.112 replacement and the 0.3.113 portrait fixes. Unknown-license pictures from the first commit on 9 Jul 2026 are gone. New table art is original SVG drawn in this repo by `scripts/generate-art.mjs`.

## Fonts

| Asset | Source | License |
| --- | --- | --- |
| Fraunces | Loaded at runtime from Google Fonts in `index.html` and the rules pages. Not vendored. | SIL Open Font License 1.1 |
| Plus Jakarta Sans | Same Google Fonts stylesheet. Not vendored. | SIL Open Font License 1.1 |
| System fallbacks | `system-ui`, `Segoe UI`, `Georgia`, `Times New Roman`, `ui-monospace` | Device fonts. Not shipped in the repo. |

No font files live in this repository.

## Icons

| Asset | Source | License |
| --- | --- | --- |
| `public/icons/icon.svg` | Original drawing in this repo. Gold chip, felt, and suit marks. | Original work of this project |
| `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-192.png`, `icon-maskable-512.png`, `apple-touch-icon.png`, `favicon-32.png` | Rasterized from `icon.svg` by `scripts/generate-icons.mjs` | Original work of this project |

## Table art

| Asset | Source | License |
| --- | --- | --- |
| `public/cards/back.svg` | Original vector card back. Navy field, gold lattice, compass of suit marks. Drawn by `scripts/generate-art.mjs`. | Original work of this project |
| `public/cards/back-gold.svg`, `back-rose.svg`, `back-navy.svg`, `back-emerald.svg`, `back-midnight.svg` | Original vector backs in the same lattice family. | Original work of this project |
| `public/textures/wood.svg` | Original vector walnut grain for the table rail, Home, Settings, and Stats. | Original work of this project |
| `public/textures/damask.svg` | Original fine low-contrast weave for the navy felt. No grid and no large motif. | Original work of this project |
| `public/textures/baize.svg` | Original fine low-contrast weave for the green felt and the Home cloth. | Original work of this project |
| `public/textures/linen.svg` | Original fine low-contrast weave for the sand felt. | Original work of this project |
| `public/textures/weave.svg` | Original fine low-contrast weave for the other felts, Stats, and Settings. | Original work of this project |
| `public/characters/*.svg` (32 files) | Original circular SVG portraits, one per seat character, same gold rim and flat illustration style. | Original work of this project |

The 32 portrait ids are ace, queen, fox, wolf, raven, rose, diamond, jester, comet, neon, phantom, dragon, leaf, heart, spade, club, cat, owl, robot, pirate, wizard, skull, fire, star, knight, butterfly, ice, moon, dice, alien, crown, and music.

## CSS and code drawings

These are not image files. They are drawn by CSS or canvas in this repo.

| Surface | Where | License |
| --- | --- | --- |
| Card faces, ranks, and suits | `src/components/CardView.tsx` and `CardView.css` | Original work of this project |
| Gold, rose, navy, emerald, and midnight card backs | `public/cards/back-*.svg`, shown by `CardView.css` | Original work of this project |
| Green, navy, burgundy, purple, teal, crimson, midnight, sand, and black felts | `Table.css` with the original cloth SVGs and a soft vignette | Original work of this project |
| Home card fan | Face-up `CardView` cards | Original work of this project |
| Sound cues | Tones synthesized in `src/fx.ts` | Original work of this project |

## Removed in 0.3.112

| Former file | Why it left |
| --- | --- |
| `public/cards/back.jpg` | First commit, 9 Jul 2026. No license, no EXIF. |
| `public/textures/wood.jpg` | Same. |
| `public/textures/damask.jpg` | Same. |
| `public/characters/*.jpg` (32 files) | Same. |
| `public/vite.svg` | Vite starter mark. Third-party logo, unused by the game. |

## Other pictures in the repo

| Asset | Source | License |
| --- | --- | --- |
| `docs/**/*.png` audit and release screenshots | Captured from this app | Original captures of this project |
| `trumpboxlayout.png` | Layout screenshot committed 17 Jul 2026 | Original capture of this project |
| `artifacts/**/*.png` | Design-review screenshots for this phase | Original captures of this project |

No stock photos, scraped images, or third-party brand marks remain in the shipped app.
