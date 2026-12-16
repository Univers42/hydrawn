# Theme: the board in a host's look

What a page that mounts the board (`@hydrawn/board`, `mountBoard`) can restyle, and how.
The app itself sets none of this and looks as it always did.

## The contract

A host sets CSS custom properties on the element it mounts the board into (the shadow host,
or any ancestor of it). Each is read by one token in `apps/web/src/lib/board/board.css`,
which keeps the app's own value when the property is unset:

| Host property             | Token it fills    | Drawn with it                                         |
| ------------------------- | ----------------- | ----------------------------------------------------- |
| `--hydrawn-surface`       | `--surface`       | panels, menus, dialogs; **the canvas's paper**        |
| `--hydrawn-ink`           | `--ink`           | text and icons; **the default stroke of a new shape** |
| `--hydrawn-line`          | `--line`          | borders and separators; **the canvas's grid**         |
| `--hydrawn-accent`        | `--accent`        | the active tool, focus rings; **the canvas's accent** |
| `--hydrawn-accent-subtle` | `--accent-subtle` | the fill behind an active item                        |
| `--hydrawn-muted`         | `--muted`         | secondary text                                        |
| `--hydrawn-fg-strong`     | `--fg-strong`     | headings                                              |
| `--hydrawn-bg`            | `--bg`            | wells and inputs                                      |
| `--hydrawn-bg-hover`      | `--bg-hover`      | a hovered row or button                               |
| `--hydrawn-canvas`        | `--canvas`        | the page behind a board that has not loaded           |
| `--hydrawn-danger`        | `--danger`        | destructive actions                                   |
| `--hydrawn-radius`        | `--radius`        | corner radius of the chrome                           |
| `--hydrawn-font`          | `font-family`     | the chrome's typeface                                 |

`apps/web/src/lib/board/boardTokens.test.ts` holds the list: a token added to the table
without a host property, or a host property the table does not name, fails it.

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

## What it does not do

- **It does not recolour what is already drawn.** A shape stores the colour it was drawn
  with. Only the default stroke of the next shape follows the host's ink, and only while the
  user has not picked another colour.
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
