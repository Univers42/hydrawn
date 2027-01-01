# Depth

The camera goes from `1e-10` to `1e10` — ten decades each way of 100% — and the board is
the same board at every zoom in between. Excalidraw's goes from 10% to 3000%
(`MIN_ZOOM`, `MAX_ZOOM`, `packages/common/src/constants.ts@1118751f:359-360`).

**This goes beyond the oracle, by the owner's decision (2026-12-28):** "the depth entirely
infinite, like Prezi". It is not infinite. It is as deep as the numbers go, which this page
says exactly, under [Where it ends](#where-it-ends).

## The rule

**Past the oracle's range, the board behaves on screen as it does at the oracle's limit.**

Inside 10%–3000% nothing changed: every constant is the oracle's, and every test that
pinned one still does. Past it there is no oracle to port, and one rule does the work of
forty design decisions.

Excalidraw states many thresholds in world units: a draft under 2 across is a slip, an
arrow reaches a shape 15 away, an arrow key moves by 1, a label is padded by 5. Each of
those is a number of _pixels_ at any zoom the oracle reaches. Kept as world units past
it, a slip at 300,000% is 6,000 pixels and nothing can be drawn; at 0.001% an arrow key
moves a ten-thousandth of a pixel.

So each is multiplied by a unit that is exactly 1 inside the range:

| Unit                               | What it is                                                        | Used for                                                                                                                                                                                                           |
| ---------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `depth_unit(scale)` (`camera.rs`)  | `clamp(scale, 0.1, 30) / scale`: one oracle world unit, at a zoom | What a **gesture** is judged by (`DrawEngine::unit`): a draft that is a slip, a frame too small to keep, a text box against a click, a marquee, a lasso's tremor, an arrow key, the paste offset, an arrow's reach |
| `DrawElement::unit()` (`scene`)    | the element's `sizeScale`, or 1                                   | What the oracle states **about an element**: a label's padding and rounding, the least a font may be, the gap an arrow keeps, a note's floor, a flowchart's gaps, the pads round what an element paints            |
| `grid_decade(scale)` (`camera.rs`) | `depth_unit` as a power of ten                                    | The grid, which must stay one grid: each finer one divides the one before in ten, so what was put on a line stays on a line                                                                                        |

`text::layout::unit_of(element)` is the same number as `DrawElement::unit()`, under the
name the zoom to 10,000% gave it when it landed on `main` first (engine `d82eb70`): the
label, note, binding, text and freehand rules follow the scale through that work, and its
tests are `tests/ci_deep_zoom.rs`. What this page adds to it is the range past 10,000% and
under 1%, the gesture's unit, the setting-off case, the grid, elbow arrows, fits, exports,
the editor, and the clipper under [Where it ends](#where-it-ends).

`tests/ci_depth.rs` is the rule as a test. Each case runs one session twice — the same
presses at the same pixels — at the oracle's limit and ten thousand times past it, both
ways, with Dynamic size on and off, and asks for the second scene to be the first with
every length multiplied by the ratio of the two zooms. Whatever still thinks in fixed
world units fails it. It began with 13 sessions, all red.

## What a new element is

`compute_size_scale` (`engine/mod.rs`):

- **Dynamic size on:** `1 / zoom`, at any zoom. It was clamped to `[0.1, 10]` while the
  contract capped a width at 100 and a font between 1 and 1000. The clamp broke the
  setting's own invariant past 1000% and under 10%; both are gone
  (`docs/reference/dynamic-size.md`).
- **Dynamic size off:** `depth_unit(zoom)`. Nothing anywhere the oracle goes, so an element
  drawn there is still the oracle's, field for field. Past its range, the scale that makes
  the element look as it would at the limit.

Everything an element with a scale needs is then "the element it is at 100%, that many
times over", which is how it was already painted (`render::shape::element_drawable`). What
was missing is listed in the next section.

## What had to learn the scale

Each of these is covered by a session in `ci_depth.rs` unless it says otherwise.

- **Label layout** (`text/layout.rs`): a container with a scale is laid out as the
  container it stands for at 100% and the answer scaled back (`depth`, `to_unit`,
  `from_unit`), so the padding, the oracle's whole-unit rounding, the smallest a container
  may be and the font fit's step and floor need no second copy. `to_unit` snaps what it
  divides to a grid of 2^-30: without it a label that fits its box exactly at 100% wrapped
  a word early at 3000%, on the last bit of a division.
- **Sticky notes**: the same, in `sticky_layout` — its floor of 75, its padding and its
  font limits.
- **Elbow arrows** are routed **in a frame of their own** (`scene/elbow/mod.rs` ›
  `update`): the arrow at the origin, lengths in its own units, the shapes round it copied
  in. The router is 4,000 lines written in world units end to end — it keeps 40 clear of a
  shape, calls two points a unit apart the same, and holds every coordinate within a
  million of the origin. In the frame all of that is right without one constant touched.
  An arrow with no scale is in that frame already and is routed where it stands.
- **Font sizes**: a size picked in the panel is a key in the text's own units
  (`set_font_size`), as a width already was; the step shortcut rounds and clamps in them.
- **Measuring** (`DrawEngine::with_measure`): a font outside 1–1000 px is measured at the
  default size and the answer scaled. No browser measures at two ten-thousandths of a
  pixel. Sizes the oracle can store are measured as they are.
- **Painting text** (`text/font.rs` › `shaped`): the font the text has at 100%, with the
  canvas scaled. A canvas paints nothing at a fifth of a pixel, and refuses two million.
- **Freehand** (`render/path_data.rs` › `freehand_outline`): the outline of the stroke at
  100%, and the canvas scales it. How fast the pen moves, the simplification and the
  precision of the written path are all judged at 100%.
- **Detail** (`render/path_data.rs`): `lod_level` goes above 0 now, and a path built for a
  deeper zoom is written with more decimals (`decimals_for`). It used to stop at "full
  detail", which was a third of a _world_ unit: ten pixels of error at 3000%.
- **The text editor** (`text_edit_layout`): the DOM editor is handed the box and the font
  at a size a browser lays out, with the rest carried by its `zoom`. Chrome draws no text
  at 0.0002px and stops growing a font at 10,000px.
- **Fits** (`zoom_to_fit_bounds_at`, `scene::natural_zoom`): "in, up to 100%" is 100% of
  what is being fitted. A detail drawn at 200,000% is brought to 200,000%, not left a speck
  at the board's 100%. The host's `fitCamera` and `focusCamera` follow
  (`draw-chrome/camera.ts`).
- **Exports** (`export/png.rs` › `at_depth`): past the oracle's range a picture is taken at
  the scale its largest subject was made at. At the board's scale a box drawn at
  30,000,000% has no pixel to be exported into.
- **Rounding** (`normalize_zoom`): six decimal places are six _figures_ at 10%. Under it
  there are eight places down to 1% and one more for each decade after. With six fixed
  places the wheel stopped dead near 0.0005%.

## What the person sees

- **The zoom control** (`zoomReadout`, `draw-chrome/camera.ts`): a percentage from 1% to
  99,999%, as before. Past that it says how many times over, `×2.5M`, or under, `÷2.5M`.
  It used to say `0%`.
- **The grid** goes finer and coarser by tens.
- **A presentation's flight** takes half a second longer for each decade past the old
  range's two and a half, up to six seconds. Held to 1800ms a six-decade zoom was a jump
  cut. A flight the old range could hold takes what it took.
- **Focus mode**'s "2x" is twice the size the shape was made at.

`e2e/depth.spec.ts` draws, labels and strokes at `×100k` and at `÷100k` in a real browser
and checks the readout, the editor's size on screen and that the label and the stroke are
painted. Both were blank before the font and the stroke were drawn at 100% and scaled.
`e2e/deepZoom.spec.ts` reads the same off the canvas at 1% and 10,000%.

## Where it ends

Three limits, each measured or derived, none of them a design choice.

**1. The arithmetic (`f64`).** A position on screen is `world * scale + offset`, which
holds about 15.9 digits. `MIN_ZOOM` and `MAX_ZOOM` are where that stops being exact near
the origin. Away from it there are fewer decades to give, and `precise_zoom` is the same
limit there: a wheel notch never goes deeper than where the point under the cursor can
still be put back to a thousandth of a pixel (`2^43 / distance from the origin`). A
million units out, that is about nine million times.

**2. Zooming into something much larger — solved, and the finding was worse than the
question.** A canvas is handed an outline as curves in the element's own space and a
transform, and rasterises in single precision. Following one edge of a rectangle drawn at
100% down through the zoom, a decade at a time, with a script that pans by a few pixels at
each (Chrome, 2026-12-28):

- at 10,000× the outline was gone;
- at **100×** — forty thousand pixels, just past 2^15 — one of its sketch's two passes
  was missing along a side, for some seeds and not others, with nothing to say so. The ink
  began 28 pixels late (seed 296098727). 3000% takes any shape over 1,100 units past that
  size, so this was inside the oracle's own range.

So an element larger than `DEEP_PX` on the canvas (16,384 px, half of where it was seen
to fail) is not handed over whole. `render/deep.rs` takes its geometry through the
transform **in `f64`** and gives the canvas only what lands on it, in device pixels, as
straight-sided polygons no bigger than the view:

- `flatten` cuts a curve finer only where it passes near the view — a curve a billion
  pixels long is a handful of points — and keeps the path's true length along each chord;
- `stroke_polygons` is the stroke as polygons: a rectangle per segment and a mitred wedge
  per corner, the canvas's default join and cap, each clipped to the view;
- `dashed` walks a dash pattern along the path's own length, so far in that the view is
  inside one dash it is ink, and inside one gap it is not;
- `clip_polygon` is a fill, clipped the same way.

Shapes, lines, arrows, freehand strokes and a sticky note's paper go through it
(`wasm/paint.rs` › `replay_deep`, `Deep`). With it the same script follows the edge to
`1e10`, the end of the range, and the edge pans by exactly the pixels asked at every
decade. `ci_depth.rs` checks the polygons against the sketch's own geometry measured the
slow way, on and beside an outline, at 1,000×, 10,000× and 10,000,000×;
`e2e/depth.spec.ts` checks the seed above in a browser.

**What it costs** (measured natively, release build, 2026-12-28: a 100-unit ellipse with
a stroke of 2, the view on its outline): 0.25 ms at a million times, 1.4 ms at a hundred
million, 14 ms at `1e10`. The cost is the curve followed to a fifth of a pixel through
everything the stroke's width could reach, and it grows with the square root of the zoom.
At the very end of the range, with the view on the edge of a stroke made at 100%, that is
most of a frame for each such shape. Not bounded further: doing it needs the stroke's
envelope, not its centre line, to decide what to follow.

**A length is worked out for a dash pattern only.** A curve that goes nowhere near the view
is taken in one chord, and a dashed line needs to know how long it really was
(`render/deep.rs` › `curve_length`, to a part in ten million: hundreds of halvings). A fill
and a plain line read no length and ask for none (`flatten`; `curves_measured` counts them).
Until 2027-01-01 every curve was measured: on a board of 18,500 elements, six pen strokes
drawn at 3% cost three stalls of 67 ms in a wheel zoom in from 7.4%, and none since.

**Not through it, so still lost when they are themselves far larger than the view:** an
arrow's head, a note's edge shading, a picture — and text, below, which is how a note's
date is drawn. **Nor an element while a scene's playback is tracing it in**
(`replay_traced`, and a stroke's in `paint_freedraw`): for the second or so an entrance
lasts it is drawn through the canvas's own paths, and is whole and exact when it ends.

**3. Text you are deep inside.** A text 10,000× bigger than the view is drawn by the
browser from glyph outlines of the same size. Not measured past 1000×, where it was right.

## Not covered

- **Auto-shape, bucket fill, the laser and the vectoriser** still think in world units
  (`recognize.rs`, `bucket_fill.rs`, `interaction/laser.rs`, `engine/vectorize.rs`). No
  session in `ci_depth.rs` exercises them.
- **Absolute epsilons** in the geometry (`scene/geometry.rs` `PRECISION`, `1e-4`) are
  untouched. They are tests of "the same point", a ten-thousandth of a unit, and are too
  coarse for an element made at 1,000,000%. Nothing has been seen to go wrong; nothing
  proves it cannot.
- **Embeds** are scaled with CSS by the camera's zoom (`embed.ts`). Not looked at.
- **The SVG export** of what is made past 10,000% or under 1%: its declared size is the
  picture's (`scene_to_svg`, `ci_depth.rs` › `an_svg_of_what_was_drawn_at_depth…`), and
  `ci_dynamic_size.rs` holds its content at those two scales. Its content further out is
  not checked by anything.
- **A mixed export**: a picture of a board that holds both ordinary elements and ones made
  far in is taken at the board's scale, and the deep ones are under a pixel in it.
- **`BUNNY.md` law 4** says the oracle is the spec. This page is where the exception is
  recorded; the law itself is the owner's to amend.
