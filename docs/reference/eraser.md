# The eraser

The eraser marks what a sweep touches and deletes it on release, as Excalidraw's does
(`packages/excalidraw/eraser/index.ts@1118751f`, `engine/crates/draw-engine/src/engine/eraser.rs`).
**It also goes beyond the oracle, by the owner's decision (2026-12-28):**

- it has a **size**, and a ring on the canvas that shows what that size reaches;
- it has a **mode**: Object, the oracle's and the default, takes every element a sweep
  touches, whole; **Cut** takes only what is under the ring and leaves the rest as pieces;
  **Trim** takes the stretch of a stroke between the crossings either side of where it was
  touched.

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

**What a frame hides is out of reach**, in every mode (`hits_in_sight`, `sweep_in_sight`): past
the edge of a frame the board is bare paper to whoever sweeps it, though a shape of the
frame's runs on under it. Ours: the oracle's eraser takes it (`eraser/index.ts@1118751f:101-103`),
where its click does not. The ring counts as anywhere else, so just outside the edge it
still reaches what is seen just inside. What is seen is the ink, along the path as it is
painted: a curve where it bows and not the straight run between its points, and a wide stroke
whose middle runs just outside the edge by the half of its width that is in
(`segment_hits_clipped`). An embed is taken wherever its page is seen, which no frame cuts off.
And a trim does not stop at a crossing the frame hides: it runs on to the next one in sight,
where a stroke cut off by the edge is seen to end there (`Boundary::seen_through`).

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
- `scene/shape_path.rs` — an element as a path (`path_piece_of`, `outline_pieces`) or as an
  area (`regions_of`), and what is left as elements (`piece_element`, `resolve_pieces`,
  `area_elements`).
- `scene/clip.rs` — a `Capsule` taken out of a `Region`. One polygon convex; a boolean
  operation between two arbitrary shapes needs a general difference, and this is where it
  would go.

### What a cut does, by kind

| Element                                                                                     | In Cut mode                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| freehand stroke, line, arrow                                                                | the part under the ring goes; each run left is an element of the same kind and look                                                                                                                     |
| a curved line or arrow                                                                      | as above; pinned at four points a span first, so a piece lies where the line lay                                                                                                                        |
| an elbow arrow                                                                              | its pieces are the route as drawn, round corners included, and are no longer elbows: a piece has an end in mid-air, and routed again it would move                                                      |
| a polygon (closed line), not filled                                                         | cut once, it is one open line that starts and ends at the cut                                                                                                                                           |
| any of them, wholly under the ring                                                          | deleted, with its label — as Object mode deletes                                                                                                                                                        |
| anything that paints its inside — a filled shape, a closed line or stroke with a background | **carved**: what is under the ring is taken out of the area — a notch, a hole, or a cut in two — and what is left is filled as it was. What is left is closed paths: a filled shape stops being a shape |
| rectangle, ellipse, diamond, figure, **not filled**                                         | its outline is cut as strokes are, and what is left is **lines** — the element stops being a shape. Only once a cut lands on it: a sweep through the empty middle touches nothing                       |
| text, image, frame, embed, sticky                                                           | left alone, always. Not taken whole either: a text erased because a line beside it was being trimmed is the worse surprise                                                                              |
| locked, or held by a peer                                                                   | left alone, as in Object mode                                                                                                                                                                           |

### What a piece keeps

A piece is the element it was cut from in every way but its geometry — style, group, frame,
`sizeScale`. Its points are where they are in the world, so it has no rotation of its own.

- **One piece is the element**: it keeps the id. The piece under the label when there is a
  label — the label names its container — and otherwise the longest. The rest are new
  elements, placed directly above it, so the pieces sit where the element sat in the stack.
- **Cut does not spread.** No group, no frame's contents: those go together when an element
  is _taken_, and a cut takes none.
- **Nothing hidden comes into sight** (`entry_of` in `engine/cut.rs`). A child wholly outside its
  frame is painted whole (`rendering.md`), so a stroke that runs off a scene, cut at the edge,
  left its hidden end as a piece in full view, from the first moment of the sweep. That piece
  goes with the cut, and so does a label none of which was in sight. One undo brings the
  whole stroke back. A stroke already painted whole out there keeps every piece. A piece is
  outside by its path, as the clip is judged: a band seen along the edge by its width alone
  goes with it, further than the ring went.
- **A binding stays with the end that has it.** The piece with the arrow's start keeps the
  start's binding, the piece with its end keeps the end's; a cut end holds nothing. The
  pieces are not re-routed (`apply_bindings` is not run): what is left is where the arrow was.
- **A cut end has no head**, and says so: `Arrowhead::None`, because an arrow whose end
  head is unset is drawn with one.
- **A label stays where it was on the board**: `labelPosition` is read again on the piece
  that keeps it, rather than left at the middle of a shorter arrow.
- **A pen's stroke keeps how hard it was pressed**, point for point
  (`docs/reference/drawing.md` › "A stroke carries its own width"): each piece has the
  pressures of the samples it kept, and an end the eraser made is pressed as far between
  the two samples it fell between as it lies. What is left of a carved loop is a new run
  of points, each pressed as the stroke was nearest to it.
- **Debris is dropped**: a piece shorter than its stroke is wide, or than 3 screen pixels.

### A shape that is cut

A rectangle cannot have a gap in it, so what is left of a hollow shape is lines
(`outline_pieces` in `scene/shape_path.rs`). The outline is the one the painter traces
(`render/outline.rs`), so a rounded rectangle keeps its round corners and a figure's inner
strokes — a cylinder's rim — come through as lines of their own. An ellipse is a curved
line. Mirror and turn are in the points.

What only a shape can have goes when it stops being one, in the same history step:

- **Its label becomes free text**, where it stood — exactly what "Unbind text" leaves
  (`freed_label` in `engine/bound_text.rs`). A line cannot hold a label.
- **An arrow bound to it lets go**, and stays where it was: a line is not something an
  arrow can hold. This one _is_ a release, through `release_bindings_to_removed`.

One undo gives back the shape, its label and the arrow's hold.

### An area that is carved

`scene/clip.rs` takes one capsule out of a `Region` — an outline and the holes in it. A
capsule is convex, so each edge of an outline is inside it for one stretch at most, which
`kept_ranges` already finds exactly; that leaves each ring as chains from where it leaves
the capsule to where it enters, and the chains are joined round the capsule's own edge.
Weiler–Atherton with one polygon convex. A property test holds it to its meaning over
seeded sweeps of many segments: a place is in what is left exactly when it was in the area
and not under the sweep.

- **It changes nothing when it cannot tell.** Walks that do not close, or a result with more
  points than an element may have (`CARVE_MAX_POINTS`, set under the contract's
  `MAX_POINTS_PER_ELEMENT`), are refused, and the area is left as it was for that segment
  of the sweep. The debug snapshot counts them in `carvesRefused`.
- **What is left is closed paths** (`area_elements` in `scene/shape_path.rs`). A region with
  no hole is one element with the source's fill and stroke: the edge the eraser made is
  stroked like the rest. The pieces of an area cut apart are separate elements; the largest
  keeps the id.
- **A hole is stored the way fills with holes already are**: one ring, the hole joined to
  the outline by a bridge walked out and back (`keyholed`, as `bucket_fill.rs` and
  `vectorize.rs` store theirs). Stored fills come **off** their bridges before they are
  carved (`unkeyholed`): carved as stored, a cut that opened a hole to the outside left the
  bridge as a seam and one shape came out as two elements.
- **A hole in a stroked shape is three elements in one group.** The bridge would be stroked
  — a line from the outline to the hole that nobody drew — so the fill is written with no
  stroke, and each ring is stroked by a closed line of its own. The group is innermost, so
  the lot still moves as the shape it was.
- **A stroked edge is cut half its stroke wider**, so the ink of what is left stops at the
  ring, as a stroke's does.
- A label and a bound arrow go the way they do for a hollow shape, above. A figure's inner
  strokes come through as lines with no fill.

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
  (`frame.rs` › `empty_view`, which an export starts from).
- The cursor is still the crosshair. The ring is two strokes, light under dark, because it
  crosses whatever is on the board.

The debug snapshot carries `eraserSize` and `eraserRing` (`[x, y, radius]` or `null`).

## Trim mode

`setEraserMode("trim")`. Cut is for rubbing something out; Trim is for tidying: the bit of a
line that overshoots the line it was meant to stop at goes with one click, and stops at the
crossing by itself. Written the way a cut is — the same session beside the scene
(`trim_along` in `engine/cut.rs`), the same pieces handed to the painter, one history step
at the release, nothing in the document until then.

- **What goes** is the stretch that was touched, from the nearest crossing on one side of
  the touch to the nearest on the other (`trimmed_ranges` in `scene/path_cut.rs`). With
  nothing met on a side it runs to that end; a stroke nothing crosses goes whole — the menu
  says so: "Up to the line it crosses, or all of it". A loop
  has no ends: it is trimmed between two crossings, and with fewer than two it goes whole.
- **What a stroke meets** is another stroke, the edge of a filled area, and itself
  (`crossings`, `self_crossings`). A line drawn up to another ends on its ink, short of its
  centre line, so the **end** of a stroke within the two half-widths and a pixel of
  another counts as meeting it.
- **What bounds is not what is trimmed.** Anything drawn stops a trim — a locked line, one
  a peer holds, a fill. Only strokes and the outlines of hollow shapes are trimmed, the
  shape becoming lines as in Cut mode; a fill is never trimmed, having no stretch between
  crossings to take. Text, images, frames and notes neither bound nor are trimmed.

Known approximations:

- **One reading of the board per pointer move.** Two strokes trimmed by the same move each
  see the other whole, so a stretch can end at a crossing with something that move took
  away. The next move sees what is left.
- **Only an end is given the ink's allowance.** A stroke that runs alongside another within
  its width without crossing it meets it nowhere.
- **Every stroke on the board is read on every move** of a trim, where a cut reads only
  what is near the ring. Fine for a diagram; on a board of thousands of long strokes a
  trim sweep will be slower than a cut.

## The menu on the button

Its kinds and its sizes are a menu on the eraser's own button, on the three forms
(`EraserMenu.svelte`, drawn by `ToolMenu.svelte`; the owner's wish, 2026-12-30). They were
a tab of the panel at the left edge of the window, 820 px from the button. The panel has no
eraser section any more, and with the eraser out it is not there unless the board tab was.

| Form factor | Where                                                                         |
| ----------- | ----------------------------------------------------------------------------- |
| desktop     | under the button, inside the window                                           |
| tablet      | the same, every item 44 px high                                               |
| phone       | in the dock, over the style strip and the bar, as wide as the bar, 44 px high |

Three rows, each with a small picture of what goes and what stays, then the four sizes, each
with a ring that grows. The words are `eraserWords.ts`, in both languages: **Whole things** is
`object`, **Part of a line** is `cut`, **What sticks out** is `trim`. The kinds are the
engine's own list (`ERASER_MODES`), and a word missing for one does not compile. A size that
is none of the four is shown as none of them; the button then says its number.

**A sweep that rubbed nothing out says why** (`erase-takes-no-part`): Part of a line and What
sticks out leave a text, a picture and — trimming — a filled shape as they are, and nothing
happened at all. The line names the kind that takes them. Said at the release, and only when
the sweep took nothing and went over such a thing **where it is painted**: what its frame cuts
off is bare paper to whoever looks at it, and nothing is said of it (`eraser.rs` ›
`hits_in_sight`, by the painter's own rule, `frame_cutting`).

**The button wears its kind** (`ERASER_ICONS`) and has kind and size as its description,
"Part of a line, size M". Its name stays "Eraser (E)": voice control and the specs find it
by that.

| Act                                          | What it does                                                       |
| -------------------------------------------- | ------------------------------------------------------------------ |
| a press on the button                        | takes the eraser and opens the menu; again, shuts it; again, opens |
| a press on the board, the menu up            | shuts it **and rubs out**, in the one press                        |
| a kind, by pointer                           | takes it and shuts the menu; a size leaves it up                   |
| held 0.4 s, slid to an item and let go there | takes that item, in one gesture (`holdPress.ts`)                   |
| a right-click on the button                  | the same menu                                                      |
| E or 0                                       | the eraser, with no menu; E again goes back                        |
| Shift+E                                      | the eraser; with it in hand, its next kind                         |
| ↑ ↓ on the board, eraser in hand             | its size, stopping at the ends                                     |
| ↓, Enter or Space on the button              | opens it with the focus on the kind in force                       |
| inside: arrows, Home, End, a first letter    | move; ← → along the sizes                                          |
| inside: Enter                                | takes the item and shuts; Space takes it and stays                 |
| Escape or Tab, wherever the focus is         | shut it                                                            |
| any other key of the board, or another tool  | shuts it, and does what it does                                    |

Whether the press that takes the eraser opens the menu, or only a press on the eraser
already in hand, is one constant: `OPENS_ON_FIRST_PRESS` in `toolMenu.ts`. The oracle opens
such a menu on the first press on a phone and a tablet (`ToolPopover.tsx@1118751f`) and has
none on a laptop; its eraser has no kinds anywhere. The keys are ours too: the oracle has
none for either. The arrows and not the brackets, which on a French keyboard need AltGr, and
that arrives as Ctrl+Alt.

After a choice the keys are the board's: she picked it to use it. A menu opened by a key and
left with nothing chosen gives them back to the button; opened by a pointer, to the board.
What a key made of the eraser is said to a screen reader ("Eraser, part of a line, size M").

The pen's own eraser end takes the eraser for one stroke and opens nothing: only the button
opens the menu. In zen mode it works as ever, and there is no bar while presenting.

## The setting

Per browser, in `localStorage` under `drawnosaurus:eraser` as `{ "size": n, "mode": m }`
(`apps/web/src/lib/eraser/eraserOptions.ts`), the mechanism the grid and Dynamic size use.
Each half stands on its own, and a pick writes its own half only: the key is the origin's,
so with two boards open neither puts back what the other has changed.

- With nothing stored the engine is told nothing: its defaults are the defaults, and the
  web app holds no copy of them.
- A stored size that is not a positive number, or a mode the engine does not list, is
  ignored. Whether a size is in range is the engine's to say: a stored size out of range is
  used as the engine clamps it and is not written back on mount. Storage changes on a pick
  only, and what a pick stores is the engine's answer.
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
- **A round corner becomes eight chords.** What is left of a rounded shape is a line with
  sharp joints between them: within a sixth of a unit of the arc at a radius of 32, and a
  sketchy line draws each short chord as its own stroke, so the corners are rougher than
  the shape's were. **An ellipse becomes a curve through 32 of its points**, within a
  thousandth of its radius of it.
- **A carved edge is a polygon.** The ring's round end is chords within a quarter of a
  screen pixel of the arc, inscribed — what is left keeps a sliver that thin of what a
  true arc would have taken. A carved ellipse or rounded shape keeps the chords its
  outline was flattened to, and a sketchy stroke is drawn along them chord by chord.
- **A group is not a shape.** After a hole has made a stroked shape a fill and its edge
  lines, the next sweep carves the fill and cuts the lines, each as what it is: the new
  edge of the fill has no stroke along it. And restyling the group's stroke gives the fill
  one too, which draws its bridges. Both go away if the painter stops stroking bridges —
  a change to how every closed line is drawn, and to its SVG export, so not part of this.
- **An island or a hole under one square screen pixel is dropped** as dust.
- **A very long curve is not pinned.** Four points a span on a curve of more than two
  thousand points would pass what an element may hold (`MAX_PIECE_POINTS`, set under the
  contract's `MAX_POINTS_PER_ELEMENT`), and a scene with such a piece in it is one the
  server will not save. Such a curve is cut as it is, and its pieces sag a little where a
  span was cut.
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
- `engine/crates/draw-engine/tests/ci_eraser_cut_shapes.rs` — a hollow shape of each kind
  cut into lines, round corners, mirror and turn, the label freed, the arrow let go, and
  an untouched shape left as it is.
- `engine/crates/draw-engine/tests/ci_eraser_carve.rs` — a notch, a cut in two, a hole with
  and without a stroke, a second cut, undo, a filled ellipse, a filled closed line, a
  stored fill's hole kept, the label and the arrow, a long scribble with no carve refused.
  The geometry's own tests, the property test among them, are in `scene/clip.rs`.
- `engine/crates/draw-engine/tests/ci_eraser_trim.rs` — an overhang, a span between two
  crossings, a stroke nothing crosses, an end that stops on another's ink, a sweep over
  several, a locked line and a fill as bounds, a hollow shape's side, a stroke's own
  crossings, undo.
- `e2e/eraserCut.spec.ts` — the kind in the menu, a stroke cut in two and undone, the
  pieces on the glass while the button is down with the document untouched, Escape, an
  arrow's hold on a shape, a hollow shape of each kind opened into a line, a filled
  rectangle bitten and holed with the fill still painted, an overhang trimmed back to a
  crossing, the mode across a reload.
- `apps/web/src/lib/eraser/eraserOptions.test.ts` — reading and storing, booting with and
  without a stored size, a pick, the next kind, the next size.
- `apps/web/src/lib/draw-chrome/toolMenu.test.ts` — what the button's acts and each key do to
  the menu, and where the keys go as it shuts; `shortcutRegistry.test.ts` — Shift+E, ↑, ↓.
- `apps/web/src/lib/eraser/eraserTrail.test.ts` — the trail is as wide as the size given.
- `e2e/eraserOptions.spec.ts`, `e2e/public/eraserOptions.spec.ts` — the menu by mouse, by
  key and by finger on the three forms, the first press on the board that rubs out, a pick
  reaching the engine, the ring on the glass, what the ring covers is what goes, kind and
  size across a reload, the commands.
