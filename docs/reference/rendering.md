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
spec takes a thumbnail half-way through to hold it. `pathCacheLen` and the three `shape*`
counters are still the page's.

**A `reuse` is not "nothing was painted".** While a gesture runs or a show is on, a frame
that kept both its layers is a `reuse` too, and it replays every live element between them
("Kept layers round what is live", below). What a frame painted is its own counter:

| counter                | what it says                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| `elementsRendered`     | what the frame was **handed**: what is on screen after culling. The same whether it painted all or none of it |
| `elementsPainted`      | what the last frame **painted**: none on a kept layer, the live ones in a gesture or a show, all on a repaint |
| `elementsPaintedTotal` | the same over every frame since the engine started; read it either side of a run and divide by the frames     |
| `keptLayers`           | board-sized offscreen canvases held: one at rest, two while something sits over what is live                  |

`elementsPaintedTotal` counts this engine's frames only. An export paints elements too, on
a canvas of its own — the autosaver's thumbnail does, in the middle of whatever is being
measured — and that is not what a frame cost.

This cost real time to work out. The first version of the instrumentation reported
`shapeCacheHits: 0, shapeCacheMisses: 6` and nothing else, which reads as "the cache is
broken" and means the opposite. A metric that lies is worse than no metric, because it is
believed.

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
`e2e/cameraBudget.spec.ts` prints the split for 2,000 elements — 15 frames repainted in
full of 591 in a pan and 24 of 604 in a zoom, in the Playwright image on 2026-12-29 — and
holds each against a 60 Hz frame. The 2026-09-23 figures above are of the renderer before
that; what they show about the caches still holds.

## Kept layers round what is live

**VERIFIED**, `wasm/paint.rs` › `paint_live`, `render/scroll.rs` › `kept_key`,
`live_span`; `engine/live.rs`.

At rest the board is one offscreen picture, `front`, blitted while nothing changes. When
something changes at every frame — and only it does — repainting the board for it is the
whole cost of the frame. So the engine names what changes, the **live set**
(`Scene::live`), and the painter keeps two pictures round it:

- `front` holds everything **under** the first live element, on the paper and the grid;
- a second canvas, `above`, holds what is **over** the live elements, on nothing;
- a frame copies `front`, paints what is live, copies `above`. It counts as a `reuse` when
  neither layer had to be painted and as a `redraw` when either did.

`above` is made the first time it is needed and **let go when nothing is live**: it is a
second canvas the size of the board, and a board at rest has no use for it.

Both layers are keyed by `kept_key`: the zoom, the size and the resolution; the scene's
`static_revision`, which moves when anything **outside** the live set changes and when the
set itself does; the chrome less the moment of a show (`still_digest`); what has not begun
in a show (`waiting_revision`); which of the two it is; and **how many elements it holds**
— a live element can leave the stack without anything else moving, deleted by someone
else in the middle of a drag, and the cut moves with it.

### While a gesture runs

What is live is what the gesture changes: the element being drawn, dragged, resized or
typed, with what follows it — its label, the arrows bound to it, the contents of a frame —
and what a peer is previewing (`engine/live.rs` › `local_live_ids`, `live_ids`). `above` is
everything over the first live element that is **not** live, and the live ones are painted
between the two. That is exact when they are next to each other in the stack or do not
overlap what lies between them, which is what a gesture holds; `e2e/liveLayers.spec.ts`
compares it with a full redraw.

### While a show is on

A scene being played, or an act being looked at (`docs/reference/motion.md`,
`docs/reference/rig.md`). What is live is **what the show changes from one moment to the
next**: every key of `motions_now()` — what moves, what is carried along pinned or as a
label, what an act has hidden — and everything still coming in (`reveal` at a progress
above 0). Worked out at each moment shown (`engine/live.rs` › `refresh_show_live`), of the
whole board and not of the screen, and **never handed out as a gesture**: a show is a way
of looking, and what `local_live_ids` returns is sent to peers.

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
| the camera moves, the window is resized  | another view                                                   | the key's scale and size; `plan_layer` compares the camera |

`reveal_revision` keeps its meaning — a new picture — and still keys the **whole**
picture (`layer_key`), which is what a show with nothing live is painted from: a held
scene of still things is one picture, painted once.

**Under a moving camera a show keeps nothing.** No kept picture outlives a frame of a
flight, and painting two of them and the span costs more than painting the screen once, so
while `in_motion` a show is painted as a whole picture each frame — as it was before any
of this — and `above` is let go until the camera lands.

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
the frame clips (every frame's children), `motions_now()` over the whole board, the
scratch boxes. On this board that is 0.8 to 1.0 ms of a 0.9 to 1.3 ms frame. The same 2,000
shapes with no scene round them and nothing played build in 0.1 to 0.2 ms
(`e2e/cameraBudget.spec.ts`); how the other 0.7 ms splits between the scene's 2,000
children and the show is not measured. The timer the figures come from ticks in tenths of
a millisecond.

## Frame cost is two different numbers

**VERIFIED.** `medianFrameMs` is the wall interval between frames — display cadence plus
everything else on the page, and meaningless when the browser is idle between scripted
steps (it reads in the seconds). `medianBuildMs` + `medianPaintMs` is _our_ CPU. A slow
interval with a fast paint means the time is going somewhere that is not us.

Reported as median and p95 over a 120-frame ring, not as a mean: frame costs are a floor
with occasional spikes, and a mean hides exactly the spikes anyone looking is hunting.

## What does not exist here

**VERIFIED.** No dirty regions — `take_dirty` is a boolean and the canvas is composed
whole, so "half the screen updated" is not a failure this architecture can have. No spatial
index — hit testing is a linear scan. No per-element bitmaps: the only offscreen pictures
are the static layer and the one kept over what is live ("Kept layers round what is
live"), each the size of the board. No more than those two: when a show's movers are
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
— redrawing only the strip a pan at rest uncovers — is worked out and **not taken**: it is
painted as a redraw, for the seam and the measurement the comment beside it records
(1592ms vs 1006ms on 300 screen-sized shapes).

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
measurement on one board; nothing caches `motions_now()` or the frame clips between
frames.
