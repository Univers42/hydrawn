# The eraser

The eraser marks what a sweep touches and deletes it on release, as Excalidraw's does
(`packages/excalidraw/eraser/index.ts@1118751f`, `engine/crates/draw-engine/src/engine/eraser.rs`).
**It also goes beyond the oracle, by the owner's decision (2026-12-28):** it has a **size**,
and a ring on the canvas that shows what that size reaches. The oracle's eraser has neither —
its options are hard-coded (`eraser/index.ts@1118751f:45-66`) and its cursor is a picture
unrelated to its reach (`App.tsx.cursor.ts@1118751f:203-238`).

Out of the box nothing changed: the default size reaches exactly what the eraser reached
before it had one, and `ci_eraser.rs` and `e2e/eraser.spec.ts` pass unmodified.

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

The sizes on offer are `ERASER_SIZES` in `inspector.ts` — S, M, L, XL — where M is the
default. They are only the choices; a stored size that is none of them shows no button
pressed.

There are **no keyboard chords** for the size. The bracket keys need AltGr on several
layouts, which arrives as Ctrl+Alt and lands on the z-order chords; and the oracle has none.

## The setting

Per browser, in `localStorage` under `drawnosaurus:eraser` as `{ "size": n }`
(`apps/web/src/lib/eraser/eraserOptions.ts`), the mechanism the grid and Dynamic size use.

- With nothing stored the engine is told nothing: its default is the default, and the web
  app holds no copy of it.
- A stored value that is not a positive number is ignored. Whether it is in range is the
  engine's to say — what is stored back is the engine's answer.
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

## Tests

- `engine/crates/draw-engine/tests/ci_eraser_size.rs` — the default is the old reach, larger
  and smaller sizes, the clamp, the reach at other zooms, the ring's place and width, no
  ring for other tools or in an export.
- `apps/web/src/lib/eraser/eraserOptions.test.ts` — reading and storing, booting with and
  without a stored size, a pick, the panel's visibility.
- `apps/web/src/lib/eraser/eraserTrail.test.ts` — the trail is as wide as the size given.
- `e2e/eraserOptions.spec.ts`, `e2e/public/eraserOptions.spec.ts` — the panel, a pick
  reaching the engine, the ring on the glass, what the ring covers is what goes, the size
  across a reload, the phone's row.
