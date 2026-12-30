# Vectorize

Right-click one unlocked image → **Vectorize image…** traces the picture and puts the trace
where the image was, as one of:

- **editable shapes** (the default) — every traced region a filled, closed line, all of them
  in one new group;
- **one vector picture** — a single image element whose picture is the trace as an SVG,
  which stays sharp however far the board is zoomed;
- **drawn lines** — the lines a pen would have drawn the picture with, each a freehand
  stroke as wide as the line was, over its colours as filled shapes, in the order a hand
  would draw them: [The line plan](#the-line-plan), [Drawn lines](#drawn-lines); or
- **its own shapes** — an SVG only, and then the first choice and the one the dialog opens
  on: the paths it is made of, with nothing traced: [Its own shapes](#its-own-shapes).

Whichever it is, it is one engine call and one step of history: one undo takes the trace away
and gives the image back. Confidence markers as in the other references: **VERIFIED**
(pinned by a test named here), **MEASURED** (a number from the command in
[Performance](#performance)), **DESIGN** (a choice, with its reason).

## Where each part lives

| part                | where                                                                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| the tracer          | `engine/crates/draw-trace` — its own WASM, `engine/pkg/draw_trace*`                                                                                                                  |
| its thread          | `engine/src/vectorize.worker.ts`, driven by `TraceWorker` in `engine/src/vectorize.ts`                                                                                               |
| the insert          | `engine/crates/draw-engine/src/engine/vectorize.rs`, bound in `wasm/vectorize_api.rs`                                                                                                |
| the insert, from TS | `DrawEngine.vectorizeImage` (`engine/src/engine.ts`)                                                                                                                                 |
| presets, caps, copy | `apps/web/src/lib/draw-chrome/vectorize.ts`                                                                                                                                          |
| the dialog          | `VectorizeDialog.svelte`, opened from `DrawModals.svelte`                                                                                                                            |
| the menu entry      | `menu.ts` › `vectorizeId` (one selected, unlocked image) and `vectorizeAction`, the one declaration both menus read — `DrawContextMenu.svelte` and the palette's `commandPalette.ts` |
| the benchmark       | `perf/vectorize/` — not a test, nothing gates on it                                                                                                                                  |
| the line plan       | `engine/crates/draw-trace/src/plan/` — in the tracer's WASM, read by `TraceSession.plan()` and handed over flat by `.lines()`                                                        |
| the plan, kept      | `engine/crates/draw-engine/src/scene/draw_plan.rs` (`TraceLines`, `DrawPlan`), `engine/picture_plan.rs`; read for scenes by `apps/web/src/lib/draw-chrome/drawPlans.ts`              |

The boundary rule holds: the tracer runs in the browser, the server never sees anything
but the elements the insert makes.

## The tracer

**DESIGN** — `draw-trace` wraps the tracing core of the Univers42 fork of
[vtracer](https://github.com/Univers42/vtracer) (the `vtracer` crate only, no CLI or
bindings), taken as a **git dependency pinned to `b79628f`** rather than vendored: it does no
I/O, builds for `wasm32` as it is, and a pin means a push to the fork cannot change what a
board traces. It adds what the board needs on top: a clamped config the page may send
(`config.rs`, unknown fields refused), the rings an editable insert needs (`rings.rs`), and
the stats the dialog shows.

**DESIGN** — its own WASM module, never linked into `draw-engine`, loaded only inside the
worker. A board that never vectorizes never downloads it, and a trace — seconds of
clustering on a photo — cannot freeze the board. Cancel is `Worker.terminate()`; there is no
other way to stop a thread that is busy. The next trace opens a new worker over the bitmap
the dialog kept.

| module                | bytes                                                      |
| --------------------- | ---------------------------------------------------------- |
| `draw_engine_bg.wasm` | 1,355,882 → 1,374,621 (+18,739: the insert, no tracer)     |
| `draw_trace_bg.wasm`  | 459,661 (167.6 KB gzipped in the production build), lazily |

`scripts/wasm-build.sh` builds both crates and refuses to when either drifts from the
`wasm-bindgen` CLI pin; `docker/web.Dockerfile` checks both outputs are there. Vite serves
the worker from source in dev and emits it under `_app/immutable/workers/` in a production
build, with the tracer's WASM as an asset beside it — checked by hand against `vite preview`
(a 240 × 160 picture traced, inserted and painted, no page error), not by a gate.

**The pipeline.** The dialog decodes the element's `dataUrl`, brings it down to
`TRACE_MAX_SIDE` (1024 px) with `scaledToFit`, and hands the bitmap to the worker, which
reads its pixels through an `OffscreenCanvas` into a `TraceSession`. The session keeps the
clustering, so a dial that does not feed it (smoothness) re-renders without re-clustering.
Each render reports progress by phase — _segment_ ("Finding colours", 80% of the bar),
_compose_ ("Tracing outlines"), _optimize_ ("Smoothing curves"). A preset retraces at once;
a slider after 300 ms still, so a drag is one trace. Renders run one at a time and the newest
request replaces a queued one.

## Editable shapes

**DESIGN** — always **stacked** (`Hierarchical::Stacked`), whatever the preset: each colour
is painted whole over the ones below it, so each region is one element that still reads
correctly on its own. A cutout trace shares boundaries that would have to be split back
apart to become elements at all.

What the insert makes of each traced region, and why:

- **Curves flattened adaptively** to within 0.25 traced px (Fischer's bound on a cubic's
  distance from its chord), points rounded to hundredths, repeats dropped, ring closed —
  `flattening_stays_within_the_tolerance`, `rings_are_closed_small_enough_and_free_of_repeated_points`.
- **Holes.** vtracer's regions are filled by SVG's non-zero rule, holes wound the other way;
  a line element is one closed polyline. Colour layers come out solid when stacked, but
  line art traces only the dark parts, so the paper inside an `O` is a hole
  (`colour_layers_are_solid_but_line_art_keeps_its_holes`). Each hole goes to the smallest
  outer ring containing it and is **spliced in as a zero-width keyhole** — across, round the
  hole the other way, back along the same line — the splice `bucket_fill.rs` makes for a
  fill with islands. **VERIFIED** by painting both under either fill rule
  (`every_hole_is_spliced_so_the_rings_paint_what_the_trace_paints`,
  `the_hole_shows_what_was_under_it_in_the_source`).
- **One element per outer ring**, so a region in several pieces is several elements: the
  dialog counts _shapes_ (rings) for an editable insert and _regions_ for a picture.
- **Point cap.** A ring over `MAX_POINTS_PER_ELEMENT` (10,000) is simplified
  (Ramer–Douglas–Peucker) in `draw-trace` before its holes are spliced — the only order that
  keeps a keyhole zero-width — and the engine holds any ring it is handed to the same cap
  in board units, tolerance from 0.1 doubling until it fits
  (`a_ring_over_the_point_cap_is_simplified_to_fit`: 12,000 points on a radius-150 circle
  come back ≤ 10,000, every one within 0.02 of the circle).
- **The element** is what a bucket fill makes: a closed `line`, `backgroundColor` the
  region's colour, solid fill, roughness 0, `roundness: null`, the image's opacity
  (`every_ring_is_a_closed_filled_line_that_paints_like_the_trace`).
- **No stroke** (transparent, width 1). The regions are stacked, so the edges already are
  where the colours meet; a stroke would widen each region into the one above it and draw
  along every keyhole's bridge. vtracer's SVG has none either, so both modes look alike.
- **Placement.** All of the trace goes directly above the image in one run
  (`place_above`), in one new group added _inside_ the image's groups, in the image's frame,
  and is left selected (`the_trace_sits_directly_above_the_image_grouped_and_selected`,
  `the_trace_joins_the_image_s_groups_and_frame`). An image already 32 groups deep gets no
  new group rather than an element the contract refuses
  (`an_image_as_deep_in_groups_as_they_go_adds_no_group`).
- **The image goes** (a tombstone, as a delete makes) unless _Keep the original image_ is
  ticked — off by default, since a trace is asked for to replace a picture
  (`keeping_the_original_leaves_it_under_the_trace`).

## One vector picture

A clone of the image — same box, angle, mirror, groups, frame, opacity — with a new id,
`version` 1, and `dataUrl` = `data:image/svg+xml;base64,…` (the contract's `dataUrl` must be
base64; a `;utf8,` URL is refused as `not-a-picture`) — `a_picture_takes_the_image_s_place`.

**VERIFIED — sharp when zoomed, with no engine change.** Chromium redraws an SVG `<img>` at
the scale it is drawn, so the painter's `drawImage` stays crisp. `e2e/vectorize.spec.ts`
measures the anti-aliased ramp across the right edge of a traced square at 8× zoom: the
raster original's is 6 px wide (the spec requires > 4, so it would notice a blurry control),
the SVG's 0 px (required ≤ 3).

## The line plan

**DESIGN, ours** — a traced region is the _outline_ of a mark; a hand draws its _middle_.
The plan is the picture as the strokes it was drawn with: each stroke a line along the
middle of a mark with half the mark's width at every point, each colour a closed outline,
grouped into the things they make up and put in the order a hand would draw them. It has
two uses and one reader: [Drawn lines](#drawn-lines) puts it on the board, and
`Enter: Draw` on a picture uncovers the picture along it
([`playback.md` › A picture is drawn in](playback.md#a-picture-is-drawn-in)).

It is read in the tracer's worker, by `engine/crates/draw-trace/src/plan` — std-only Rust,
no new dependency — in these steps, each its own file:

| step       | file       | what                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ink        | `ink.rs`   | the paper is the commonest brightness; a dark one is a board and the picture is read turned over; a sheet in uneven light — a grainy one with a shadow across a corner too — has its light evened out block by block; the ripples a JPEG leaves round a strong mark are taken off; a mark is ink from **half way** to the darkest ink near it, so a soft edge is cut where the eye puts it; colour is what is off the paper and not dark; specks join the mark they lie in or are counted |
| line, area | `thin.rs`  | an exact distance map says how wide everything is; what is wider than 2.2 times a typical line and a pixel is an **area**, the rest is **line** and is thinned to its middle (Zhang and Suen)                                                                                                                                                                                                                                                                                             |
| strokes    | `graph.rs` | the thinned lines as a graph: spurs no longer than the line is wide go, the short stub a thick crossing thins to is closed up — every one of them, however many a line has — and at a meeting the two arms that run straightest on are one stroke through it                                                                                                                                                                                                                              |
| widths     | `mod.rs`   | each point's width is measured **between pixels** on the picture's own soft edge, each end is moved to where a round end just reaches the end of the ink, and the stroke is thinned out keeping its place and its width                                                                                                                                                                                                                                                                   |
| areas      | `areas.rs` | the areas' colours (at most a handful, the picture's own) and their outlines, holes cut in; a patch with no middle — a band of an in-between colour along an area's edge, which is what a soft edge is once a small picture has been enlarged — joins the area beside it                                                                                                                                                                                                                  |
| order      | `order.rs` | marks that touch are one thing; things are taken as a page is read, each finished before the next, its lines and then its colours; within a thing the pen goes to the nearest end next, and what goes round others is drawn before them, and they before what is beside it                                                                                                                                                                                                                |

- **A photograph is told apart** — no paper, or under 35% of it, more strokes than a
  drawing has, or on white paper things that are shaded all over, as a product on a white
  sheet is (`mod.rs` › `modelled`) — and its plan says so (`PlanStats.kind`): Draw scribbles it in, and Drawn
  lines says what it would be, a rough stencil of its darks
  (`a_photograph_is_told_apart_and_still_given_something`).
- **What it is drawn on is kept beside the marks**, when that is not white paper: a dark
  board, a coloured card, the tile an app's mark sits on (`LinePlan.ground`: its colour and
  how far it reaches — the whole picture, or what of a see-through one is not see-through).
  A paper within forty levels of white is paper; so is a sheet that had its light evened
  out. On such a ground what is see-through is no mark, and on paper what is wholly clear
  (`chalk_keeps_its_board_and_paper_is_no_ground`,
  `a_mark_on_a_see_through_tile_keeps_the_tile_and_its_clear_corners_are_no_marks`).
- **The ripples of a JPEG are nobody's marks** (`ink.rs` › `clear_ringing`). A JPEG file
  leaves faint squares and dots within sixteen pixels of a strong mark. How strong is
  measured in each picture, on the paper just beside its strong marks, and what is weaker is
  paper there; a pale wash or a pale line stands further out than that and stays. Fourteen
  marks saved at any quality from 95 to 30 are fourteen lines; before, up to 236
  (`plan.rs` › `the_ripples_a_jpeg_leaves_round_a_mark_are_nobodys_marks`,
  `a_jpegs_pale_wash_and_pale_line_are_still_marks`).
- **A line at 45 degrees keeps its length.** An even number of pixels wide, it thins to a
  staircase, and Zhang and Suen's rule eats a staircase from one end for as long as
  anything else is still being thinned. The board's own X came back with one arm 14 units
  short of 170; `thin.rs` › `stair_end` keeps the end
  (`a_slanted_line_of_an_even_width_keeps_its_length`, red at "it starts at row 161, not
  10").
- **It crosses flat** (`FlatLines` → `TraceLines`): typed arrays in fractions of the
  picture, a half-width a fraction of its width, so the engine never needs the size it was
  read at (`what_crosses_to_the_engine_is_in_fractions_of_the_picture_and_adds_up`).
- **The size it is read at** is `drawPlans.ts` › `planSize`: brought down to 1024 px when
  larger, and **read at twice its size under 720 px** — a small picture's lines are a pixel
  or two wide and thin to dashes ([What it was tried on](#what-it-was-tried-on), 13).

## Drawn lines

`DrawEngine.vectorizeImage(id, { as: "lines", lines }, options)` →
`vectorize_to_lines` (`engine/vectorize.rs`). One group, one step, where the picture was
— placed, turned and mirrored as a trace is ([Where the trace goes](#where-the-trace-goes)).

- **A mark is a freehand stroke that carries its own width**: `strokeWidth` is the mark's
  widest, and `pressures` say the rest (`drawing.md`; `freehand.rs` ›
  `pressure_for_radius`). Round ends, no taper; the eraser cuts it, a joint can be put on
  it, and it is drawn in at that width.
- **A colour is a closed filled shape**, as a traced region is.
- **Stacked thing by thing in the plan's order**, each thing's colour under its lines —
  so in a scene the picture is drawn a thing at a time
  (`drawn_lines_are_strokes_that_carry_their_width_over_filled_shapes_in_one_group`).
- **Its ground first, under all of it**, when the plan has one — or white chalk comes back
  white on a white board
  (`what_a_picture_is_drawn_on_is_laid_under_its_drawn_lines_and_is_no_part_of_its_plan`;
  `e2e/vectorize.spec.ts` › "white chalk on a dark board…").

**The dialog** — the third choice of _Insert as_. It reads the picture itself, at
`planSize`, in a worker of its own (the traced regions' worker holds the picture at the
size the dials want). It shows **the count** (lines, colour areas, points: `4 lines · 1 colour area · …`),
**the plan's own picture** as the preview, and, under _What is not kept_, what the plan
could not turn into lines (`vectorize.ts` › `linesNotes`): marks too small to draw and how
many — a mark away from any line, not the crumbs of a line's own soft edge, which lie
within two pixels of its ink and used to be counted: 39 for a clean drawing that lost
nothing (`draw-trace/src/plan/areas.rs` › `near_ink`) — that a colour area is one flat colour, that the picture looks like a photograph, and — on a
dark board — that dark lines do not show there, since a stroke is the colour it is under
both themes.
The dials are out of reach and say why: the lines are read off the picture as they are.
No lines at all, or more than the cap, and Insert is off with the reason
(`linesBlocker`). Every word is in `LINES_WORDS` with `LINES_WORDS_FR` beside it.

**MEASURED — the round trip** (`e2e/vectorize.spec.ts` › "the board's own strokes, made a
picture, come back as the same lines"): eight strokes drawn on the board with a marker's
even width — a flat line, a slanted one, a red wave, a ring, a cross, a corner and a dot —
exported as a picture at 2×, read at 1024 px (1.65 px a unit), and inserted as drawn lines.

| what                                     | figure                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------ |
| lines back                               | 8 of 8, the red one red                                                        |
| farthest any point is from its stroke    | 0.07 to 0.59 units (required ≤ 1.5)                                            |
| each end, from the end of what came back | 0.19 to 0.72 units (required < 1.5)                                            |
| length back                              | 0.995 to 1.000 of what was drawn (required 0.97 to 1.03)                       |
| width back, the mean along the line      | 3.96 to 4.03 for 4, 5.00 for 5, 5.95 and 5.96 for 6                            |
| points                                   | 2 to 62 a line: 4 for the flat one, 51 for the wave's 47, 62 for the ring's 49 |

The corner came back 4.04 wide for 5 (3.15 to 5.12 along it), and the plan had measured
what was drawn: the board then thinned such a stroke into a right angle. Since 2026-12-30
it does not (`drawing.md` › "How wide a pressure is"); this figure was not taken again.

## Its own shapes

**A fresh design, 2026-12-29; no oracle.** `DrawEngine.vectorizeImage(id, { as: "own",
shapes }, options)` → `vectorize_to_own_shapes` (`engine/vectorize.rs`), from what
`svgShapes.ts` read off the document ([`images.md` › An SVG's own
shapes](images.md#an-svgs-own-shapes)). One step, where the picture was — placed, turned
and mirrored as a trace is.

- **A line is a freehand stroke of one width**: every pressure 1, which is exactly
  `strokeWidth` from end to end (`drawing.md` › "A stroke carries its own width").
  - The board's pen has round ends. A line with flat ones (`stroke-linecap: butt`, what
    nothing said means) stops half its width short, so its ink ends where it did. A dash
    shorter than its line is wide — the ticks of a gauge — is a line **across**, as wide as
    the dash is long (`svg_shapes.rs` › `with_flat_ends`).
  - Its corners are held by two points close beside each, and a stroke that carries its
    own width **is as wide going into a corner as along its runs**: its two sides meet as a
    mitre does, no further out than twice the half-width (`freehand.rs` › `sides`). Until
    this it thinned into every corner, drawn lines included.
- **A colour is a closed filled shape, and a line round it is that shape's own**: a
  freehand loop, coloured in — one thing to pick up, and drawn line first, then colour.
  Under a line thinner than a unit and a half (`LINE_HIDES_ITS_FILL`) it is two things, a
  filled `line` and a stroke over it, because a freehand loop's colour is laid along a
  curve that strays three quarters of a unit from its points.
- **Holes** are cut in along a line of no width, by the rule the shape says (`nonzero` or
  `evenodd`); parts that stand apart are a shape each (`svg_shapes.rs` › `filled_rings`).
- **A broken line is its dashes**, each a stroke, in a group of their own. A freehand
  stroke has no dashes, and the board's dashes on a `line` are of one length whatever the
  picture's were: tried first, and a 10-long dash 4 wide came back as a row of squares.
- **Its groups are kept**, inside the one new group. A `<g>` that holds a single thing, or
  everything its own group holds, says nothing and is dropped — design programs wrap every
  file in two or three (`kept_groups`).
- **What sticks out of the picture is cut off** at its edge, as the picture cuts it. A hair
  past it — two thousandths of its width, which is a design program's rounding — is on it.
- **The dialog** traces nothing for it. It shows the engine's own picture of what would be
  made (`ownShapes`), how many lines and filled shapes, and under _What is not kept_ each
  kind of thing that was not understood and how many (`vectorize.ts` › `ownNotes`). Every
  word is in `OWN_WORDS`, with `OWN_WORDS_FR` beside it.

What it is held to is `e2e/svgPicture.spec.ts`: the sun of a picture shown at twice its
size is six wide and within a unit of its place, and after the insert fewer than six
pixels in a thousand of the whole picture are plainly another colour.

## What it was tried on

**MEASURED, and looked at** — twenty pictures of the project's own making (the World Tour
story's scenes exported and then spoiled as a scan, a phone, a chalk board, a small JPEG;
its lettering, its mark, its architecture template; a made-up photograph), each read
through the worker at `planSize`, in Playwright 1.63's Chromium on a shared, loaded
machine. For each: the plan drawn over the picture enlarged, the drawn lines beside the
picture, and the picture being uncovered at eight moments. _Lines_ and _areas_ are the
plan's; _on ink_ is the share of the plan's points within a pixel of the picture's ink.
The pictures and the sheets are scratch files, not in the repository; the scans, the
phone and the photograph are synthetic, which is the weakest thing about this table.

| #   | picture                             | read at      | lines · areas  | on ink  | drawn lines                                                                               | uncovering                                               |
| --- | ----------------------------------- | ------------ | -------------- | ------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1–5 | five story scenes, clean, colour    | 1024         | 90–137 · 27–57 | ≥ 0.996 | **pass** — everything there and in its colour; 8 px captions come back garbled            | **pass** — lines, then each colour brushed in            |
| 6–7 | two scenes, lines only              | 1024         | 98, 119 · 1, 0 | 1.000   | **pass**                                                                                  | **pass**                                                 |
| 8   | pencil scan, lines only             | 1024         | 77 · 18        | 0.989   | **pass** — one letter of a heading and the small writing lost; hatching read as areas     | **pass** — the grey paper comes in with the rest         |
| 9   | pencil scan, lines only             | 1024         | 112 · 31       | 0.985   | **pass, weak** — two gaps in a long outline, a heading misread                            | **pass**                                                 |
| 10  | phone photograph of a sheet         | 1024         | 80 · 19        | 0.999   | **pass** — the shadow is gone, the lines are black; small writing lost                    | **pass**                                                 |
| 11  | phone photograph, colour            | 1024         | 86 · 50        | 0.997   | **pass, weak** — colours even again; lines under a dark colour lost, some white specks    | **pass**                                                 |
| 12  | white chalk on a dark board         | 1024         | 97 · 1         | 1.000   | **pass** — on its board (before the ground was kept: white on white)                      | **pass** — each line with a dark edge, the board last    |
| 13  | a 480 px JPEG                       | 960 (twice)  | 213 · 30       | 0.768   | **fail** — the thin outlines come in dashes; colours and bold lines right (at 480: worse) | **weak** — the outline arrives in dashes                 |
| 14  | a see-through PNG                   | 1024         | 114 · 57       | 1.000   | **pass** — as its opaque twin, 3                                                          | **pass**                                                 |
| 15  | lines three times as wide           | 1024         | 154 · 31       | 1.000   | **pass** — 6.4 px lines for the clean scene's 2.9                                         | **pass**                                                 |
| 16  | lettering                           | 1024         | 43 · 0         | 0.987   | **pass**                                                                                  | **pass** — written letter by letter as it is read        |
| 17  | the app's mark, a white H on a tile | 1024 (twice) | 0 · 1          | —       | **pass** — the tile and the H (before the ground was kept: nothing to see)                | **fail** — nothing until the picture fades in at the end |
| 18  | the architecture diagram            | 1024         | 147 · 3        | 0.999   | **pass** — the writing readable                                                           | **pass**                                                 |
| 19  | pencil scan with pale washes        | 1024         | 105 · 32       | 0.957   | **weak** — washes come back grey and speckled, writing lost                               | **pass**                                                 |
| 20  | a photograph                        | 1024         | told apart     | —       | not offered as a drawing: it says it is a photograph                                      | **pass** — scribbled in, row by row                      |

**MEASURED — the worker's time**, best of five, each picture at its own size (`open` — the
WASM and the pixels into a new worker — is 14 to 29 ms more, once):

| picture             | 512 px | 1024 px | 2048 px |
| ------------------- | ------ | ------- | ------- |
| a line drawing      | 30 ms  | 83 ms   | 326 ms  |
| a noisy pencil scan | 35 ms  | 101 ms  | 379 ms  |
| a photograph        | 41 ms  | 133 ms  | 571 ms  |

Two earlier runs of the same pictures, the machine at twice the load, gave 34 · 99 · 387,
40 · 121 · 460 and 45 · 154 · 687: read the second digit loosely. Four times the pixels
is four times the time and no better a plan, which is why a picture is read at 1024.
Natively (`cargo test`, no browser) the same plans take about a third of that.

**MEASURED — what the plan added to the downloads**: `draw_trace_bg.wasm` 462,252 →
658,753 bytes (+196,501; 233,215 gzipped), loaded only by the worker;
`draw_engine_bg.wasm` 3,208,950 → 3,344,185 (+135,235; 1,229,901 gzipped) for the plan
kept on a picture, the uncovering and the insert.

## Where the trace goes

The trace arrives as fractions of the traced picture (`0,0` top-left, `1,1` bottom-right),
so the engine never needs the size it was traced at. Each point is put through the same
transform the painter draws the image with — `T(centre)·R(angle)·S(mirror)·T(−local centre)`,
`wasm/paint.rs` › `element_matrix` — after scaling up to `|width| × |height|`; a negative
extent is a mirror. **VERIFIED** for a plain box, a turn of π/3, a horizontal flip, and a
negative height turned by 2.2 rad (`ci_vectorize.rs` › `the_trace_lands_on_the_image_s_box`,
`a_turned_…`, `a_flipped_…`, `a_flipped_and_turned_image_keeps_its_corners`).

## Refusals

The engine refuses and changes nothing; the dialog, still open, says why. It predicts the two it can from the stats alone (`insertBlocker`) and says which way to
go — Poster → "Try the Photo preset, or fewer colours", Photo → "fewer colours or less
detail", Line art → "less detail"; the engine has the last word on what only it knows.

| refusal           | when                                                                      |
| ----------------- | ------------------------------------------------------------------------- |
| `not-an-image`    | no live image by that id                                                  |
| `locked`          | the image is locked                                                       |
| `held`            | a peer has it selected (`engine.setPeers`)                                |
| `too-many-shapes` | more than `MAX_TRACE_SHAPES` (5,000) things                               |
| `malformed`       | lengths that do not add up, a non-finite number, a colour over `0xffffff` |
| `empty`           | nothing left with an inside                                               |
| `board-full`      | live − the image (unless kept) + new > `MAX_ELEMENTS_PER_BOARD` (20,000)  |
| `not-a-picture`   | a picture that is not a base64 SVG `data:` URL                            |
| `too-large`       | a picture over `MAX_IMAGE_DATA_URL_LENGTH` (6 MB)                         |

Each is a test in `ci_vectorize.rs`; their wording in `vectorize.test.ts`.

**DESIGN — the shape cap.** MEASURED: 4,530 shapes cost 79 ms for the frame they first
appear in and 8.5 ms a frame at 4× zoom; 6,983 cost 129 ms and 11.9 ms; 9,724 cost 182 ms
and 17 ms. Five thousand keeps a zoomed redraw under 10 ms.

## Presets

Three sliders set the tracer's dials: **Colours** 1–16 → `layerDifference = 8·(17−c)`,
**Detail** 1–16 → `filterSpeckle = 17−d`, **Smoothness** 0–12 → `cornerThreshold = 15·s`.
Line art has two colours, not layers, so its Colours slider is disabled.

| preset   | sends                                                                                   |
| -------- | --------------------------------------------------------------------------------------- |
| Poster   | `colorPrecision 6, layerDifference 32, filterSpeckle 4, cornerThreshold 60`             |
| Photo    | `colorPrecision 6, layerDifference 48, filterSpeckle 10, cornerThreshold 180` (default) |
| Line art | `filterSpeckle 4, cornerThreshold 60` (binary clustering)                               |

**DESIGN, MEASURED** — tuned from vtracer's own. On the photo at 1024 px, 6 bits a channel
instead of 8 traces Poster in 1.5 s rather than 3.7 s and Photo in 1.1 s rather than 3.3 s,
for 4% and 1% more shapes; and vtracer's Poster (16 apart, 8 bits) makes 9,724 shapes where
32 apart makes 4,359 at 8 bits and 4,530 at 6. (Measured by setting `PRESETS` to the
tracer's values and re-running the benchmark.)

## Performance

**MEASURED** on an i5-13600KF (20 threads), in Playwright 1.63's headless Chromium, one run
each — variance was not measured, so read the last digit loosely. Traced in the worker,
inserted into an engine showing the image 1200 px wide at a 1280 × 800 viewport, frame times
the engine's own (`paintStats`: build + paint).

```sh
make wasm
git clone https://github.com/Univers42/vtracer third_party/vtracer
git -C third_party/vtracer checkout b79628fa0ff3c735638e4fe949783479a9f2f97a
mkdir -p third_party/trace-images
for f in angel-luciano-LATYeZyw88c-unsplash.jpg 'Cityscape Sunset_DFM3-01.jpg' K1_drawing.jpg; do
  cp "third_party/vtracer/docs/assets/samples/$f" third_party/trace-images/
done
docker run --rm --ipc=host -v "$PWD":/app -w /app -e TRACE_IMAGES=/app/third_party/trace-images \
  mcr.microsoft.com/playwright:v1.63.0-noble node perf/vectorize/run.mjs [longest side]
```

At 1024 px, the size the dialog traces at:

| picture               | preset   | trace   | shapes | points  | SVG     | shapes: insert · first frame · 4× | picture: insert · 4× |
| --------------------- | -------- | ------- | ------ | ------- | ------- | --------------------------------- | -------------------- |
| photo, 1024 × 683     | Poster   | 1450 ms | 4,530  | 122,535 | 1.67 MB | 9.0 · 78.8 · 8.5 ms               | 3.8 · 8.4 ms         |
|                       | Photo    | 1091 ms | 735    | 59,979  | 695 KB  | 2.7 · 29.4 · 5.3 ms               | 1.7 · 3.7 ms         |
|                       | Line art | 64 ms   | 297    | 11,637  | 181 KB  | 0.8 · 9.1 · 2.2 ms                | 0.5 · 1.6 ms         |
| cityscape, 1024 × 717 | Poster   | 234 ms  | 552    | 8,583   | 142 KB  | 4.3 · 11.8 · 2.0 ms               | 1.0 · 4.9 ms         |
|                       | Photo    | 189 ms  | 314    | 13,814  | 195 KB  | 1.0 · 9.3 · 1.6 ms                | 0.5 · 1.4 ms         |
|                       | Line art | 20 ms   | 107    | 3,278   | 47 KB   | 0.4 · 2.9 · 0.7 ms                | 0.1 · 0.9 ms         |
| drawing, 1024 × 410   | Poster   | 425 ms  | 2,251  | 53,297  | 835 KB  | 5.5 · 53.2 · 5.1 ms               | 1.9 · 8.4 ms         |
|                       | Photo    | 318 ms  | 552    | 53,196  | 713 KB  | 1.9 · 24.9 · 3.9 ms               | 1.7 · 3.8 ms         |
|                       | Line art | 40 ms   | 210    | 11,466  | 152 KB  | 0.6 · 8.1 · 1.5 ms                | 0.7 · 1.2 ms         |

At 1440 px (`run.mjs 1440`, the largest a board keeps a picture), the photo takes 2968 ms
with Poster (6,983 shapes, past the cap) and 2551 ms with Photo (1,149) — 2.0–2.3× the time
for 2× the pixels, which is why the dialog traces at 1024. Poster and Photo take 540 and
455 ms on the cityscape, 1175 and 943 ms on the drawing. A picture's first frame is not
reported: it can paint before the SVG has decoded.

## Tests

| suite                                               | what                                                                                                                                                                                                             |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `engine/crates/draw-trace/tests/trace.rs`           | flattening, holes, caps, flat rings, stats (+ config unit tests)                                                                                                                                                 |
| `engine/crates/draw-engine/tests/ci_vectorize.rs`   | mapping, elements, stacking, groups, history, bindings, every refusal                                                                                                                                            |
| `apps/web/.../vectorize.test.ts`, `menu.test.ts`    | presets, slider maps, caps, messages, the one menu/palette declaration, and the scan that fails on a second copy of the label                                                                                    |
| `apps/web/.../commandPalette.test.ts:509`           | that the palette's Vectorize command is that same row — same label, same image id, offered in the five selection cases the menu offers it in                                                                     |
| `e2e/vectorize.spec.ts`                             | both modes end to end, autosave, undo, the zoom sharpness; drawn lines through the dialog, chalk on its board, the round trip of eight strokes                                                                   |
| `engine/crates/draw-trace/tests/plan.rs`            | the line plan on drawn sheets: five marks where they were and as wide, widths between pixels, a cross, light on dark, a scan, a photograph, the order, the ground, the flat form (+ unit tests beside each step) |
| `engine/crates/draw-trace/tests/ci_review_trace.rs` | a clear patch is no mark whatever colour it is stored in, on white and on a nearly white sheet; a pinhole in a wash; a picture a pixel wide; a mark two pixels square                                            |
| `engine/crates/draw-engine/tests/ci_draw_plan.rs`   | the plan kept on a picture, the uncovering, and `vectorize_to_lines`: strokes with their widths over filled shapes, the ground under them, turned and mirrored, every refusal                                    |
| `apps/web/.../drawPlans.test.ts`                    | `planSize`, and the maker that reads the plans a scene needs: an SVG's own shapes first, its pixels when the engine says so                                                                                      |
| `engine/crates/draw-engine/tests/ci_svg_shapes.rs`  | path data, the way a pen goes through an SVG's shapes, and what they are on the board                                                                                                                            |
| `e2e/svgPicture.spec.ts`                            | an SVG drawn in, read safely, turned into its own shapes; a scene as an SVG that draws itself                                                                                                                    |
| `e2e/drawItIn.spec.ts`                              | both ways to lines and on to a film, by hand: brought in, vectorized, drawn by a hand, played, exported twice                                                                                                    |

## Known limits

- **Drawn lines: a JPEG worse than quality 30, enlarged to be read**, still has some of its
  ripples read as marks: fourteen lines came back as nineteen at 30 and twenty-three at 15.
- **Its own shapes: an outer corner sharper than sixty degrees is cut short**, and every
  corner is a mitre, whatever `stroke-linejoin` said.
- **Its own shapes: of a see-through picture, what lies on something shows it.** A picture
  at half strength is faded as one; the things it becomes are each half strength, as every
  thing on the board is, so where two lie on each other both are seen — the edge of a
  colour under a line too thin to hold it, three quarters of a unit at most, too.
- **Its own shapes: sub-paths that cross each other** are taken as standing apart or one
  inside the other. A self-crossing star filled even-odd keeps its middle.
- **Its own shapes: a line widened unevenly** — a group stretched one way — is of one width,
  the mean of the two.
- **Drawn lines: writing under about ten pixels high is not read**, and neither is a line
  under two pixels wide — it thins to dashes. A small picture is read at twice its size,
  which helps and does not cure it (13 above).
- **Drawn lines: a dot twice as wide as the picture's lines is an area**, not a stroke —
  wider than 2.2 times a typical line is colour. It comes back as a filled shape.
- **Drawn lines: a colour is one flat colour.** A scan's pale wash comes back greyed and
  speckled (19), and lines under a dark colour are lost with it (11).
- **Drawn lines: a very soft picture grows bands.** The soft edge between a colour and
  its line is told from a colour of its own by having no middle, two pixels in at the
  size it is read. Softer than that — six pixels of edge — and the edge is read as
  areas of an in-between colour (`a_small_picture_read_at_twice_its_size_…`).
- **Drawn lines: one ground, one outline.** A see-through picture's ground is the outside
  of its largest opaque part: holes in it, and a second island, are not kept.
- **A picture that is all ground is uncovered by its last fade.** A white mark on a tile
  (17) has nothing to draw until the tile is there, and the tile is the rest of the
  picture: Draw on it is a fade a tenth of the entrance long. Fade is the honest choice.

- **An arrow bound to the image is let go of it, not carried onto the trace.** The image
  is removed exactly as a delete removes it, and the delete releases the arrows bound to
  what it takes — the trace arrives under new ids, and the oracle has no way to move a
  binding onto them on a deletion: nothing `fixBindingsAfterDeletion` reaches rewrites a
  bound id, and it substitutes one only when the shape was copied too
  (`fixDuplicatedBindingsAfterDuplication`, `binding.ts@1118751f:2256-2281`).
  A vectorize is not a duplication — the arrow is not part of what was replaced. With
  **Keep original** the image is still on the board, so its arrows stay bound to it. See
  [`binding.md` › When the shape is deleted](binding.md#when-the-shape-is-deleted).
- **A stroke added to a traced shape shows its keyhole bridges**, the zero-width cuts that
  carry its holes. Traced shapes have none, and without one the cuts are invisible.
- **Only the context menu and the command palette offer it**, both from the one declaration
  (`menu.ts` › `vectorizeAction`), for exactly one unlocked image; there is no inspector
  entry and no shortcut. The oracle has no vectorize command at all, in any category, at
  `@1118751f`, so the palette row is this project's own.
- **`MAX_GROUP_DEPTH` is written twice**: the contract does not export it, so `vectorize.ts`
  repeats 32 and `vectorize.test.ts` pins the two together through the element schema.
- **A picture that has not arrived yet** (a peer's image whose bytes are still on their way)
  cannot be read; the dialog says so and offers to try again.
- **The board's window-level shortcuts** (Ctrl+S, Ctrl+O, `?`, …) stop at this dialog: it
  takes the focus on open and hands it back on close (`takeFocus`), and a key that lands
  inside it is left to the dialog — `onAppShortcut` at a dialog (`shortcuts.ts` ›
  `insideDialog`), the style chords at a dialog or a menu (› `insideOverlay`). Escape is
  the one that still passes, because it is how the topmost overlay closes
  (`DrawModals.svelte`). The rules, and what they do not cover, are in
  `docs/reference/shortcuts.md`.
- **Zoomed far past the size it was traced at**, an editable trace shows the facets of its
  flattened curves; the picture keeps the curves.
