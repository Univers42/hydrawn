# The eraser

The eraser marks what a sweep touches and deletes it on release, as Excalidraw's does
(`packages/excalidraw/eraser/index.ts@1118751f`, `engine/crates/draw-engine/src/engine/eraser.rs`).
**It also goes beyond the oracle, by the owner's decision (2026-12-28):**

- it has a **size**, and a ring on the canvas that shows what that size reaches;
- it has a **mode**: Object, the oracle's and the default, takes every element a sweep
  touches, whole; **Cut** takes only what is under the ring and leaves the rest as pieces.

The oracle's eraser has none of it — its options are hard-coded
(`eraser/index.ts@1118751f:45-66`), its cursor is a picture unrelated to its reach
(`App.tsx.cursor.ts@1118751f:203-238`), and all it ever does to an element is delete it
(`App.tsx@1118751f:12605`).

Out of the box nothing changed: the default size reaches exactly what the eraser reached
before it had one, the default mode is the eraser as it was, and `ci_eraser.rs` and
`e2e/eraser.spec.ts` pass unmodified.

## The size

One number, the engine's: a **diameter in screen pixels**.

- `setEraserSize(px)` clamps to `ERASER_SIZE_MIN`..`ERASER_SIZE_MAX` and **returns what it
  kept**; `eraserSize()` reads it. The web app shows and stores the answer, never the request.
  Anything that is not a number changes nothing.
- The default, `ERASER_SIZE_DEFAULT`, is twice the hit tolerance every tool shares
  (`COLLISION_PX`), so the reach is that tolerance — the number the eraser used before.
- It is a width on the glass: the reach in the drawing is `size / 2 / camera.scale`
  (`eraser_reach`), so the ring covers the same pixels at any zoom. That already satisfies
  the Dynamic-size invariant (`dynamic-size.md`) and does not read its switch.
- Session state, like the tool: in no scene, no history, no save, and not sent to peers.

`mark_along` tests each sweep segment against every element with that reach
(`segment_hits_element`). Nothing else about marking changed: groups, frames and labels go
together, locked and peer-held elements are passed over, Alt un-marks.

## Cut mode

`setEraserMode("cut")`; `eraserMode()` reads it. Session state, like the size. A sweep
finishes in the mode it began in.

**Nothing in the document changes until the release** — the contract marking has. What a
sweep has cut is session state beside the scene (`engine/cut.rs`): for each element
touched, the pieces left of it. The painter is handed those pieces in place of the element
(`paint_view` in `engine/frame.rs`), and the element is in the live set so only it is
redrawn each frame. Releasing writes the pieces as **one** history step. Escape, another
tool, or a peer taking hold of the element lets them go; nothing was written, so there is
nothing to restore, and nothing is sent to anyone mid-sweep. A cut is of the element as it
was when first touched: one a peer has changed since is let go rather than written over.

The geometry has no eraser in it, so the next tools can use it:

- `scene/path_cut.rs` — a `Capsule` (one sweep segment and the reach around it) taken out
  of a `PathPiece`. `kept_ranges` says where the survivors are and `split_ranges` builds
  pieces from ranges; `cut_path` is the two together. A knife or a trim needs only the
  second half.
- `scene/shape_path.rs` — an element as a path (`path_piece_of`) and a piece as an element
  (`piece_element`, `resolve_pieces`).

### What a cut does, by kind

| Element                             | In Cut mode                                                                                                                                        |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| freehand stroke, line, arrow        | the part under the ring goes; each run left is an element of the same kind and look                                                                |
| a curved line or arrow              | as above; pinned at four points a span first, so a piece lies where the line lay                                                                   |
| an elbow arrow                      | its pieces are the route as drawn, round corners included, and are no longer elbows: a piece has an end in mid-air, and routed again it would move |
| a polygon (closed line), not filled | cut once, it is one open line that starts and ends at the cut                                                                                      |
| any of them, wholly under the ring  | deleted, with its label — as Object mode deletes                                                                                                   |
| a filled closed path                | left alone: it is an area, and cutting its edge would drop the fill. Until the eraser can carve one                                                |
| rectangle, ellipse, diamond, figure | left alone, for now                                                                                                                                |
| text, image, frame, embed, sticky   | left alone, always. Not taken whole either: a text erased because a line beside it was being trimmed is the worse surprise                         |
| locked, or held by a peer           | left alone, as in Object mode                                                                                                                      |

### What a piece keeps

A piece is the element it was cut from in every way but its geometry — style, group, frame,
`sizeScale`. Its points are where they are in the world, so it has no rotation of its own.

- **One piece is the element**: it keeps the id. The piece under the label when there is a
  label — the label names its container — and otherwise the longest. The rest are new
  elements, placed directly above it, so the pieces sit where the element sat in the stack.
- **Cut does not spread.** No group, no frame's contents: those go together when an element
  is _taken_, and a cut takes none.
- **A binding stays with the end that has it.** The piece with the arrow's start keeps the
  start's binding, the piece with its end keeps the end's; a cut end holds nothing. The
  pieces are not re-routed (`apply_bindings` is not run): what is left is where the arrow was.
- **A cut end has no head**, and says so: `Arrowhead::None`, because an arrow whose end
  head is unset is drawn with one.
- **A label stays where it was on the board**: `labelPosition` is read again on the piece
  that keeps it, rather than left at the middle of a shorter arrow.
- **Debris is dropped**: a piece shorter than its stroke is wide, or than 3 screen pixels.

The ink is what is cut, not the centre line. A stroke carries half its width either side of
its path, so the path is cut where that ink would still be inside the ring: what is left
stops at the ring's edge.

## The ring

A circle at the pointer, as wide as the size, painted by the engine in the overlay
(`paint_eraser_ring` in `wasm/paint.rs`, from `PaintView::eraser_ring`).

- **The ring is the reach, not a picture of one.** The painter is handed the centre and the
  radius in screen pixels; the radius is the same number `mark_along` tests with.
- The engine remembers where the pointer is on the canvas — a press, a drag or a hover with
  any tool (`track_pointer`), until `endHover` — so the ring is there the moment the eraser
  is picked, without waiting for the pointer to move. It asks for frames only while the
  eraser is the tool.
- It goes when the tool changes or the pointer leaves, and an export never has one
  (`without_editor_chrome`).
- The cursor is still the crosshair. The ring is two strokes, light under dark, because it
  crosses whatever is on the board.

The debug snapshot carries `eraserSize` and `eraserRing` (`[x, y, radius]` or `null`).

## The options on screen

`apps/web/src/lib/draw-chrome/DrawEraserOptions.svelte`, there while the eraser is the tool:

| Form factor     | Where                                                       |
| --------------- | ----------------------------------------------------------- |
| desktop, tablet | a small panel, "Eraser options", in the style panel's place |
| phone           | a row in the dock, above the tool bar                       |

The style panel is the selection's, and the eraser clears the selection, so the two are
never on screen together; `ShapeActions` and the style panel are not involved. The rows are
their own component (`EraserOptionRows.svelte`) so a panel with a frame of its own can take
them as a section. Hidden in zen mode with the style panel, and while presenting. Held still
during a gesture (`eraserPanelVisible`): the pen's eraser end makes the eraser the tool for
one stroke, and the panel does not flash in for it.

Two rows. **Mode** — Object, Cut — is `ERASER_MODE_OPTIONS` in `inspector.ts`, which a unit
test holds to the engine's own list. **Size** — S, M, L, XL — is `ERASER_SIZES`, where M is
the default. They are only the choices; a stored size that is none of them shows no button
pressed.

There are **no keyboard chords** for the size. The bracket keys need AltGr on several
layouts, which arrives as Ctrl+Alt and lands on the z-order chords; and the oracle has none.

## The setting

Per browser, in `localStorage` under `drawnosaurus:eraser` as `{ "size": n, "mode": m }`
(`apps/web/src/lib/eraser/eraserOptions.ts`), the mechanism the grid and Dynamic size use.
Each half stands on its own.

- With nothing stored the engine is told nothing: its defaults are the defaults, and the
  web app holds no copy of them.
- A stored size that is not a positive number, or a mode the engine does not list, is
  ignored. Whether a size is in range is the engine's to say — what is stored back is the
  engine's answer.
- `bootEraser` runs where `setDynamicSize` does: on mount, and when an engine is ready.

Every build has it — `server`, `browser`, `osionos`, and the board library — through the
shared `DrawSurface.svelte`. Where storage is blocked, the read falls back to the engine's
default.

## Known approximations and violations

- **The trail behind a sweep is still computed and painted by the web app**
  (`apps/web/src/lib/eraser/eraserTrail.ts`), which the engine-owns-the-render-data law
  does not allow. Its width is now the engine's size, handed over as it is; its shape and
  fade are not the engine's. Moving it into the engine is a separate change, because the
  existing trail specs read the web's SVG.
- The ring's light stroke is 3px wide and so reaches 1px beyond the reach; the dark line's
  outer edge is the reach.
- **A cut redraws what is left.** A sketchy stroke's wobble and a dashed line's dashes are
  worked out along each element, so on the pieces they start again; and a freehand
  stroke's taper starts again at a cut end, its width coming from the spacing of its points.
- **A cut curve is a nearby curve.** A curve is located on sixteen chords a span, and a
  piece is drawn through four points a span rather than the original's one; a piece lies
  within one unit of the line it was cut from (`ci_eraser_cut.rs`), and has four times the
  points to edit.
- **A curve is found by the box of its points**, as the hit test finds it. A sweep that
  only grazes the outside of a bow, beyond that box, passes without cutting it.
- The debug snapshot's `cutPreview` lists what the cut in progress has left of each element.

## Tests

- `engine/crates/draw-engine/tests/ci_eraser_size.rs` — the default is the old reach, larger
  and smaller sizes, the clamp, the reach at other zooms, the ring's place and width, no
  ring for other tools or in an export.
- `engine/crates/draw-engine/tests/ci_eraser_cut.rs` — every rule under "Cut mode" above,
  one test each, and Object mode unchanged. Unit tests for the geometry are in
  `scene/path_cut.rs`.
- `e2e/eraserCut.spec.ts` — the mode in the panel, a stroke cut in two and undone, the
  pieces on the glass while the button is down with the document untouched, Escape, an
  arrow's hold on a shape, the mode across a reload.
- `apps/web/src/lib/eraser/eraserOptions.test.ts` — reading and storing, booting with and
  without a stored size, a pick, the panel's visibility.
- `apps/web/src/lib/eraser/eraserTrail.test.ts` — the trail is as wide as the size given.
- `e2e/eraserOptions.spec.ts`, `e2e/public/eraserOptions.spec.ts` — the panel, a pick
  reaching the engine, the ring on the glass, what the ring covers is what goes, the size
  across a reload, the phone's row.
