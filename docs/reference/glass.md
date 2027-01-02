# Liquid glass

What the bars of the chrome are made of where the glass is liquid, what decides whether it
is, and what it costs. The tokens of a sheet and of a bar that is
not liquid are [`theme.md`](theme.md) › "What the chrome is made of".

**This is ours, not the oracle's.** Excalidraw's islands are opaque
(`--island-bg-color`, `css/theme.scss@1118751f:25`). The owner asked for the look of Apple's
liquid glass and, of a first attempt that painted light and lips on the bars, said that an
edge that makes things look raised is not it (2027-01-01). He named the library to make it
with, his own [`meniscus`](https://github.com/univers42/meniscus).

## What it is

A bar is a **shape of an optical field**. The field draws the bar's body over what it lets
through — the drawing under it, scattered a little and bent at the rim, under a tint of the
sheet's own colour — and its light and its shadow. The bar itself keeps nothing but what it
holds: where the chrome's root has the class `liquid`, an element that is a shape of a field
(`[data-meniscus-host]`) has no ground, no edge, no shadow and no blur of its own
(`draw-chrome.css` › "Liquid glass").

| Part                            | Where                                           | What it is                                                                                                                                            |
| ------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| the library                     | `apps/web/src/lib/meniscus/`                    | a vendored copy of meniscus' framework-free core (`core/`, `optics/`), ported to this repo's TypeScript; `NOTICE.md` there says from which commit     |
| the glue                        | `apps/web/src/lib/glass/liquid.ts`              | `use:liquid={{ field, id, shape }}`, one `Chrome` a `.draw-chrome`, and `liquidOn`, which decides                                                     |
| the drop under the tool in hand | `draw-chrome/GlassDrop.svelte`, `glass/drop.ts` | one shape for the whole bar, which flows from a tool to the next                                                                                      |
| the styles                      | `draw-chrome.css` › "Liquid glass"              | what a host gives up, and the layer's place in the stack (`--meniscus-layer: 15`: over the board and what is pinned to it, under every bar and sheet) |

**What is glass**: the tool bar and the zoom bar, the header's round buttons (the menu, the
chat, the board panel, help), the chip with one's name, and on a phone the dock's two rows.
Each is a shape of a field of its own, or of one it shares with its neighbours (`tail`: the
round buttons at the right of the header, which flow into each other when they come close).

**What is not**, and why:

- **Everything that holds words is still a sheet** — a panel, a menu, a popover, a window,
  the timeline, the drawing's name and the status chips beside it. Nothing is read through
  words (`theme.md`; `e2e/emptyBoard.spec.ts`, `e2e/renameBoard.spec.ts`).
- **Share is the accent, filled and opaque.** White words stand on it, and a host's accent
  is every accent there is the moment the host says it (`e2e/contrast.spec.ts`).
- **The drop under the tool in hand lies on the bar's glass and sees nothing itself**: only
  the backmost of two fields that overlap takes what is under it, so glass is never seen
  through glass twice. It is the accent (`--fill`), nine parts in ten.

The optical layer is mounted **inside the chrome's root**, not on the page's body as the
library did it: the glass has to lie over the board and under the bars' own icons, and in a
host's page (`mountBoard`) the board is one element among the host's. One layer a root; a
field is placed in it from the layer's own corner (`optics/portal.ts` › `attach`, `origin`).

## Where it is

`liquidOn` (`glass/liquid.ts`, proven in `liquid.test.ts`), in this order:

1. **The browser must be able to show what is under an element** (`backdrop-filter`).
   Chromium bends it at the rim as well (an SVG displacement map in the backdrop's filter:
   the `live` backend); Safari and Firefox scatter and tint it and do not bend it (`frost`).
2. **A person who asked their system for less is given less, whatever else is said**:
   `prefers-reduced-transparency`, `prefers-contrast: more`, a forced palette. The chrome is
   sheets, as `theme.md` has them.
3. **This browser's own word**, `localStorage["hydrawn:glass"]`: `"off"` and the chrome is
   sheets; `"on"` and it is liquid even on a machine that would be spared it. Nothing in the
   app writes it yet. It is the way out for a person the next rule is wrong about.
4. **A machine to spare is spared** (`leanMachine`): two cores or fewer, or two gigabytes or
   less. A guess from two numbers a browser rounds and may not give — see its own comment.

**On a phone the glass is painted** (`seesThrough`; the root has the class `painted`): the same
light, shadow and flowing drop, over a body of nine parts in ten, and nothing under it is
filtered. Each bar that is seen through is filtered again on every frame the drawing changes,
and a phone's frames are the dearest. `"on"` has it seen through there too.

## What it costs

**Nothing runs while the board is drawn on.** A field works its map out again only when one
of its shapes is resized, pressed or moved, and asks for a frame only while a spring is
still moving; a tool picked is some 250 ms of that. `e2e/liquidGlass.spec.ts` › "at rest the
glass works nothing out" holds it: the board panned, zoomed and dragged, no spring woken and
no map made again.

What a frame of the board under a bar costs is the compositor's, as a blur's is: the bars'
backdrops are filtered again on every frame the canvas changes.

Measured 2027-01-02, this machine's Chromium on an Apple GPU, a board of 120 shapes, three runs
each, per cent of one core in the renderer process: pan 6.6–7.8 with the liquid glass and
5.9–7.4 with the CSS one, zoom 9.4–10.2 and 8.8–9.4, a stroke 15.9–19.1 and 13.4–16.5; the
GPU process the same or less for a pan and a zoom; no frame over 20 ms in any run.

On a phone it is not seen through (below), and costs what sheets cost. On the Android
emulator, GPU process: a pan 50 with painted glass and 49 with none, 61 when it is seen
through; a stroke 52, 51 and 66. One of the two painted strokes had eleven slow frames, the
longest 400 ms, and the other none: not explained.

**Two things were found and cut on the way**, both now in the library:

- **The bend map has a grid of its own, a coarse one.** The compositor takes the map in
  again on every frame the backdrop changes, at a cost that follows its size
  (`optics/raster.ts` › `COARSE`). What is painted once — the mask, the light, the shadow —
  keeps the screen's own resolution (`FINE`).
- **A scroll measures only the glass it carries** (`core/container.ts` › `carried`): a list
  scrolled beside a bar is not a reason to measure every shape on each event.

## What can be read on it

The ink of an icon on glass is held to 3 to 1 (WCAG 1.4.11) over the two drawings hardest
on it in each theme — a black slab and a white one — by `e2e/liquidGlass.spec.ts` › "an icon
is read on the glass". How thick the glass is is what holds it (`liquid.ts` › `body`): half
the sheet's colour in the light theme, two thirds in the dark one, where a white drawing
under a dark bar is the hard case and 0.56 left the ink at 2.9 to 1.

## Limits

- **The bend is Chromium's alone.** No other engine filters a backdrop through an SVG
  filter. Headless WebKit draws no blur at all, so `frost` has been seen mounting there and
  not looked at; a Safari and a Firefox with a person in front of them are unchecked.
- **A host's colours are followed where the glue looks**: the class and the style of the
  themed element (`.hydrawn-board`, or the page's root). A host that changes its accent from
  a stylesheet has glass of the new colour from the next time a shape is placed.
- **A phone's cost is measured on an emulator**, whose GPU is the Mac's: a floor, not a
  promise (`device-checklist.md`).
- **Sheets are not glass.** Menus that flow out of their buttons, and panels of glass, need
  fields at more than one height of the stack, which the library does not have yet.

## Testing

| What                                                   | Where                                            |
| ------------------------------------------------------ | ------------------------------------------------ |
| the rule, and the guess about a machine                | `apps/web/src/lib/glass/liquid.test.ts`          |
| where the drop is placed                               | `apps/web/src/lib/glass/drop.test.ts`            |
| the library: fields, springs, presses, the two grids   | `apps/web/src/lib/meniscus/**/*.test.ts`         |
| a page wired to it, on a desktop and a phone; its cost | `e2e/liquidGlass.spec.ts`                        |
| a host's accent, sheets that nothing is read through   | `e2e/contrast.spec.ts`, `e2e/emptyBoard.spec.ts` |
