# The bucket

A click with the bucket fills the region under the pointer. There are no pixels to flood:
the region is worked out from the lines round the click and becomes a polygon, or, when it
is exactly one shape's inside, that shape's own Background
(`engine/crates/draw-engine/src/engine/bucket.rs` › `colour_the_shape_itself`).

The geometry is `engine/crates/draw-engine/src/scene/bucket_fill.rs`, transcribed from
Excalidraw's `packages/element/src/bucketFill.ts@1118751f`. Its header lists the steps.

## What is counted

**VERIFIED** (the oracle's rule, ported):

- **A closed shape under the click** owns it, and every line in that shape's box is counted
  (`bucketFill.ts@1118751f:1607-1624`). A frame is a closed shape
  (`FILL_BOUNDARY_TYPES`, `:576-584`), so inside a scene the scene is the owner.
- **No shape under the click**: a box round the click, 512 units each way, doubled up to
  three times, every element that meets it counted whole (`:1625-1697`).
- **An element's box is the box of it as it stands, turned** (`element_outline_bounds`; the
  oracle's `getElementBounds`). Until 2026-12-30 it was the box before the turn, so a line
  turned across a shape was left out and the paint ran through it.
- **The cap** is 2,560 segments (`:166-173`). A pen stroke here is one segment a sample, so
  a few hundred strokes reach it.

This runs first, always, and while it has an answer the answer is the oracle's.

**Fresh design, 2026-12-29, beyond Excalidraw** (the owner's decision of that day). Past the
cap the oracle gives up. Here `search_near` runs instead: a box round the click starting at
64 units and doubled up to six times, counting **only the segments that meet the box**, with
the owner's outline as a wall. When a box is over the cap, three more are tried between it
and the last that fitted: in a dense drawing doubling steps over the box that would have held
the region. A region is final by the oracle's own rule, when its ring
stays clear of the box's edge. So what a click costs follows what is round the click, and
not how much is in the scene.

**What stays.** The bare paper of a full scene is a region bounded by everything in it. That
is still counted whole and still stops at the cap, with "This region is too complex to
fill." A scene's ground is better made with a rectangle.

In a scene that comes in pieces the colour is of the piece of the lines round it, whenever it
is laid ([`pieces.md`](pieces.md)).

## Gaps

Up to **6 units** a gap between two strokes is bridged without a word, as in the oracle
(`:92-99`).

**Fresh design, 2026-12-29, beyond Excalidraw.** When lines alone do not close the region
(none is found, or it runs along the scene's own outline, which is where every leak inside a
scene ends) `find_pocket` asks whether a few short joins would close it:

- A join runs from a loose stroke end to another, or to the nearest point of a stroke, and
  never through a line. The widest one closed is **24 units**, or 8 screen pixels when that
  is more, and never over 64: zoomed out, a gap she cannot see is not one she left.
- The **cheapest** set of joins, by length, that parts the click from the outside is kept
  and every other is dropped. One gap is closed by one join, and a hatch line that stops
  short of a wall inside the shape does not become a wall.
- At most four joins, and at most a fifth of the outline may be joins. Two short marks side
  by side are not a shape.

She is told each time, because the bucket guessed:

| what happened                                      | notice                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------- |
| a gap over 6 units was closed                      | "Closed a gap to fill here. Undo if that is not what you meant." |
| a gap up to twice as wide is there; nothing paints | "This area is open. Close the gap."                              |

It says one more thing, where people draw together: a shape's background, or paint already
laid, that **somebody else has selected** is not recoloured, and nothing is laid over it
either ("Someone else is working on this. Fill it once they let go.").

Paint that was laid zoomed out, where wider gaps are closed, is still that paint at 100 %:
when lines do not close the region under the click, the paint under it is recoloured if
nothing has parted it since (`engine/bucket.rs` › `paint_still_whole`, 2026-12-30). While
lines do close the region, they decide, and the paint counts for nothing.

The words, English and French, are in `apps/web/src/lib/draw-chrome/notices.ts`. Until there
is a language switch the English is shown.

### What it gets wrong

- **A gap more than twice the widest one closed is not noticed** (over 48 units at 100 %, over
  128 zoomed far out). The click then reads as one on the paper round the shape: on the board
  nothing is painted and nothing said; inside a scene that is not full **the whole scene is
  filled**, without a word. Undo takes it back.
- Among many loose marks close together (dense grass, hatching), a click on the paper
  between them can close a small pocket nobody meant. The notice says to undo.
- Where a short mark stands in the gap, the outline may go round by the mark.
- A shape with a gap **inside another closed shape** is not noticed: the click fills the
  outer shape, as it always did.
- A shape too big for the largest box under the cap is not filled in a very full scene. It
  says "too complex", as before.

## Tests

`ci_bucket_fill.rs` (each step, and each rule above on small boards), `ci_bucket_scene.rs`
(a scene of 3,300 strokes), `e2e/bucket.spec.ts` and `e2e/bucketScene.spec.ts` (by hand, in
the browser), `cargo bench -p draw-engine --bench bucket` (what a click costs).
