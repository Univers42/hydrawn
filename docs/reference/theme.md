# Theme: the board in a host's look

What a page that mounts the board (`@hydrawn/board`, `mountBoard`) can restyle, and how.
The app itself sets none of this and keeps its own look: a green accent, and the material
under "What the chrome is made of".

## The contract

A host sets CSS custom properties on the element it mounts the board into (the shadow host,
or any ancestor of it). Each is read by one token in `apps/web/src/lib/board/board.css`,
which keeps the app's own value when the property is unset:

| Host property             | Token it fills    | Drawn with it                                         |
| ------------------------- | ----------------- | ----------------------------------------------------- |
| `--hydrawn-surface`       | `--surface`       | panels, menus, dialogs; **the canvas's paper**        |
| `--hydrawn-ink`           | `--ink`           | text and icons; **the default stroke of a new shape** |
| `--hydrawn-line`          | `--line`          | borders and separators; **the canvas's grid**         |
| `--hydrawn-accent`        | `--accent`        | what is chosen; **the canvas's accent**               |
| `--hydrawn-accent-subtle` | `--accent-subtle` | the fill behind an active item                        |
| `--hydrawn-muted`         | `--muted`         | secondary text                                        |
| `--hydrawn-fg-strong`     | `--fg-strong`     | headings                                              |
| `--hydrawn-bg`            | `--bg`            | wells and inputs                                      |
| `--hydrawn-bg-hover`      | `--bg-hover`      | a hovered row or button                               |
| `--hydrawn-canvas`        | `--canvas`        | the page behind a board that has not loaded           |
| `--hydrawn-danger`        | `--danger`        | destructive actions                                   |
| `--hydrawn-radius`        | `--radius`        | corner radius of the chrome, and the most any has     |
| `--hydrawn-font`          | `font-family`     | the chrome's typeface                                 |

`apps/web/src/lib/board/boardTokens.test.ts` holds the list: a token added to the table
without a host property, or a host property the table does not name, fails it.

Four tokens are ours and read a property of that list, so a host sets nothing more:

| Token           | Reads              | Drawn with it                                      |
| --------------- | ------------------ | -------------------------------------------------- |
| `--fill`        | `--hydrawn-accent` | a filled button, under white                       |
| `--accent-text` | `--hydrawn-accent` | the words of a chosen choice, a link, a category   |
| `--danger-fill` | `--hydrawn-danger` | a filled button that deletes or stops, under white |
| `--focus`       | `--ink`            | the ring round what has the keys                   |

A host that sets its accent is drawn in it alone, and sees to it that white and its own
surface are both read against it. `--good` and `--warn` (live, connecting) follow no host.

## What the chrome is made of

Two things, and which one a part is says whether the drawing shows through it
(`draw-chrome.css` › `.draw-panel`, the tokens under "Glass" in `board.css`).

- **A bar is glass.** The tool bar, the zoom bar, the round buttons of the header and the
  chip with one's name: a tinted, blurred capsule (`--glass-clear`, `--glass-blur`) with an
  edge (`--glass-ring`) and a lit lip along its top (`--glass-rim`). It holds icons, and an
  icon is read through a tint of 0.64.
- **Everything that holds words is a sheet.** A panel, a menu, a popover, a dialog, the
  timeline: opaque, `--chrome`, with the same edge, lip and shadow. Nothing is read through
  words. `--chrome` is the host's surface where a host set one; in the app's dark theme it
  is a shade lighter than the paper.
- **On a phone nothing is glass.** A blur of what is under a bar is computed again on every
  frame the drawing changes, so `.draw-chrome.phone` makes `--glass-clear` the sheet and
  `--glass-blur` nothing, and every bar of a phone is a sheet.
- **Where glass cannot be had, glass is a sheet**: a browser without `backdrop-filter`,
  `prefers-reduced-transparency`, `prefers-contrast: more` (with an edge in the ink), and a
  forced palette. Said of the two tokens (`--glass-clear`, `--glass-blur`) on the chrome's
  root, so that it holds for the header's round buttons and the chip as for the bars.

Inside a sheet: a choice of a few stands in a sunk track (`--track`) with the chosen one
tinted and edged, what is raised out of a track is `--raised`, a button is a quiet track
and never an outline, and a key is drawn as a key (`--keycap`, `--keycap-edge`,
`--font-mono`). Corners are `--r-sm` for a control, `--r-md` a card, `--r-lg` a panel or a
menu, `--r-xl` a window, and a bar is a capsule (`--r-full`). Each of the five is rounded
no more than a host's `--hydrawn-radius`: a host that asks for 2px has it on its bars as on
its dialogs. A bar is `--h-bar` (44px) tall and what stands in one `--h-item` (36px).

The sunk track, the raised segment and the keycap are tints of black and white and not of a
host's surface: on a host's surface that is nearly black already, a track has nothing to
sink into and the choices in it are told apart by the chosen one's tint and edge alone.

Headless WebKit draws no blur, so the glass of a bar has been seen in Chromium alone.

## What can be read

- **Every text of the chrome reaches 4.5 to 1**, in both themes: `contrast.test.ts` holds the
  pairs of tokens. A key hint is `--muted` at its full strength, never an opacity.
- **The accent says "chosen", and nothing else.** A chosen choice has `--accent-text` on
  `--accent-subtle` **and an edge** in `--accent`: the tint alone is 1.16 to 1 on the light
  surface. The one filled button (a tool in hand, Share) is white on `--fill`.
- **Where the keys are is a ring in `--focus`**, 2 px, 2 px away; 5 px away round a colour
  that is also chosen, so that both rings are seen. Inside its row where a list would cut it.
- **A letter on a swatch** is black or white, whichever is read on it (`readableOn`).
- **A colour is called by its name** (`colorWords.ts`, English and French): "Red, shade 5".
  Its hex is the swatch's tip.
- **In a forced palette** (Windows high contrast) a swatch keeps its colour, and the chosen
  one has an outline.

`e2e/contrast.spec.ts` looks at them in a page. axe is not in this repository.

Light and dark stay the host's call through `mountBoard({ theme })` and
`BoardHandle.setTheme(theme)`. The `dark` class they set still decides what no property
covers: the shadows, `color-scheme`, and the panel rules in `draw-chrome.css`.

## The canvas follows when told

The chrome is CSS and follows a property the moment it changes. The canvas is painted by the
engine, which is handed four colours (`--surface`, `--line`, `--accent`, `--ink`) read off
the board's root:

- when the board mounts,
- on every `setTheme`,
- on `BoardHandle.refreshTheme()`, for a host that changed its palette under the same theme.

`chromeForMode` (`apps/web/src/lib/draw-chrome/theme.ts`) is that read. What a host's tokens
do not say falls back to the engine's palette for the mode.

```ts
host.style.setProperty("--hydrawn-surface", "rgb(24, 24, 27)");
host.style.setProperty("--hydrawn-ink", "rgb(244, 244, 245)");
board.refreshTheme();
```

## One ink for both themes

A shape stores the colour it was drawn with. By default that is the ink of the theme it was
drawn under, so a stroke drawn on a light paper is close to invisible on a dark one. A host
that shows one board under both asks for one ink:

```ts
mountBoard(target, { store, slug, theme, oneInk: true, keptInk: ["#e7e9ea"] });
```

With `oneInk`:

- the default colour of a new stroke is `#1e1e1e` under either theme — a colour picked for
  the next element is stored as picked — and the quick picks are the light theme's under
  both;
- under the dark theme the canvas draws every stored colour through the dark filter
  (`invert(93%) hue-rotate(180deg)`, Excalidraw's own; the engine's `darkInk`). The paper,
  the grid, the accent, handles, peer marks and a note's shadow are not filtered;
- a swatch in the colour picker and the text being typed show the colour the canvas draws;
  the hex field shows the stored one;
- a picture made under the dark theme (PNG, thumbnail, SVG, clipboard image) is drawn as
  the canvas shows it, and the export dialog has no "Dark mode" switch there. With
  "Transparent background" it holds the stored colours instead: it has no dark paper under
  it and is most often pasted on a light one;
- the scene saved to the store, embedded in a file or copied as JSON is the stored one.

`keptInk` lists stored colours the dark theme draws as they are, for a host whose boards
hold an ink it chose for its own dark page. The board adds what its dark theme used to
offer (`LEGACY_DARK_INKS` in `apps/web/src/lib/draw-chrome/ink.ts`: `#f8f9fa` and the dark
quick picks), so a board drawn under the dark theme before `oneInk` looks the same there.
At most 64 colours are read in all.

It does not:

- **Recolour a board drawn under the dark theme for the light one.** A kept colour is
  drawn as stored under both themes, so `#f8f9fa` stays faint on a light paper.
- **Match a kept colour written another way.** `rgb(248, 249, 250)` is not the kept
  `#f8f9fa` and is filtered. A dark colour picked from the full shades grid or the hex field
  before `oneInk` is filtered too.
- **Tell a choice from a legacy.** A kept colour picked on purpose under the light theme is
  drawn unfiltered under the dark one.
- **Follow `--hydrawn-ink` for the stroke.** The property still colours the chrome's text
  and icons; the default stroke no longer comes from it.

The app does not set `oneInk`.

## What it does not do

- **It does not recolour what is already drawn.** A shape stores the colour it was drawn
  with. Without `oneInk`, only the default stroke of the next shape follows the host's ink,
  and only while the user has not picked another colour.
- **A paper colour the user picked wins.** "Canvas background" in the menu is kept over
  `--hydrawn-surface`, as it is kept over the app's own theme.
- **The engine reads the colours as text.** Hand it a colour the canvas can paint from a
  string: `#rrggbb`, `rgb()` or `rgba()`. A host whose own tokens are `color-mix()` or
  `oklch()` resolves them first; a `var()` it sets resolves on its side of the boundary
  before the board reads it.
- **The binding highlight and its midpoint dot are not themed.** They are Excalidraw's
  constants, on purpose (`themeFromCss`).
- **The app does not use any of it.** `:root` reads the same tokens, so a page that sets a
  `--hydrawn-*` property on `<html>` would restyle the app; nothing in this repository does.
