# Theme: the board in a host's look

What a page that mounts the board (`@hydrawn/board`, `mountBoard`) can restyle, and how.
The app itself sets none of this and keeps its own look: a green accent, and the material
under "What the chrome is made of".

## The contract

A host sets CSS custom properties on the element it mounts the board into (the shadow host,
or any ancestor of it). Each is read by one token in `apps/web/src/lib/board/board.css`,
which keeps the app's own value when the property is unset:

| Host property             | Token it fills    | Drawn with it                                                                             |
| ------------------------- | ----------------- | ----------------------------------------------------------------------------------------- |
| `--hydrawn-surface`       | `--surface`       | **the canvas's paper**, and a field to write in; the sheets too, through `--chrome` below |
| `--hydrawn-ink`           | `--ink`           | text and icons; **the default stroke of a new shape**                                     |
| `--hydrawn-line`          | `--line`          | separators and the edge of a field; **the canvas's grid**                                 |
| `--hydrawn-accent`        | `--accent`        | what is chosen; **the canvas's accent**                                                   |
| `--hydrawn-accent-subtle` | `--accent-subtle` | the fill behind an active item                                                            |
| `--hydrawn-muted`         | `--muted`         | secondary text                                                                            |
| `--hydrawn-fg-strong`     | `--fg-strong`     | headings                                                                                  |
| `--hydrawn-bg`            | `--bg`            | wells and inputs                                                                          |
| `--hydrawn-bg-hover`      | `--bg-hover`      | a hovered row or button                                                                   |
| `--hydrawn-canvas`        | `--canvas`        | the page behind a board that has not loaded                                               |
| `--hydrawn-danger`        | `--danger`        | destructive actions                                                                       |
| `--hydrawn-radius`        | `--radius`        | the corner of a button or a field that sets none, and the most a corner token has         |
| `--hydrawn-font`          | `font-family`     | the chrome's typeface                                                                     |

`apps/web/src/lib/board/boardTokens.test.ts` holds the list: a token added to the table
without a host property, or a host property the table does not name, fails it.

The rest of the tokens are ours. These read a property of that list, so a host sets nothing
more:

| Token                 | Reads               | Drawn with it                                             |
| --------------------- | ------------------- | --------------------------------------------------------- |
| `--chrome`            | `--hydrawn-surface` | every sheet of the chrome: a panel, a menu, a window      |
| `--glass-clear`       | `--chrome`          | the tint of a bar: the sheet's colour, thinned            |
| `--fill`              | `--hydrawn-accent`  | a filled button, under white                              |
| `--accent-text`       | `--hydrawn-accent`  | the words of a chosen choice, a link, a category          |
| `--danger-fill`       | `--hydrawn-danger`  | a filled button that deletes or stops, under white        |
| `--focus`             | `--ink`             | the ring round what has the keys                          |
| `--r-sm` … `--r-full` | `--hydrawn-radius`  | the corners of the chrome, each the lesser of ours and it |

`--glass-clear` is mixed from `--chrome` where the browser can mix a colour (`color-mix`);
where it cannot, a bar keeps the app's own tint, whatever the host's surface.

A host that sets its accent is drawn in it alone, and sees to it that white and its own
surface are both read against it. `--good` and `--warn` (live, connecting) follow no host.

## What the chrome is made of

Two things, and which one a part is says whether the drawing shows through it
(`draw-chrome.css` › `.draw-panel`, the tokens under "Glass" in `board.css`).

- **A bar is glass.** The tool bar, the zoom bar, the round buttons of the header, the chip
  with one's name, and a phone's dock. Where the glass is liquid — nearly everywhere: what
  decides is [`glass.md`](glass.md) › "Where it is" — a bar is a shape of an optical field,
  which draws its body, its light and its shadow and bends what is under its rim, and none
  of the tokens below is on it. Where it is not, a bar is the same thing by CSS alone: a
  tint over what is under it, softened and its colours deepened (`--glass-clear`,
  `--glass-blur`), with an edge (`--glass-ring`), a hairline of light along its top
  (`--glass-rim`) and a shadow (`--glass-shadow`). It holds icons, and an icon is read
  through a tint of 0.54, 0.58 in the dark theme; 0.52 is the least the ink allows.
- **Nothing in the chrome is embossed.** No light is painted on a bar or a sheet
  (`--glass-sheen` and `--fill-sheen` are `none`, kept as layers a host can lay its own in),
  and a shadow is thrown outside and never carved inside. What a bar has of light is the
  liquid glass's own, at its rim.
- **What is filled is the accent, flat.** Share, and the tool in hand where the glass is not
  liquid: `--fill`, with `--fill-shadow` under it. Where it is liquid the tool in hand lies
  on a drop of the glass tinted with `--fill` (`GlassDrop.svelte`).
- **Everything that holds words is a sheet.** A panel, a menu, a popover, a window, the
  timeline: opaque, on `--chrome` and not on `--surface`, with the glass's edge
  (`--glass-ring`) and not `--line`. Nothing is read through words. `--chrome` is the
  host's surface where a host set one; in the app's dark theme it is a shade lighter than
  the paper. What a sheet throws is its own: a panel, a menu and a popover have the lip and
  `--glass-shadow-float` (`.draw-panel`); the timeline has `--shadow-md` and no lip.
- **A window is a sheet on a scrim.** Its card has the lip, `--shadow-lg` and the largest
  corners (`--r-xl`), and the board behind it is dimmed by `--scrim` and blurred by
  nothing. The command palette is the same a size smaller (`--r-lg`): a list to pick from,
  not a window. The card to present from a phone is a window's with no scrim under it.
- **On a phone a bar that is not liquid is a sheet.** A blur of what is under a bar is
  computed again on every frame the drawing changes, so `.draw-chrome.phone` makes
  `--glass-clear` the sheet and `--glass-blur` nothing: a phone whose glass is not liquid —
  one that is spared it, or was told "off" — has opaque bars, and no blur by CSS.
- **Where glass cannot be had, glass is a sheet**: a browser without `backdrop-filter`
  (`@supports not`), `prefers-reduced-transparency`, `prefers-contrast: more`, and a forced
  palette. Said of the two tokens on the chrome's root (`.draw-chrome`), as on a phone —
  `--glass-clear` becomes `--chrome` and `--glass-blur` nothing — so that it holds for the
  header's round buttons and the chip as for the bars. Who asked for more contrast has an
  edge in the ink as well, round a bar, a panel and a menu (`.draw-panel`, the main menu):
  not round a window, a round button of the header or the chip, which keep `--glass-ring`.
  In a forced palette those same three are written in the system's own colours (`Canvas`,
  `CanvasText`) with no shadow. In all of these the glass is not liquid either
  (`glass.md` › "Where it is").

Inside a sheet: a choice of a few stands in a sunk track (`--track`) with the chosen one
tinted and edged, what is raised out of a track is `--raised`, a button is a quiet track
and never an outline, and a key is drawn as a key (`--keycap`, `--keycap-edge`,
`--font-mono`): one cap a key, so a chord is as many caps as it has keys (`mainMenu.ts` ›
`chordCaps`; `e2e/menuGroups.spec.ts` reads them off the menus, `e2e/welcomeHero.spec.ts`
off the welcome). Corners are `--r-sm` for a control, `--r-md` a card, `--r-lg` a panel or
a menu, `--r-xl` a window, and a bar is a capsule (`--r-full`). Each of the five is rounded
no more than a host's `--hydrawn-radius` (`boardTokens.test.ts`): a host that asks for 2px
has it on its bars as on its dialogs. A corner written as a number of its own — a round
button, a message's bubble, a keycap — is no token and follows no host. A bar is `--h-bar`
(44px) tall and what stands in one `--h-item` (36px).

The edge and the lip of the chrome, the scrim, the sunk track, what is raised out of one
and the keycap are ours in both themes and not of a host's surface — tints of black and
white, but for what is raised in the dark theme, which is one fixed grey. On a host's
surface that is nearly black already, a track has nothing to sink into and the choices in
it are told apart by the chosen one's tint and edge alone.

Headless WebKit draws no blur, so the glass of a bar has been seen in Chromium alone
(`glass.md` › "Limits").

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
covers, all of it in `board.css`: the shadows, `color-scheme`, `--good` and `--warn`, the
paper of a scene's back, and the material's own tokens — the glass, the track, what is
raised, the keycap, the scrim, and `--chrome` where the host set no surface.
`draw-chrome.css` has no rule of its own for the dark theme.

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
