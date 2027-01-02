# Rendering

Confidence markers: **OBSERVED** (measured in the running editor), **VERIFIED** (read and
measured), **INFERRED**, **IMPLEMENTATION DETAIL**, **UNKNOWN**.

## Three caches, stacked

**VERIFIED.** Read this order, outermost first. Reading an inner one alone gives an
answer that is not wrong so much as about a different question.

| layer                         | what it skips                                      | counter                               |
| ----------------------------- | -------------------------------------------------- | ------------------------------------- |
| **static layer plan**         | replaying _any_ element — the layer bitmap is kept | `redraws` / `scrolls` / `reuses`      |
| **Path2D cache**              | rebuilding canvas paths, per piece of geometry     | `pathCacheHits` / `pathCacheMisses`   |
| **rough geometry (`SHAPES`)** | regenerating the sketched shape                    | `shapeCacheHits` / `shapeCacheMisses` |

On a `reuse` frame **at rest** nothing below the first layer is consulted at all. So a
healthy renderer shows **high `reuses`** and **frozen** cache counters — and
`shapeCacheHits` in particular sits at zero forever, because `SHAPES` is only asked when
the Path2D cache misses.

**`pathCacheHits` and `pathCacheMisses` are the board's own frames'.** An export looks
paths up too: the gallery's small picture is taken three seconds after a board is opened
(`thumbnailUploader.ts`), draws every stroke at rest at a scale of its own, and misses on
each. Counted page-wide, those misses landed in whatever was being measured at the time —
on a slow machine, in the middle of `e2e/motion.spec.ts`'s hundred moments. They are
summed over frames now, as `elementsPaintedTotal` is (`wasm/mod.rs` › `FrameLog`), and that
spec takes a thumbnail half-way through to hold it. `pathCacheLen` is this engine's too, the
paths its exports made included; the three `shape*` counters are still the page's.

**A `reuse` is not "nothing was painted".** While a gesture runs or a show is on, a frame
that kept both its layers is a `reuse` too, and it replays every live element between them
("Kept layers round what is live", below). What a frame painted is its own counter:

| counter                | what it says                                                                                                                                              |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `elementsRendered`     | what the frame was **handed**: what is on screen after culling. The same whether it painted all or none of it                                             |
| `elementsPainted`      | what the last frame **painted**: none on a kept layer, the live ones in a gesture or a show, all on a repaint                                             |
| `elementsPaintedTotal` | the same over every frame since the engine started; read it either side of a run and divide by the frames                                                 |
| `keptLayers`           | board-sized offscreen canvases held: one at rest, two while something sits over what is live, a pan is on, or a heavy board's exact picture is on its way |

`elementsPaintedTotal` counts this engine's frames only. An export paints elements too, on
a canvas of its own — the autosaver's thumbnail does, in the middle of whatever is being
measured — and that is not what a frame cost.

This cost real time to work out. The first version of the instrumentation reported
`shapeCacheHits: 0, shapeCacheMisses: 6` and nothing else, which reads as "the cache is
broken" and means the opposite. A metric that lies is worse than no metric, because it is
believed.

## The ruler

**VERIFIED**, `render/ruler.rs` › `Ruler`, `wasm/mod.rs` › `paint_frame`,
`tests/ci_ruler.rs`, `e2e/heavyBoard.spec.ts`. What the board's frames cost since
`resetDebugCounters()`, in `debugSnapshot().rendering`. All but the first are counts, the same
on every machine, so a browser that paints in software can hold them:

| counter               | what it says                                                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `longestFrameMs`      | our own time in the longest frame: the list put together and the drawing issued. What the browser does after is not in it    |
| `mostElementsPainted` | the most elements one frame painted                                                                                          |
| `wholeRepaints`       | frames that painted everything that is kept again, rather than move or copy it                                               |
| `clearStrokes`        | lines issued in a colour that paints nothing, counted where they are issued: 0 on a board, not in a film                     |
| `pathsMade`           | `Path2D` objects made, kept or not: two for a shape with a fill and an outline                                               |
| `coloursLookedUp`     | colours turned into a value of the page: one already set needs none                                                          |
| `boxesWorkedOut`      | boxes worked out from an element, seen or not; one is kept until its element changes (`render/bounds.rs` › `render_bounds`)  |
| `shapesFingerprinted` | shapes fingerprinted from an element; one is kept until its element changes (`render/cache.rs` › `shape_fingerprint`)        |
| `transformsSet`       | matrices set to paint elements through: one for a coloured loop, ink and colour (`wasm/paint.rs` › `with_element_transform`) |

They are one engine's, and its frames' alone. An export is not in them, nor the gallery's
picture, nor the small picture on a scene's card, nor an item's picture, which an engine of its
own paints (`e2e/libraryPicture.spec.ts`). How to measure on a heavy board with them is in
[`bench.md`](bench.md) › "The heavy board". `e2e/ruler.spec.ts` holds three of them against
the canvas itself: the paths made are the `Path2D` objects there were, and the clear lines
counted are the ones the canvas was given, and no colour is looked up but to be set. The same
with a scene turned over ([`flip.md`](flip.md)), a film playing and the chat pinned on the board:
what the page lays over the canvas is no frame of the engine's.

What `clearStrokes` does not see: the letters of a text and the line that thickens them, and a
clear colour that is not read as one ("What is not stroked"). `pathsMade` is not
`pathCacheMisses`, which counts a shape once however many paths it has, and an arrow's head, made
at each repaint, not at all.

## A pan rebuilds nothing

**OBSERVED**, 2026-09-23, through `editor-inspector` against `make dev`. One rectangle,
then a seven-step pan with the hand tool:

```
before pan    frames  8   redraws  4   reuses  4   pathHits 0   pathMisses 2
after  pan    frames 22   redraws 10   reuses 12   pathHits 6   pathMisses 2
```

`pathCacheMisses` and `shapeCacheMisses` both **flat**. `medianPaintMs` 1.1 → 0.1.

This is the architectural claim measured rather than asserted: position, zoom and rotation
are applied to the **context**, not baked into the geometry, so the caches stay valid
through every camera change. If a future change makes misses climb during a pan, the
geometry fingerprint has started covering something it should not.

**Since then** a moving camera does not repaint at all on most frames: it shows the
picture it has, moved or scaled, and paints the edges that came into view
(`render/scroll.rs` › `plan_motion`, `MotionBlit`). Those frames are the `scrolls`.

**And a pan takes its picture along.** When the moved picture no longer covers enough of the
screen, the board is not painted again: the strips that came into view are painted on the
second canvas, the old picture is laid over them moved by whole device pixels, and the two
canvases change places (`render/scroll.rs` › `plan_carry`, `render/append.rs` ›
`plan_moving`, `wasm/paint.rs` › `carry_picture`). That frame is a `scroll` too. A carried
picture is for the move only: it is never taken for the board at rest, nor for the layer
under a gesture (`plan_still`; its `base` is `None`), so the frame a pan rests on is painted
whole, as before. Refused, and painted whole as before: another scale, something live, a
show, the onion skin, and strips that hold more than half of what is on the screen. An eased
move — a fit, a zoom by its button — counts as one in motion while on its way, except in a
show, and is at rest on the frame it lands on (`engine/style.rs` › `tick_camera_anim`).
Held in `ci_scroll.rs`, `ci_drag_keeps_picture.rs`, `scripts/painter.test.mjs` and
`e2e/pannedPicture.spec.ts`.

**A heavy board keeps its picture through a zoom.** A frame of 2,000 elements or more
(`render/scroll.rs` › `HEAVY_VIEW`) is not painted again inside a frame, and a light frame's
rule — the picture at most a quarter larger or smaller than it was painted, and over five
sixths of the screen — asked for that once in seven wheel steps. Such a frame shows its
picture stretched up to three times and shrunk to an eighth while the camera moves
(`Reach::HEAVY`), soft until the hand rests, and what the picture leaves bare is judged by
what is there, 256 elements at most (`strips_are_light`), not by how much of the screen it
is: a board seen whole is drawn back from without painting anything. Past that the picture
is carried, as on a light frame, or painted further out, a part a frame (below). Held in
`ci_scroll.rs`.

**And its exact picture is painted a part a frame.** The camera is at rest 140 ms after
each notch of a wheel, and the exact picture of a heavy board, painted in that one frame,
was a stall at every notch: 50 to 80 ms for 18,500 elements. It is painted into the second
canvas instead, 6 ms or 2,000 elements a frame (`render/append.rs` › `plan_slices`,
`Slices`; `wasm/paint.rs` › `paint_slice`), under the picture the board had, shown where the
camera is as the last frame of the move showed it. The same operations in the same order as
the board painted at once, so the same picture; when it is whole the two canvases change
places, and that frame is the `wholeRepaint`. The engine stays `dirty` until then, so
whatever waits for the board at rest waits for the exact picture. A frame that is anything
else — the camera moving again, a hand on something, an edit, a theme, a picture decoded —
takes the second canvas back and the picture is begun again when the board is next at rest;
an edit is never made to wait, it is painted at once as before. Held in `ci_scroll.rs` and
`scripts/painter.test.mjs`.

**At the size it rests at, on any screen.** Above one device pixel a pixel a board in
motion is painted at a lower resolution (`engine/mod.rs` › `interactive_dpr`): fewer
pixels, at every frame of the move. A board of 2,000 elements or more is not painted at
every frame, it keeps its picture, and a picture of another size is not kept: the whole
board was painted as a move began and again as it ended, 100 to 280 ms each for 18,500
elements at two pixels a pixel, at every notch of a wheel. It moves at the size it rests at
(`engine/frame.rs` › `paint_view`), so all of the above holds on every screen. What that
costs is the pixels of a frame in motion, four times as many at two a pixel: a picture
moved, and the strips painted beside it. Held in `ci_scroll.rs`, `e2e/heavyBoard.spec.ts`
and `e2e/pannedPicture.spec.ts`.

**And a picture that lacks nothing is kept wherever a pan takes it.** On a board of 2,000
elements or more, panned, with nothing in what the picture leaves bare
(`render/scroll.rs` › `strips_hold_at_most`): slid half off the screen the frame is a light
one, and carried, the picture was cut down to the window — the rest of the board was
painted again to pan back to.

**So is the picture it is drawn back from into.** A camera drawing back from a part of a
heavy board brings more into sight than is painted at every frame, and the board was
painted further out in that one frame, at each notch: up to 18,500 elements. Now the picture
it has is shown, shrunk, with what it does not reach left as paper, and the board twice as
far out as the camera (`HEAVY_AHEAD`; a fifth further on a light frame) is painted a part a
frame into the second canvas (`render/append.rs` › `Kept::Later`, `wasm/paint.rs` ›
`paint_later`). The steps after go on with that picture for as long as it would cover what
they show. When it is whole it is the kept picture, stretched up to twice until the board
is at rest and exact. A frame is heavy by what is on the screen (`Reach::of`), and a camera
drawing back by what the picture further out would hold (`is_heavy_at`): a few things may
have the crowd all around them. For it, a frame in motion on a board of 2,000 elements or
more takes as much again on every side from the scene (`ahead_of`, `motion_cull`), where a
smaller board takes a fifth. At rest the paper stays where the frames before left it, until
the exact picture is whole. Held in `ci_scroll.rs` and `scripts/painter.test.mjs`.

**And the one it is drawn nearer into.** More than three times nearer than it was painted,
the picture is softer than a frame in motion keeps it, and the board was painted where the
camera is in that one frame: 9,079 of 15,740 elements in one frame of
`e2e/heavyBoard.spec.ts`'s zoom in. The picture is shown all the same (`Reach::MEANWHILE`),
and the board where the camera is is made a part a frame, as the one further out is; the
steps after go on with that picture while they stretch it less than three times. At rest
the exact picture is made under the one the board has, however soft. Where fewer than
2,000 are left in sight the frame is a light one: painted at once, and sharp. Held in
`ci_scroll.rs`, `scripts/painter.test.mjs` and `e2e/heavyBoard.spec.ts`.

**And a change to it repairs its picture, where it changed.** A shape in the picture of a
heavy board, picked up, had the board painted again without it, and once more when it was
put down: every element in sight, twice — 79 and 67 ms for 18,500. So had an undo, a
colour, a peer's edit to something already there. The scene's journal keeps where each
change found its element (`scene/store.rs` › `was_since`), and the picture is repaired
there and where the element is now (`render/append.rs` › `plan_repair`): everything with
ink in those parts (`is_inked_in`), in the order of the stack, up to 2,000 elements. Not in
place under a clip: a canvas cut to a box smooths what crosses its edge another way, all
along a line that crosses it, and a part painted so is a shade off the board painted whole
— 85 to 881 pixels of it, for one group moved. Each thing is painted uncut into the second
canvas, which is never shown, and whole pixels of the parts are copied from it
(`wasm/paint.rs` › `repair_picture`). While a hand is on something the picture holds what
is live too, in its place in the stack, and is repaired at every frame of the move: there
is no picture below and none above. Not all that is live is in the journal: a peer's
preview is in no scene, the pieces an eraser leaves are in none before the release, and a
thing that stands still is cut off by one that moves. So what is live is painted again
where it is shown, where the scene has it, and where the repair before showed it
(`Repair::live`), and such a picture is the board's under no revision (`HOLDS_LIVE`): the
frame it comes to rest at repairs it once more. A light board is painted inside a frame, as before; so
is a change of order that is not said of its elements (`Change::Rearranged`), one the
journal no longer reaches, and anything under a moving camera, in a show or for a film.
Held in `ci_scroll.rs`, `scripts/painter.test.mjs` and `e2e/heavyBoard.spec.ts`.

**And a frame with nothing new to show is not a frame.** A camera that has moved is in
motion for 140 ms, and the loop turns until the exact picture is painted; between the step
and that picture nothing on the board has changed, so nothing is built, painted or counted
(`engine/mod.rs` › `frame_due`, `e2e/motionTail.spec.ts`: six wheel steps 60 ms apart were
30 frames and are at most 8). `needs_frame` says whether the loop turns; `frame_due` whether a
turn paints. Whatever changes the picture asks for its frame by `request_draw`, the clock
included, for a laser's stroke that has faded.

`e2e/cameraBudget.spec.ts` prints the split, in the Playwright image on 2027-01-02: of 150
frames in a zoom of 150 wheel steps 23 are repainted in full for 2,000 elements and 19 for
5,000 — 22 for both until a heavy board kept its picture through a zoom, and about as many
since, because that zoom goes in to where fewer than 2,000 are in sight, and a frame that
light keeps the light rule. That is more than one frame in twenty, so the zoom's p95 is a
full repaint — 5.7 ms for 2,000, 4.2 ms for 5,000. A pan repaints none until it rests, and its p95 is a
strip painted, 1.0 and 1.1 ms; until the picture followed it, 16 of its 151 frames were
repainted in full, at 10.2 and 19.1 ms. The spec holds three things apart: the ordinary
frame (the medians, 0.2 to 0.3 ms) inside a 60 Hz frame on every machine, how many steps
repaint in full, and what one repaint costs, with more room on CI, whose runner is three to
four times slower. Until that date the repeats were painted and counted — the same 15 and 24
repaints among 591 and 604 frames — and hid the repaints past the 95th percentile. The
2026-09-23 figures above are of the renderer before that; what they show about the caches
still holds.

**On the canvas, what sticks out of a frame is cut off at its edge, wherever that edge is**
(`engine/frame.rs` › `clips_of`, `e2e/frameClip.spec.ts`). The clips are asked of the elements
that survived the cull, one parent looked up for each, as the oracle does it
(`renderer/staticScene.ts@1118751f:330-391`): asked of the frames in view, a sign sticking out
of a frame scrolled out of sight was painted whole. A frame a peer has hold of is where it is
shown, as what is in it is; a PNG export takes both as they are stored. An SVG export has no
such clip (`export/svg.rs`). A grouped thing wholly outside its frame is out of sight while some
of its group is over the frame, and painted whole when none of it is (`cut_with_its_group`); the
oracle hides it in both, but for one that is itself dragged, of which it asks what overlaps as we
do (`frame.ts@1118751f:845-908`, `:926-976`, [`groups.md`](groups.md)). Such a thing is live while another of its
group is dragged (`engine/live.rs` › `clipped_with`), here or by a peer: it does not change, but
whether it is seen does. The groups are read at most once for a frame painted (`Sight`).

**Whether a still thing is cut is worked out once, not once a frame** (`engine/frame.rs` ›
`CutsKept`): a yes or a no for each place in the stack, kept until the scene's
`static_revision` moves, or any revision while a show is on. It is not kept for what is
live, for what a peer is previewing, for a copy painted in place of the stored element, nor
for an export; the frame and its edge are looked up at every frame.

**What is dragged is cut by the frame that would take it**, not by the one it is still in, so it
looks before the release as it will after (`landing`, `engine/membership.rs`;
`frame.ts@1118751f:807-842`). That frame has a blue line over its border
(`PaintView::frame_highlight`, `paint_frame_highlight` in `wasm/paint.rs`;
`renderer/interactiveScene.ts@1118751f:1009-1037`): as wide as the border from 100% up, and two
pixels of the screen below that. The oracle's is two pixels at every zoom, which zoomed in is a
hairline within the border. With no such line, no frame would take it. Both are on screen only
(`Sight::landing`): an export, the gallery's picture or a film made with the button still down is
of the board as it is stored, where nothing has changed frame or group yet.

A label is cut off with the shape it is on, by that shape's frame and only when the shape is:
the oracle paints the two under one clip, and here a label carries no frame of its own. And
what is cut off is not there for a hand: a press goes to what is under it, a double click
starts a text on the bare paper, the label of a selected arrow is not grabbed, and the eraser
takes nothing of it. The painter asks `engine/frame.rs` › `frame_cutting`, a hand asks it
through `frame_hiding` (`ci_hit_fill.rs`, `ci_eraser.rs`, `e2e/frameMembership.spec.ts`).

**An embed is seen whole.** The box drawn under it is cut like anything else, but its page is
laid over the canvas by the host, where no frame cuts it off, so `frame_hiding` leaves it out:
it is clicked, played and erased wherever its page is seen, as in the oracle, "iframe-like
elements are rendered as DOM overlays and are not visually clipped by their containing frames"
(`App.tsx@1118751f:6749-6751`, `e2e/embed.spec.ts`). A picture of the board has the box and no
page, cut.

## What is not stroked

**VERIFIED**, `render/ink.rs` › `stroke_is_painted`, `tests/ci_ink_calls.rs`. A line in no
colour. An element without an outline has one all the same, stored as `transparent`, and a
board of filled shapes is mostly those: 9,086 strokes in every repaint of the heavy board, and
144 freehand inks, that paint nothing. The board's own frames leave them out. **A file does
not**: an export, the gallery's picture, an item's, a film and a colour picked off the board are
given them as they always were (`PaintedFor::File`, `e2e/ruler.spec.ts`). That function
is the one place it is decided.

**The small picture on the back of a scene is the board's and not a file's**
(`engine/scene_boxes.rs` › `scene_picture_view`, `tests/ci_scene_boxes.rs`): it is looked at on
the board, beside what it is of, and is neither kept nor sent. So its clear lines are left out,
and it is in the board's ink. It is framed and painted as an export is, straight onto a canvas of
the page's: it reads none of the board's kept layers and leaves none (`e2e/ruler.spec.ts`).

**What copies the canvas has the board's picture too**: the front of a scene that turns
away (`SceneBacks.svelte` › `pictureOf`), and a video recorded live (`recording/capture.ts` › `captureBoard`,
[`recording.md`](recording.md)). What is said below of the board at rest in Safari is so of them
too. The film that gets its clear strokes is the one exported frame by frame.

**Which of the two a picture is for is part of what a kept layer is** (`PaintView::painted_for`,
read by `render/scroll.rs` › `digest`, `tests/ci_film.rs`). A film is painted on the board's own
canvas and out of the same kept layers, so at the film's size, camera and moment its first picture
was the board's, without the clear strokes. Now the first picture of a film is painted whole, and
so is the board's first after it; the pictures between them are kept as ever (ten of one still
moment: one painted whole, nine reused, `e2e/ruler.spec.ts`). The app was not seen to ask for one
in that state (2027-01-01, in Chromium: a WebM with nothing played before it, and after the slider,
a scene playing, one played to its end and a whole show; a GIF after the slider): it ends the show
before it begins a film, which is another picture already (`DrawSurface.svelte` › `readyToFilm`).
An MP4 was not tried; it goes the same way (`export/boardExport.ts` › `exportFilm`). Another host
may ask.

Only the call is left out. The colour, the width and the dash are set on the context as
before, because what is painted next may set less ("Canvas state is sticky", below).

**Known limit: in Safari a board at rest is not the same picture to the last digit.** The old
engine and the new one were given the same boards and their pictures compared value for value
(2026-12-31 and 2027-01-01, made-up boards of every kind of element). In Chrome nothing differs,
painted by the graphics card or in software, on 24 small boards at one and two pixels a pixel
(the heavy board is the next limit). In WebKit two of those boards differ, in 875 of 242 million
values: one by 1 of 255, the other by up to 17. Both hold SVG pictures, and differ in nothing
without them; the heavy board, which has none, differs in up to 19 values of a picture by 1. The
calls are the same but for the strokes left out, and it is the browser's doing: with no engine at
all, a stroke in no colour between two fills moves a value there now and then. To give the board
its strokes back as well, `stroke_is_painted` answers yes.

That is why files are given the strokes: PNGs differed by up to 2 in WebKit without them. With
them, the calls a canvas gets for a PNG, the gallery's picture and a film are the same ones, in
the same order, as before (144 pictures, 930,000 calls).

**Known limit: in Chrome the graphics card does not paint the heavy board the same twice.** One
engine, the old one too, asked for the same picture again with nothing done between, gives a few
hundred values differently, by up to 61 of 255: the board at rest and the gallery's picture of it
(2027-01-01). With the card off (`--disable-accelerated-2d-canvas`) nothing differs: painted
again, after a zoom in and out, or the old engine against the new one. So it is the card's
drawing and not the engine's, and two pictures of a heavy board are compared exactly only in
software.

What it does not do: a clear colour written `rgba(0, 0, 0, 0)` is still stroked
(`scene/geometry.rs` › `is_transparent` reads the word and the hex forms). The letters of a text
in no colour are still written, and the solid head of an arrow in no colour still filled.

## How many paths are kept

**VERIFIED**, `render/kept_paths.rs` › `PathRoom`, `tests/ci_kept_paths.rs`. Twice the board's
shapes, and four times its freehand strokes, which have a path for each detail they are looked
at in; never fewer than 64. A freehand loop with a colour is one of each: the colour is a shape's
path, the ink a stroke's. Past that, a whole repaint keeps what it painted and lets go of
the rest. It was twice what the repaint had painted, so zooming in on a corner let go of
nearly every path, and the way out made 23,000 of them again, at each zoom out.

**Four details are not always enough.** A zoom goes through more than four of them when it goes
far enough, and where every stroke is on screen at each, all of them are made again: 20,000
freehand strokes, zoomed in and then far out past the fitted zoom, made 87,448 paths in the second
round as in the first (132,554 before, 2026-12-31). Room for more is memory: the four were the
plan's.

They are **one engine's** (`wasm/paint.rs` › `with_paths_of`): whoever paints says whose paths
it paints from, and an item's go with its picture. The small picture on a scene's card is painted
from its board's: it makes none but a freehand line's at a detail the board has not shown, and an
arrow's head, which is made at each picture as it is on the board; and what it asked for stays at the board's next sweep with what the board did. Painted from nobody's,
each was made a second time and held for as long as the page lived (`e2e/ruler.spec.ts`). The rough geometry they are made from
(`SHAPES`) is the page's, and still goes by what is on screen: an arrow's head is read from it
at each repaint, so the heads are worked out again on the way out.

**The grid's step is in the kept picture's key only while the grid is on**
(`render/scroll.rs` › `digest`, `tests/ci_scroll.rs`): off, a zoom past a step used to paint
the whole board again for a grid nobody sees.

## Kept layers round what is live

**VERIFIED**, `render/append.rs` › `plan_live`, which decides and which `wasm/paint.rs` ›
`paint_live` carries out; `render/scroll.rs` › `kept_key`, `live_span`; `engine/live.rs`.

At rest the board is one offscreen picture, `front`, blitted while nothing changes. When
something changes at every frame — and only it does — repainting the board for it is the
whole cost of the frame. So the engine names what changes, the **live set**
(`Scene::live`), and the painter keeps two pictures round it:

- `front` holds everything **under** the first live element, on the paper and the grid;
- a second canvas, `above`, holds what is **over** the live elements, on nothing;
- a frame copies `front`, paints what is live, copies `above`. It counts as a `reuse` when
  neither layer had to be painted and as a `redraw` when either did;
- the frames' names are in neither picture. They are painted on the screen after the copies
  (`paint_frame_names`), so a frame in sight costs a gesture no repaint. At rest, with
  nothing else over the picture, a frame is not painted at all while the names are what the
  screen holds: their colour, text and place (`render/scroll.rs` › `over_the_picture`,
  `is_on_the_screen`).

`above` is made the first time it is needed and **let go when nothing is live and the camera
is still**: it is a second canvas the size of the board, a pan carries its picture through
it, and a board at rest has no use for it.

Both layers are keyed by `kept_key`: the zoom, the size and the resolution; the scene's
`static_revision`, which moves when anything **outside** the live set changes, when
the set itself does, and when an element is appended or discarded, live or not, since the
places after it change; the chrome less the moment of a show (`still_digest`), and with it
whether the picture is the board's or a film's ("What is not stroked"); what has not
begun in a show (`waiting_revision`); where what stands still is cut (`still_cuts`) — a
peer can show a frame somewhere else with what is in it standing still, and a preview is in
no revision; which of the two it is; and **how many elements it holds** — a live element can
leave the stack without anything else moving, deleted by someone else in the middle of a
drag, and the cut moves with it.

### While a gesture runs

What is live is what the gesture changes: the element being drawn, dragged, resized or
typed, with what follows it — its label, the arrows bound to it, the contents of a frame —
and what a peer is previewing (`engine/live.rs` › `local_live_ids`, `live_ids`). `above` is
everything over the first live element that is **not** live, and the live ones are painted
between the two. That is exact when they are next to each other in the stack or do not
overlap what lies between them, which is what a gesture holds; `e2e/liveLayers.spec.ts`
compares it with a full redraw.

**A press is not a gesture yet.** What a drag will carry is live from its first move, not from
the press (`live_ids`): nothing has changed, so nothing leaves the kept picture. A click on a
shape draws the board no time at all, where it used to draw it once or twice. An Alt-drag of
what is on top never does either: the original stays in the picture and only the copy is live. A
peer is told of what is held at the press (`local_live_ids`; `ci_peers.rs` ›
`what_is_pressed_is_told_to_peers_before_it_moves`). A drag draws the board as it
begins, and once more at the end when what it carried lies under something else. Held in
`ci_drag_keeps_picture.rs` and `e2e/layer.spec.ts`, which counts each step.

**What is new is painted over the picture.** A pen stroke or a new shape is not a reason to
draw the board again: it is painted on top of the kept picture, unless something above it in
the stack comes within reach of its ink, in which case the board is drawn once as the
gesture ends (`render/append.rs` › `plan_on_top`, `meets`). The reach errs towards a
repaint: stroke width, sketch bow, arrow points, half a font size. Still a repaint: a group
cut by a frame, whether its new member is in sight or not; something already in the picture
whose frame is new or is shown somewhere else; the onion skin; and in a show anything that is
not the top of the stack.

### While a show is on

A scene being played, or an act being looked at (`docs/reference/motion.md`,
`docs/reference/rig.md`). What is live is **what the show changes from one moment to the
next**: every key of `motions_now()` — what moves, what is carried along pinned or as a
label, what an act has hidden — and everything still coming in (`reveal` at a progress
above 0). Of the scenes that can be seen, not of every scene told
([`playback.md`](playback.md) › "What a picture works out"), so it goes by the camera as
well as the moment: worked out at each moment shown (`engine/live.rs` ›
`refresh_show_live`) and again with the live set (`refresh_live`), because a pan while the
show is paused can bring a mover into view. It is **never handed out as a gesture**: a show
is a way of looking, and what `local_live_ids` returns is sent to peers.

What moves is anywhere in the stack, with still things among it that are over one mover
and under the next. Two pictures cannot say that. So in a show (`PaintView::showing`):

- `front` is everything under the **first** live element;
- `above` is everything over the **last**;
- **the whole span between them is painted at every moment, in order**, still things and
  all (`live_span`).

That is the stacking a full repaint gives, and it is never wrong — only slower the further
apart the first and the last mover are. One thing bobbing in the middle of 2,000 is one
element a frame. A story whose movers are spread through its stack paints most of what is
on screen, as it did before.

**On screen is where the show has a thing.** What the frame is handed is culled to the
window (`engine/frame.rs` › `paint_view`), and for what a show moves the question is asked
of its box **as shown** — its box at rest through the show's matrix, with room for a line
a motion has bent (`render/bounds.rs` › `shown_bounds`, `intersects_viewport_shown`) —
in the three places that ask it: the cull, the painter's own while the camera moves and
when it repaints a strip (`wasm/paint.rs` › `paint_layer`, `device_bounds`), and
`set_playback`'s test of whether a moment is a new picture (`on_screen`). All three used
to ask it of the box at rest: an act that carried a figure across a scene somebody had
zoomed in on left behind every part of it drawn outside the window, and the moment a
thing came into sight was not painted. The kept layers' key is as sound as it was: a
kept layer holds only what stands still, which is culled where it rests at a camera that
does not move, and how many of those a layer holds is in its key.

What a kept layer must not hold, and how each is kept out:

| what changes                             | why a still thing's picture is stale                           | what moves the key                                         |
| ---------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| a moment goes by                         | it is not: nothing live is in a kept layer                     | nothing — `reveal_revision` is **not** in `kept_key`       |
| a thing begins to come in, or arrives    | it was in a layer, or now belongs in one                       | the live set changes → `static_revision`                   |
| a seek: all blank → all arrived, or back | what has **not begun** is painted in no layer; nothing is live | `waiting_revision` (`engine/playback.rs` › `show_reveal`)  |
| the show starts or ends                  | no frame has a border or a name in a show                      | `waiting_revision`, and `showing`                          |
| a peer edits something that stands still | it is in a layer                                               | `static_revision`, as in a gesture                         |
| a live element is deleted                | the cut moves                                                  | the count in the key                                       |
| a peer moves a frame, not what is in it  | what stands still is cut where the frame is shown now          | `still_cuts` in `kept_key`                                 |
| the camera moves, the window is resized  | another view                                                   | the key's scale and size; `plan_layer` compares the camera |

`reveal_revision` keeps its meaning — a new picture — and still keys the **whole**
picture (`layer_key`), which is what a show with nothing live is painted from: a held
scene of still things is one picture, painted once. What a peer previews while a show is on
moves it too (`engine/peers.rs` › `set_peers`): under a moving camera the whole picture is
what is painted, live things and all, and nothing else in its key would tell.

**Under a moving camera a show keeps nothing.** No kept picture outlives a frame of a
flight, and painting two of them and the span costs more than painting the screen once, so
while `in_motion` a show is painted as a whole picture each frame — as it was before any
of this — and `above` is let go until the camera lands. What that costs is held for one
case, `e2e/flightBudget.spec.ts`: eleven flights of 0.95 s through twelve nested scenes of
a hundred shapes each, 2.4 to 3.2 ms a frame at the 95th percentile and sixty moments a
second shown (Playwright image, a developer's machine, 2026-12-29). A flight over
thousands of shapes or hundreds of pictures is not measured. **And one thing that spec
found and does not hold:** the same shapes written without a `sizeScale` — at a depth of
two million, things as the engine would never write them — cost 270 to 540 ms a frame from
the ninth scene down. Not chased; a board drawn in the app carries the scale.

**A layer on nothing is not bit for bit a full repaint.** `above` is painted on a
transparent canvas and laid over the board; a full repaint paints each thing onto what is
under it. A canvas holds colour multiplied by alpha in eight bits, so a translucent fill
or the soft edge of a line can come out a level or two of 255 away. Measured
(`e2e/showLayers.spec.ts`, 17 shapes lying across each other): about 600 pixels of 345,600
differ by 1, one or two by 2. On the world tour's thin freehand lines, at 83 moments of
its seven scenes — ten part drawn and two held in each — no pixel of 1,024,000 is more
than **2** levels from a full repaint, at most 801 of them differ at all (Egypt, as the
great pyramid goes up), and at 70 of the 83 moments none does. The spec's bound is 8
levels and 1% of pixels, and its last test holds the story to it at three moments a scene.

**What it costs**, `e2e/motionBudget.spec.ts`, 2,000 elements held in a scene with one
bobbing, in the Playwright image on a developer's machine, 2026-12-29:

|                            | before (a full repaint a moment) | now           |
| -------------------------- | -------------------------------- | ------------- |
| elements painted a frame   | 2,000                            | 1             |
| p95 CPU a frame            | 7.0 ms                           | 0.9 to 1.3 ms |
| of which painting (p95)    | 6.1 ms                           | 0.1 ms        |
| of which building (median) | 0.7 ms                           | 0.8 to 1.0 ms |

**The floor is the build, not the paint.** `paint_view()` is worked out afresh for every
frame and is proportional to the scene, not to what moved: the cull over every element,
the frame clips (every frame's children), what moves in the scenes on screen (this board is
one scene), the scratch boxes. On this board that is 0.8 to 1.0 ms of a 0.9 to 1.3 ms frame. The same 2,000
shapes with no scene round them and nothing played build in 0.1 to 0.2 ms
(`e2e/cameraBudget.spec.ts`); how the other 0.7 ms splits between the scene's 2,000
children and the show is not measured. The timer the figures come from ticks in tenths of
a millisecond.

## Pictures, ahead of the scene that shows them

**VERIFIED**, 2026-12-29: `scene/ready.rs`, `wasm/pictures.rs`, `wasm/thumbnail.rs`,
`wasm/paint.rs` › `decoded_image`, `evict_images`; `e2e/filmBudget.spec.ts`. A fresh
design: Excalidraw plays nothing and keeps its pictures in a file store.

A browser decodes a picture some time after it is handed one, and until then the painter
has only the element's faint box to paint. A vector picture (an SVG `data:` URL, what
Vectorize's "one picture" writes) is parsed **on the page's own thread**: 3.6 ms each for
the 120 to 160 kB ones of the board this was measured on, in the test browser. Two things
followed, both measured before anything was changed (a generated board of 490 such
pictures in 35 scenes, 65 MB; `e2e/pictureFilm.ts`):

| what a person did                      | what happened                                                                                                            | why                                                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| opened the board and touched nothing   | 2.5 s after it opened, no animation frame for 2.1 s (one task of 1.7 s); 2.7 s on the private board it was first seen on | the gallery's small picture paints the **whole board**: it handed all 476 pictures not on screen to the browser in one call, and painted a faint box for each |
| the same, with that picture never made | no gap, no long task                                                                                                     | so it is that, and not the save (no request, no IndexedDB write) and not the board's own frames                                                               |
| played the board                       | a scene's first frame had faint boxes for its pictures                                                                   | they were decoded when first painted                                                                                                                          |

So pictures are got ready **a few at a time, ahead of being shown**, and nothing is shown
that is not whole:

- **`engine.sceneReady(frameId)`** — a poll, once a frame; the engine has no promise to
  give. It names the pictures on show in that scene (`scene/ready.rs` › `scene_pictures`:
  the scene's own, and those in no scene or in a scene already told that lie on its frame
  or within half its size of it), begins the decoding of at most `PICTURES_AT_ONCE` (3)
  at a time — this scene's first, then those of the scene after it on the path — and
  answers whether every one of this scene's is there. The player and the exporter hold a
  scene back until it is (`docs/reference/playback.md` › "Playing"). The three are the
  page's, not the poll's: what was begun for a scene asked for before, or by the painter,
  counts until it is decoded.
- **A picture the browser cannot read is not waited for.** It is a state of its own
  (`PictureState::Broken`, said by the image's `error`): its faint box is painted, on the
  board, in a show and in an export, where there used to be nothing at all.
- **What is asked for is kept.** The cache held 32 decoded pictures and, past that,
  dropped everything not on screen at the next full repaint — which is what a scene about
  to be shown is. `evict_images` keeps what the last poll named as well. `clearPlayback`
  lets it go.
- **A picture got ready ahead repaints nothing.** A decode used to throw away the kept
  layers and ask for a frame, whoever had asked for it; a scene got ready during the one
  before would have repainted that one fourteen times. Now only a picture whose faint box
  has been painted does (`pictures.rs` › `arrived`).
- **`engine.picturesReady()`** is the same poll for every picture on the board, and
  **`engine.thumbnailStep(budgetMs)`** is the gallery's picture made over as many calls as
  it takes: it asks `picturesReady`, then paints a run of eight elements at a time onto a
  canvas of its own and lays it over the picture so far, until about `budgetMs` have
  gone; it answers `null` until the picture is whole. One call for that board was a third
  of a second (331 ms). What is in the picture and how it is framed is worked out once a
  picture, not once a step — kept while the scene's revision, the fonts, the theme and the
  dark flag stand — and the frames' names are looked for on the last run only
  (`export/thumbnail.rs` › `thumbnail_step`; `wasm/thumbnail.rs` keeps the canvases and the
  painting). The host takes a step in idle time
  (`docs/reference/thumbnails.md`). The picture is `exportThumbnail`'s: the same scope,
  frame and painter, held together by `e2e/thumbnailStep.spec.ts` — within 5 levels of 255
  on a board that is all translucent boxes over each other, for the reason in "A layer on
  nothing is not bit for bit a full repaint" above.

**`picturePlaceholders`** in `debugSnapshot().rendering` counts every faint box painted in
place of a picture, by a frame or by an export, since the page loaded. The editor at rest
still paints them — a board that opens, a picture scrolled into view, the board after a
show has let its pictures go — which is the placeholder doing its job. A played scene, a
slide presented by hand, an exported one and the gallery's picture never should — but for a
picture that cannot be read — and the budgets read it either side of each.

**Presenting by hand** (`draw-chrome/wholeStep.ts`). An arrow used to fly to a slide whose
pictures nobody had asked for: 193 faint boxes over five moves on the 50 MB board, presented
as it opened. Now a step waits for its slide's pictures with the slide before still up
(`sceneReady`, a tenth of a second there) and is then simply there; meanwhile the rest of
the board is got ready a few pictures a frame (`picturesReady`), and once it is, steps fly
as they always did — at once on a board without pictures. They are kept for as long as the
presentation lasts. Following someone else's presentation still flies to what may not be
decoded yet.

After, on the same boards (`e2e/filmBudget.spec.ts`, Playwright image, a developer's
machine, 2026-12-29):

|                                              | before                             | now                                                  |
| -------------------------------------------- | ---------------------------------- | ---------------------------------------------------- |
| longest gap between frames, board left alone | 2,111 ms (65 MB), 1,441 ms (50 MB) | none over 100 ms                                     |
| the gallery's picture of the 50 MB board     | 12 % ink, 294 faint boxes          | 57 % ink, none; 181 steps, 16 ms the longest (65 MB) |
| faint boxes in a play of 22 scenes           | 87                                 | 0                                                    |
| ink of a scene's first picture, first frame  | 0 % in 21 scenes of 22             | 100 % in all                                         |

What it does not do:

- **It does not make a decode cheaper.** A scene of more pictures than can be decoded
  while the one before it plays (three a frame) is waited for: the scene before keeps its
  last moment on screen, and the film ends that much later.
- **It does not bound memory by bytes.** What is kept is a scene's pictures and the next
  scene's, whatever they weigh; the gallery's picture needs every picture on the board
  decoded at one moment, as it always did.
- **The editor still shows a faint box** for a picture it has to decode on the spot, for a
  frame or more. Coming back from a show to the board is one of those moments.
- **Fonts are not waited for**, only pictures.

## Frame cost is two different numbers

**VERIFIED.** `medianFrameMs` is the wall interval between a frame and the turn of the loop
before it, painted or not — display cadence plus everything else on the page, and
meaningless when the browser is idle between scripted steps (it reads in the seconds). `medianBuildMs` + `medianPaintMs` is _our_ CPU. A slow
interval with a fast paint means the time is going somewhere that is not us.

Reported as median and p95 over a ring of the last 120 frames painted, not as a mean: frame costs are a floor
with occasional spikes, and a mean hides exactly the spikes anyone looking is hunting.

## What does not exist here

**VERIFIED.** No dirty regions — `take_dirty` is a boolean and the canvas is composed
whole, so "half the screen updated" is not a failure this architecture can have. No spatial
index — hit testing is a linear scan. No per-element bitmaps: the only offscreen pictures
are the static layer and the one kept over what is live ("Kept layers round what is
live"), which is also the one a pan carries its picture through and the one the exact
picture of a heavy board is painted into a part a frame, each the size of the board. No more than those two: when a show's movers are
spread through the stack, what lies between the first and the last is painted each frame.

**IMPLEMENTATION DETAIL:** Excalidraw splits static and interactive rendering across two
_canvases_; we use one canvas, two passes, plus the static-layer bitmap above. The
invariant theirs preserves — do not redraw the document to move a handle — is the same one
`reuses` measures here.

## Canvas state is sticky

**VERIFIED**, the hard way. Dash, line width, stroke and fill survive between draw calls
and between passes. Chrome that does not set what it needs inherits whatever the last
element wanted: selection frames were once drawn in the dash of the last shape painted,
which reads as no frame at all.

## Arrowheads: the modern six, the legacy four

**VERIFIED.** `Arrowhead` carries **eleven** modern values — the eight ordinary heads plus the
**six** cardinality marks of ER diagrams' crow's-foot notation — and the oracle's legacy four
(`dot`, `crowfoot_one`, `crowfoot_many`, `crowfoot_one_or_many`, `types.ts@1118751f:350-355`)
are **not** a second set of values. They are read-only compatibility:

- the engine's enum has no legacy variant; the four are `#[serde(alias)]`s on their modern
  names (`engine/crates/draw-engine/src/scene/element.rs:77,84,86,88`);
- nothing on the writing side can produce one, so `ARROWHEADS` in three places
  (`scene/element.rs:112`, `engine/src/types.ts:66`, `packages/contract/src/element.ts:48`)
  lists the modern values only, and the four appear solely in
  `LEGACY_ARROWHEADS` / `WIRE_ARROWHEADS` (`element.ts:72,83`) — what the wire _accepts_;
- the oracle does exactly this, in `normalizeArrowhead` (`arrowheads.ts@1118751f:3-21`) called
  from `restore.ts@1118751f:616-617,657-661`.

So a board saved holding `crowfoot_one` **loads as `cardinality_one`** — the modern mark, drawn
with the modern geometry — and the next save spells it the modern way. Pinned through
`load_scene`/`export_json` in
`engine/crates/draw-engine/tests/ci_cardinality_props.rs`.

A mark is **not** half-circle symmetric between the two ends of a line, and the property suite
deliberately does not claim it is: `getArrowheadPoints` measures its "just behind the tip" point
from `B(0.3)` _into_ the curve it reads (`bounds.ts@1118751f:790-812`), so both ends of a
two-point line measure from the same origin, and the two tips sit at angles opposite only on a
straight body. What is asserted instead is that the mark is **anchored on and oriented by its own
end** — the base on the line's own axis, and the whole drawing equivariant under translating or
turning the line. See `docs/reference/export.md` for the SVG side and
`e2e/arrowheads.spec.ts` for the canvas.

**KNOWN GAP:** an arrowhead value the engine does not know at all — one from a _newer_
Excalidraw — fails the whole document. `elements_from_json` (`export/json.rs:32-34`) deserializes
the entire `elements` array in one `serde_json::from_value`, so a single unknown variant returns
`None` and `load_scene` keeps the previous scene; the oracle loads the board and draws the head
as a plain arrow (`shape.ts@1118751f:567-576`, the `default:` arm). A data-compatibility bug, not
a format one; it needs its own task, because the load path is shared by every element.

## Open

**VERIFIED** — `scrolls` counts the frames of a moving camera that showed the picture
they had, moved or scaled (`MotionBlit`). The other thing of that name, `LayerPlan::Scroll`
— redrawing only the strip a pan at rest uncovers — is worked out and **not taken at
rest**: it is painted as a redraw, for the seam. While the camera moves it is what
`plan_carry` does, when `scroll_is_worth_it` (whose comment records the measurement,
1592ms vs 1006ms on 300 screen-sized shapes).

**NOT REPRODUCED** — an earlier pass of this page recorded up to 16 levels of 255 in a
few dozen pixels of the world tour, from a probe that was not kept, and could not say
why: every element of the story is opaque and nothing is painted with anything but
source-over, so eight-bit rounding should stay within a level or two. Measured again
with the comparison `e2e/showLayers.spec.ts` defines (the same board with an unseen
mover under everything and one over, so the span is the whole stack), it does: **2 levels
at the worst** over 83 moments, on the story as it is and on the story as it was before
it was rigged (`git show HEAD:apps/web/src/lib/stories/worldTour.osidraw.json`, 2 levels
too). What the earlier figure was measured against is not recorded, so it cannot be
said what it measured; the bound is now held on the story itself. One thing that
comparison still does not do: its full repaint is the span painter with the span made
the whole stack, not the picture the board is painted from at rest.

**UNKNOWN** — what a show costs on a board whose build dominates. The floor above is one
measurement on one board; what moves is worked out once a picture (`engine/seen.rs`) and
kept for no longer, and nothing keeps the frame clips between frames.
