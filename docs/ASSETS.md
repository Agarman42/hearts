# Assets

The full inventory, with source and license, is in `docs/ART.md`.

## Sound

There are no audio files. Card, shuffle, and win cues are short tones synthesized in `src/fx.ts` when the player turns Sound on. They are original to this repo. Sound is off on a first visit. A cue plays only after a tap or a keypress in that visit, and only while Sound is on.

## Fonts

`index.html` loads Fraunces and Plus Jakarta Sans from Google Fonts. The font files are not copied into this repo. Both families are published under the SIL Open Font License 1.1.

## Pictures

Table art is original SVG in this repo: six card backs in `public/cards/`, cloth in `public/textures/` (`wood.svg`, `damask.svg`, `baize.svg`, `linen.svg`, `weave.svg`), and the 32 portraits in `public/characters/`. `scripts/generate-art.mjs` draws them. The license statement is `docs/ART-LICENSE.md`.

`public/icons/icon.svg` is an original drawing in this repo. The PNG icons next to it are rasterized from that SVG by `scripts/generate-icons.mjs`.
