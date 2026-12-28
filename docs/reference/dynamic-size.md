# Dynamic size

What is drawn zoomed out looks, on screen, as it would at 100%. A user found drawing at 10%
unusable: a stroke's width is in drawing units, so a freehand line there was 0.2 px wide.
Excalidraw behaves the same way (`getCurrentItemStrokeWidth` ignores the zoom,
`packages/excalidraw/components/App.tsx@1118751f:10432-10437`). **This goes beyond the
oracle, by the owner's decision (2026-10-21):**

- **A "Dynamic size" switch in the main menu, on by default.** Turning it off gives
  Excalidraw's behaviour exactly.
- **Thickness and text scale.** Freehand, lines, arrows, shape outlines and new text.

## The invariant

With the setting on, an element made at zoom `z` is, on screen, the element the same gesture
makes at 100% with the setting off: the same thickness, arrowheads, sloppiness, corners,
dashes and text size. In drawing units it is that element `1/z` times over.
`engine/crates/draw-engine/tests/ci_dynamic_size.rs` checks exactly that, kind by kind: the
canvas's rough sketch and the SVG export of the 10% element must be the 100% one's with every
length multiplied by ten.

## `sizeScale`

One optional element field, `sizeScale` (`size_scale` in Rust).

- It is `1/zoom` at creation, and absent at 100% or with the setting off. It stops where
  the zoom does — `[0.01, 100]`, for 10,000% and 1% (`camera.rs` › `SIZE_SCALE_MIN`,
  `SIZE_SCALE_MAX`) — so what is drawn at either end is still the 100% drawing on screen.
- The contract's limits on a width and a font size are the limits an element has at 100%,
  at either end of that scale: `strokeWidth ≤ 10 000`, `0.01 ≤ fontSize ≤ 100 000`
  (`packages/contract/src/element.ts`), which declares the field so the schema does not
  strip it.
- `strokeWidth` and `fontSize` are stored **already multiplied**. A reader that ignores
  `sizeScale`, Excalidraw included, still draws the right thickness and text size.
- **An element with no `sizeScale` draws exactly as before.** Every existing drawing keeps
  parity.

## How the look follows it

Not one constant at a time: **the element is drawn as the element it stands for at 100%, and
the result scaled.**

- `render::shape::element_drawable` sketches the unit element (every length divided by the
  scale), then multiplies the ops. rough's jitter, bowing, length gain and hachure, and the
  adaptive corners, follow by construction, and the seed is the element's own.
- A note's outline, shadow and lifted corner (`sticky_path_commands`), its edge shading and
  date footer, and its corner cap do the same.
- The arrowheads' size, both dash patterns (canvas and SVG export) and the adaptive corner
  rule used for hit testing are multiplied by the scale.
- Both shape caches key on the scale.

## Who gets one

- An element a person makes with a tool while the setting is on: freehand, line, arrow,
  rectangle, diamond, ellipse, figure, text, sticky note, frame, and a palette insert.
- **Not pictures or embeds.** Both are already fitted to the view they are placed in
  (`fit_image`), so they look the same on screen at any zoom, and neither has an outline.
  A scale on top made them `1/z` times too big, off the point they were placed at.
- **A label** typed into a shape takes its shape's scale, not the camera's.
- **Flowchart** nodes and their arrows take their source node's.
- **Pasted, duplicated, imported, template and Mermaid** elements keep the scale they came
  with (absent means 1).

## The style panel speaks in keys

The width buttons (thin, bold, extra bold) and the font sizes (S, M, L, XL) show and set the
key relative to each element's scale: a selected element with `sizeScale` 10 and
`strokeWidth` 20 shows **bold** (20 / 10), and picking extra bold sets 40. Copy-styles carries
keys between scales. This is the engine's work (`selection_style.rs`); the panels need none.

## The setting

- **The engine** (`setDynamicSize`, `dynamicSize`) is **off** until its host turns it on, so
  an engine nobody configures makes Excalidraw's elements.
- **The app** keeps the preference per browser in `localStorage`
  (`drawnosaurus:dynamic-size`, `readDynamicSizePreference` in `draw-chrome/theme.ts`),
  **on** unless the word `"false"` is stored, and hands it to the engine when it is ready and
  whenever the switch changes.

## Depth: every rule in drawing units follows the scale

Excalidraw's rules of thumb are in drawing units — the least a drag must be to keep a
shape, the air round a label, the smallest a text may be made. Over its zoom range, 10% to
3,000%, that is harmless. Over this one it is not: at 10,000% two drawing units are two
hundred pixels of drag. So each of them is the 100% element's, at the element's scale, and
`engine/crates/draw-engine/tests/ci_deep_zoom.rs` asks the invariant of whole gestures:
the scene a run of gestures makes at zoom `z` is the scene they make at 100%, `1/z` times
over — the same elements, kept or thrown away alike.

| Rule                                                                                                                                                   | Where it follows the scale                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A drag too small to be a shape (2 units), a frame (16) or a text column (12)                                                                           | `engine/pointer_end.rs` › `end_draft`, `end_text`                                                                                                                                                 |
| A label in a shape: its padding, the whole unit its box is rounded to, how far the shape grows for it                                                  | `text/layout.rs`: a container with a scale is laid out **as the container it stands for at 100%**, and the answer scaled back (`depth`, `to_unit`, `from_unit`)                                   |
| A note: its floor (75), its font grid (16 to 512, in steps of 2), its paddings                                                                         | the same, in `sticky_layout`; and `normalize_sticky_font_size_at`                                                                                                                                 |
| The smallest a resize may make a text (1)                                                                                                              | `selection/group_transform.rs`, `engine/pointer_move.rs`                                                                                                                                          |
| The gap an arrow keeps from a shape (5 + half its stroke), and the diagonal inset                                                                      | `scene/binding.rs` › `binding_gap`, `projection_lines`                                                                                                                                            |
| How near a shape an arrow's end attaches (15)                                                                                                          | `engine/pointer_move.rs` › `binding_tolerance`: with the setting on, fifteen pixels of screen at any zoom                                                                                         |
| A freehand stroke: the nib's taper (a speed in units a sample), its simplification (a third of a pixel at 100%), the hundredths its path is written in | `render/path_data.rs` › `freehand_outline`: the outline of the 100% stroke, and the canvas scales it                                                                                              |
| A text's font, measured and painted                                                                                                                    | `text/font.rs` › `shaped`: the font the text has at 100%, scaled. A canvas asked for a font of a fifth of a pixel — a text typed at 10,000% — measures nothing and paints every glyph on one spot |

Two of those were wrong before the zoom was widened, at the old ends: a freehand stroke
drawn at 10% was the thin end of the nib at any pace over a pixel and a half a sample, and
a shape under 60 pixels drawn at 3,000% was thrown away.

## Not covered

- **An elbow arrow's route** is in drawing units: its detours round a shape, and how near
  one its ends attach (`scene/elbow/`). At depth it routes as wide as it would at 100%.
- **Grid snap** is the grid's own size, 20 units. With it on, nothing drawn at 10,000% can
  be smaller than two thousand pixels; turn it off to draw at depth.
- **Editing a text made at 100% from very far in.** The editor is a DOM box at the text's
  size times the zoom: a 20-unit text at 10,000% asks the browser for a 2,000-pixel font.
  Not measured; a text made at depth asks for 20.
- The canvas sketches an arrow's head (`paint_arrowhead_primitive`) with rough options
  that are not scaled. Its size and place follow the scale; its wobble does not, so a head
  drawn at 10% is a little cleaner than at 100%. The SVG export draws heads without rough,
  and matches.

## Tests

- **Engine:** `tests/ci_dynamic_size.rs`, red first (`4c8f282`), then green (`325651b`);
  pictures and embeds red (`e1e30b8`), then green (`812a03c`). Both ends of the zoom:
  `every_kind_keeps_the_invariant_at_both_ends_of_the_zoom` there, and
  `tests/ci_deep_zoom.rs` for whole gestures, text a browser cannot shape and the
  freehand outline.
- **Unit:** `theme.test.ts` (the preference), `packages/contract/tests/element.test.ts` (the
  field's range).
- **Browser:** `e2e/dynamicSize.spec.ts` — a stroke at 10% is ten times its key, the switch
  turns it off at once, and a reload keeps the choice. `e2e/deepZoom.spec.ts` — a box is
  as big and as thick on screen at 1% and at 10,000%, a small box drawn deep is kept, a
  label leaves its box its size, and a text and a freehand wave are **painted** the same
  (read off the canvas: the engine's tests measure text with a stand-in).
