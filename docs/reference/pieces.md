# The pieces of a scene

A scene that comes in the order she draws it. She draws a piece, presses **Enter**, draws the
next. Where the film should pause, **Shift+Enter**. Nothing is grouped, no time is worked out,
and colour can wait until the lines are done.

**No oracle.** Excalidraw animates nothing. A fresh design, 2026-12-29
(`engine/crates/draw-engine/src/engine/pieces.rs`).

## What it is

Two numbers of an element's entrance (`packages/contract/src/element.ts` ›
`entranceSchema`, `scene/playback.rs` › `Entrance`):

| field  | what it says                                                                                                         |
| ------ | -------------------------------------------------------------------------------------------------------------------- |
| `at`   | the key of its piece. What shares a key arrives together, and pieces come lowest key first                           |
| `wait` | how long after the entrance before it **has arrived** it begins, in milliseconds, in place of the gap. Up to 600,000 |

- **The keys are an order of their own.** Front to back is not touched by them, nor they by
  it: a piece need not be one run of the stack, and sending a line to the back does not make
  it come first.
- **What has no key is the first piece**, in a scene where anything has one. So what she drew
  before her first Enter is piece 1 with nothing written on it.
- **A scene none of whose things has a key plays as it always did**, byte for byte the same
  timeline. A `wait` is honoured there too.
- **A piece is one entrance, as a group is.** Its first thing in the stack says how it
  enters, and a group is of the piece its first member says. It is **not one body**: two
  groups in one piece keep each its own motion (`scene/motion.rs` still cuts by
  `unit_end`).
- **What is there from the start** (Enter: None) is there from the start whatever its piece,
  and never speaks for the piece: a backdrop does not make what is drawn on it a backdrop,
  nor what is drawn after it when it is all there is of its piece.

`scene/playback.rs` › `in_turn` is the one place that order is worked out. The timeline
(`scene_cues_at`) and the box a scratch crosses (`render/reveal.rs` › `scratch_boxes`) both
ask it.

## Asking for one

`DrawEngine::next_piece` **writes nothing, ever**: no element, no step of undo. It notes that
the next thing made in the scene begins a piece, and whether it waits. Asked for twice before
anything is made it is one new piece, the last asking's; asked for and forgotten it is none.

**What the scene held before the first press** is piece 1, together, with nothing written on it,
when it is only drawn and all of it was drawn since the board was opened. What was there when it
was opened (`opened_with`) is a film she has seen, and what says how it comes in, when it goes or
what it does was arranged: either would lose its order. Then each of those entrances becomes a
piece of its own, 1, 2, 3 …, in the order they come, and it plays as it did; what she has only
drawn since is one piece after them, and what she draws next the piece after that. Those keys are
written with her first stroke, in its step of undo (`Pieces::kept`). What somebody else holds is
not written on, and is of the first piece.

The scene is the one she draws in (`drawing_scene`, as the tracing picture's is). With none
it answers `no-scene`; in a scene whose things are all there at once, a flipbook's cel,
`at-once`; while the board plays, `no-scene`.

**Undo goes back over a press as over a stroke.** With the only stroke of a piece undone or
rubbed out, the next stroke begins that piece again, pause and all. **The undo after that takes
back the press alone** (`take_back_press`), and says so, since nothing on the board shows it;
the next stroke then joins the piece before. Redo presses it again, then brings back the
stroke.

## Which piece a new thing is in

One hook, at the commit, after the frame of what was made is settled
(`engine/clipboard.rs` › `settle_pieces`), so whatever makes a thing is covered. In a scene
that has pieces, or is about to:

1. **It was made from something**: that thing's piece. A colour with its line; a trace with
   the picture it was traced from; both sides of a line cut by the eraser or at a joint; the
   shape put round a text, and the text taken out of a shape.
2. **It was dragged out of this scene** earlier in the session, and back: the piece it was in,
   the first one too, and never one just asked for (`left_piece`).
3. **A piece was asked for**: a new key, the whole part of the highest plus one, and a bit
   under a half taken from the element's id — two people who begin a piece at the same moment
   begin two, and never one. Six decimals and no more: `serde_json` as it is shipped reads
   some longer numbers back a hair off, which is another piece.
4. **Otherwise** the last piece. After a reload that is still the last.

It takes the piece's entrance with its key: what is drawn into a piece that pops, pops.

- A thing brought in **alone** from another scene, dragged or pasted, leaves its key behind.
  A frame copied or pasted with what it holds, and one drawn round things, keep theirs.
- **Colour comes with the last of the lines round it**: until that one is there the region is
  not. The last as they are played (`last_to_appear`): a line in a group goes by its group's
  key, and one there from the start is before the rest. What stands inside it does not count,
  so a face coloured after its eyes comes with the face. `ponytail:` what stands inside is
  told by its box (`engine/bucket.rs` › `arrives_with_its_lines`): a line across a corner of
  a large region counts as inside, and the colour then comes before that line.

How one thing of a piece enters is how all of it does: the Enter, Start and Speed rows write
on the whole piece, and show what its first says. The order a picture is drawn in along its
lines is its own, and is written on what is selected alone.

## What she sees

| where                                                   | what                                                                                                                                      |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| the pen's rows, a drawing tool held, a scene to draw in | **Next piece**, **Next, after a pause**, which piece she is on, its pause when it has one, and **Play this scene in steps** until it does |
| a tablet's column, a phone's strip                      | the first two as buttons, one tap each, and a third for the rest, disabled until there are two pieces                                     |
| the Animate rows of a selection in a scene with pieces  | which piece it is in, and the pause before it                                                                                             |
| the Scene rows                                          | **Forget the pieces of this scene**, one step                                                                                             |
| a notice, on every press                                | the piece's number; the first time, what it has made of the scene, and **Play this scene in steps**                                       |

A press draws nothing on the board and the panel may be shut, so every press says something.
A show clears it: a presentation does not begin with a word about drawing on it.

**A line that misses the scene she is cutting** is in no piece and no video, and looks like any
other. It is said, once, and the hint in the panel says it for as long as it is the last thing
she made (`PieceFacts` › `outside`).

"Play this scene in steps" sets Rhythm: In steps and Everything here appears: At once, one
step; a rhythm the scene has is kept. One it has not is about a quarter of a second, in whole
pictures of the video (`PIECES_STEP_MS`): on twos, as the Rhythm row begins, four pieces are
all there in a fifth of a second. In a smooth scene pieces follow one another by the
scene's gap, each entering as it would.

A pause is one second until she types another or drags its slider. The slider goes to five
seconds and the field to ten minutes, and `2,5` is two and a half. Dragging writes nothing until it is let go of; Enter in
the field gives the keys back to the board, and Escape puts back what was there and does too.

**Enter is "Edit text / add label" too.** With something selected it is that, as in the
oracle, and a shape is left selected when it is drawn — so after a rectangle Enter opens its
label and begins no piece. It is the next piece's only with nothing selected, a drawing tool
held, and no press under way; the Line tool's Enter still ends its line
(`engine/src/host/keys.ts`). The buttons do not depend on any of it.

Every word is in `apps/web/src/lib/draw-chrome/pieces.ts`, English and French side by side.

## Known limits

- There is no list of pieces. Two cannot be merged, one cannot be split, and a line cannot be
  moved to an earlier piece. What there is: undo, colour that finds its own piece, a pause on
  any piece by selecting one of its lines, and forgetting them all.
- A page from before the field that edits an element loses its key, and the thing is then of
  the first piece.
- A step lasts whole pictures of the video: 80 ms is two at `scene.rate` 25, and at 30 a step
  of two is 66.7 ms.
- A thing dragged out of its scene, and back on another day, goes to its piece only if
  something of that piece is still there.

## Tests

- `engine/crates/draw-engine/tests/ci_pieces.rs` — the timeline, the notes, undo, every way of
  making a thing, two people at once, and that a press writes nothing.
- `engine/src/host/keys.test.ts`, `shortcutRegistry.test.ts` — when Enter is the next piece's.
- `pieces.test.ts`, `shapeActions.test.ts`, `tabletActions.test.ts`, `mobileActions.test.ts` —
  the words, what a pause reads as, and where the rows are.
- `packages/contract/tests/element.test.ts` — both numbers survive a save.
- `e2e/piecesAsDrawn.spec.ts` — by hand, on a laptop, a tablet and a phone.
