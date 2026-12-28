# Rig: a joint, what a thing is pinned to, and what it does once

The third part of the show, after the entrance (`docs/reference/playback.md`) and the
motion (`docs/reference/motion.md`): an arm that bends at the elbow, a head that goes with
its body, a hand that rises once and stays up. **No oracle**: Excalidraw animates nothing.
This is a fresh design, modelled on what Moho, Spine, Rive and Character Animator do and
cut down to what a flat drawing needs.

## The one idea

**Every drawn thing is a bone already.** There are no bone objects, no skeleton layer and
no mesh. An element — or a whole group selected as one — can be given:

- a **joint**: the point it turns about. A shoulder, a hip, a hinge;
- something it is **pinned to**: when that moves, this goes with it, joint and all. The
  forearm on the upper arm, the hand on the forearm, the head on the body;
- **acts**: things it does once, at a time — rise, point there, turn back — and stays;
- and, as before, **motions**: what it keeps doing.

All of it is "a way of looking", exactly as a motion is: a function of the element as it is
stored and of the clock, shown only while a scene is played, and in a preview while an act
is being set. It writes no geometry. Bounds, hit testing and selection never see it, and a
moment is the same picture on every machine.

A rotation in a plane is one angle, so an act stores a position (`dx`, `dy`) and an angle
(`turn`). Angles are interpolated as numbers: an act of 270° goes the long way round, and
720 is two turns. Only a pose made by pointing is taken the short way ("Pointing").

## The model

```
joint?:     { x, y, to?, loose? }   // absent on everything nobody gave one
acts?:      Act[]                   // at most 8, in the order they happen
actsEvery?: number                  // ms: the acts start over. Absent: once, and it stays

Act = {
  at:     number     // ms after the thing ARRIVED (its entrance ended). 0 … 600,000
  over?:  number     // ms it takes to get there. Default 400. 0 … 60,000
  turn?:  number     // degrees from as drawn, about the joint, clockwise. −1440 … 1440
  dx?, dy?: number   // units from as drawn, times the element's unit at depth
  scale?: number     // 1 is as drawn, about the joint. 0.05 … 20
  seen?:  boolean    // false: hidden from `at` on, at once. Default true
  ease?:  "bounce"   // it overshoots and settles. Absent: a smooth step
}
```

- **`joint.x`, `joint.y` are in the element's own unrotated coordinates**, the space its
  `points` are in: for a box, from its corner; for a stroke, from its origin. Where that is
  on the board is the element's own transform — mirror, position, rotation
  (`scene/motion.rs` › `joint_in_world`, `in_own_coordinates`) — so **moving or turning an
  element carries its joint with it**. Resizing does not: see "Known limits".
- **`joint.to`** is the id of the element it is pinned to; `joint.loose` is how many
  milliseconds it trails behind that, 0 to 1,000 ("Loose").
- **An act's values are from as drawn**, never added to the act before. An act with nothing
  set is "back to how it was drawn".
- **A default is never stored**: `over: 400`, `turn: 0`, `dx: 0`, `dy: 0`, `scale: 1`,
  `seen: true`, `loose: 0` are dropped (`Act::normalized`, `Joint::normalized`), an empty
  `acts` is absent, and a board saved before this reads exactly as it did.
- **Out of range is read as the nearest that is in range** by the engine (`Act::turn()`,
  `Joint::loose()`…), and refused by the contract. The engine never writes one.
- **A `to` that names nothing live is read as absent** — its target is deleted, missing, in
  no scene, or has not arrived yet. The pinned element is not edited, so it is pinned again
  when what it names comes back (an undo).
- **A ring of pins** (`a` pinned to `b` pinned to `a`) cannot be made through the engine,
  and is harmless in a document that has one: the walk up a chain stops after 16 things or
  at one met twice, and what is past it is read as pinned to nothing (`MAX_CHAIN`).
- **Copies.** Duplicate, copy-paste and insert give a `to` that names something copied with
  it the copy's id, as `containerId` is remapped (`edit/clipboard.rs` › `materialize_with`).
  One that names something outside is kept when that is on the board the copy lands on — a
  second arm on the same body — and let go, joint kept, when it is not
  (`engine/rig.rs` › `settle_pins`).

## Who owns what

The law holds: **the engine owns the render data**. The web app forwards a screen point and
shows what comes back; it works out no position, no angle, no curve in time.

| what                                                                    | where                                                             |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------- |
| the model, an act's time, the bounce, pointing, reaching, who moves, FK | `engine/crates/draw-engine/src/scene/rig.rs`                      |
| a body's pivot, the bend about a joint, what a bending line hands down  | `engine/…/src/scene/motion.rs` › `Body`, `own`, `fastened`        |
| the click: snap, pinned-to, the cut; the acts; the preview; the facts   | `engine/…/src/engine/rig.rs`                                      |
| the id a copy's pin is given                                            | `engine/…/src/edit/clipboard.rs`, `engine/rig.rs` › `settle_pins` |
| not painting what an act has hidden                                     | `engine/…/src/wasm/paint.rs` › `paint_elements_faded`             |
| the bindings and the wrapper                                            | `engine/…/src/wasm/rig_api.rs`, `engine/src/engine.ts`            |
| the fields on the wire                                                  | `packages/contract/src/element.ts` › `joint`, `acts`, `actsEvery` |

## The maths

Every matrix is in **world** space, in Canvas2D's `[a, b, c, d, e, f]` order, and goes in
front of the element's own transform. An angle is in degrees where it is stored and said,
and **positive is clockwise on the page**, where y goes down — the way `atan2(y, x)` turns
there. Every length is multiplied by the element's unit at depth
(`docs/reference/depth.md`); an angle and a scale are not lengths.

### The joint is the pivot

With a joint, **everything about the element that turns or scales does so about it**: sway,
swing, flap, spin, pulse, the tilt and squash of a dance, talk, blink, and every act
(`Body::pivot_or`). The middle of the box, the middle of its bottom and the top of it —
what each of those turned about before — are only for a body nobody gave a joint. A stroke
with none still swings and flaps about its first point, as it did.

For a group that moves as one, the joint of the first member that has one is the group's
(`Body::of_group`). A whole group given a joint in the editor has the same place in the
world on every member.

A **bend** — a swing or a flap on a stroke of three points or more — with a joint: each
point turns about the joint by `bend_angle(s)`, with `s` its distance from the joint as a
share of the farthest point's. That is the rule a closed stroke already used, so a filled
loop drawn as an arm bends from its shoulder wherever the pen first touched down. Without a
joint nothing has changed: an open stroke bends along its length from its first point.

### Pinned: forward kinematics

For an element `e` at a moment:

```
total(e) = total(parent) · as_one'(e) · local(e)
```

- `local(e)` is its acts, then its own motions in front (`motions · acts`), each about its
  pivot **at rest**. Motions are eased by `taken_up` as before; acts are not — they have
  their own time.
- `as_one(e)` is the matrix of its group's `together` motions. `as_one'(e)` is that, unless
  its parent is in the same group (the same run of siblings sharing their outermost
  group): then the group's motion is in `total(parent)` already and is not applied twice.
- `parent` is what `e` is pinned to, when that has arrived; with none, `total(parent)`
  changes nothing.

The parent's matrix is in world space and goes in front, so the child's joint travels with
the parent. That is all of it. A pinned thing with no motion and no act of its own is still
among what moves when anything up its chain does, as a label rides its shape; a hidden
thing still carries what is pinned to it; a label is hidden when its shape is.

**What a bending line hands down.** A line that bends, waves or boils has no one matrix:
its points move (`Moved::points`), and its matrix is the identity. Left at that, a forearm
pinned to an upper arm that swings would stay where it was drawn. So a thing pinned to such
a line is handed the turn the bend gives **the place it is pinned at**
(`scene/motion.rs` › `fastened`): about the line's joint, by `bend_angle(s)` at that place's
share of the way out — its distance from a given joint, or how far along an open stroke the
nearest place on it is. A wave hands down the rise it gives that place. A boil strays point
by point and hands down nothing. The elbow is then on the end of the upper arm at every
moment.

### Loose: it trails behind, with no simulation

A hand, a tail, a bunch of hair does not stop when the arm does. With `joint.loose = d` and
something it is pinned to, the thing is also turned **about its own joint, where the parent
has carried it now**, by

```
angle(carried(parent, t − d)) − angle(carried(parent, t))        angle(M) = atan2(M.b, M.a)
```

— how far the parent was turned `d` ms ago, less how far it is now. It stays attached, and
its far end arrives late. A function of the clock: the parent's chain is worked out at two
moments and nothing is stepped. The earlier moment is `d` back on both clocks: the show's,
for the loops, and each thing's own arrival, for its acts and what it has taken up. A
moment before a thing arrived is read as the moment it did — it was at rest — so nothing
jumps as it arrives. A loose thing pinned to a loose thing looks back again; past four deep
(`MAX_LOOK_BACK`) the lag is read as none.

### Acts

For an element that arrived `since` ms ago, with its acts in order:

- it starts at rest: `(turn, dx, dy, scale) = (0, 0, 0, 1)`, seen;
- from `act.at` to `act.at + over` it eases from what it was at `act.at` to the act's
  values, along the smooth step `3u² − 2u³`; then holds;
- an act that begins before the one before it has finished starts from wherever the thing
  is at that moment: nothing jumps;
- `matrix = shift(dx·unit, dy·unit) · about(joint or centre, turn(θ) · scale(s))`.

**A bounce** (`ease: "bounce"`): instead of the smooth step, the closed-form response of an
under-damped spring, `x(u) = 1 − e^(−6u) · cos(11u)` for `u = (t − at) / over` from 0 to 1,
and exactly the act's values from `u = 1` on. It passes its mark by 20.8% at `u = 0.24`
— about a fifth — and is within 1% from `u = 0.75`. No state is stepped: any moment can be
asked directly.

**Hidden** (`seen: false`): from `act.at` on the thing is not painted (`Moved::hidden`),
until an act that does not say so. At once: nothing fades, whatever `over` is. Two mouths
drawn on top of each other and hidden in turn are a face that changes.

**Again and again** (`actsEvery = P`): time is `since mod P`, with `P` never less than 200 ms
nor than the end of the last act. The thing is eased back to rest over the last
`min(400, P − end of the last act)` ms of each cycle. **When that is 0 it snaps**: a list
that fills its whole cycle has no time to come back in.

**In a scene told earlier** there is no moment to be at (`since` is infinite): the thing is
where its last act left it. With `actsEvery` it is where a cycle begins: at rest, and seen
or hidden as an act at its very start (`at: 0`) says — so of two mouths that take turns,
one is there and not both.

### Pointing

The turn that points a thing at a place `w` is

```
atan2(w − pivot) − atan2(tip − pivot)                              (`aim_turn`)
```

in degrees, `tip` being the point of the element — of any selected member, for a group —
farthest from the pivot: a stroke's points, a box's corners (`tip_in_world`). It is stored
as the same direction **nearest the turn of the act before it** (`nearest_turn`: the
difference wrapped into −180 … 180), so a pose made by pointing takes the short way from
the pose before. A number typed in the panel is stored as typed.

### Reaching

Two parts, analytic (Juckett's two-bone formulation): for a thing `c` pinned to a parent `p`
that has a joint, with `d1 = |p's joint → c's joint|`, `d2 = |c's joint → c's tip|` as
drawn, and the target at `(x, y)` from p's joint:

```
cos θ2 = (x² + y² − d1² − d2²) / (2·d1·d2)             held inside −1 … 1
θ1     = atan2(y(d1 + d2·cos θ2) − x·d2·sin θ2,  x(d1 + d2·cos θ2) + y·d2·sin θ2)
```

It bends to the side it is bent to as drawn — the sign of the cross product of the two
parts — and to the positive side when it is drawn dead straight. The two acts' turns are
those angles less the directions the parts have as drawn (`reach_turns`): the parent's
about its joint, and the child's about the elbow **on top of** the parent's, since what is
pinned goes with what it is pinned to. Each is stored nearest the turn before it, as
pointing does. A target out of reach straightens the limb towards it. Two parts only.

## Editing

Each is one step of undo, synced and saved like any edit; none touches a frame; none does
anything while a scene is played. All take what a person did — a screen point — and nothing
the web app worked out. `engine/…/src/engine/rig.rs`.

### `setJointAt(sx, sy)` → `"set" | "cut" | null`

1. **Snap.** With one stroke, line or arrow selected and the point within **12 pixels** of
   one of its ends (`JOINT_SNAP_PX / zoom` on the board), the point is that end, exactly.
2. **Pinned to**: the topmost element under the point — the engine's own hit test, with the
   tolerance a click has — that is not selected, not a frame, not a label (a shape is found
   through its label), not deleted, not held by someone else, and not pinned, directly or
   up its chain, to anything selected. None under it: pinned to nothing.
3. **Cut.** With exactly one open stroke or line selected — not a loop, not an arrow, no
   label, bound to nothing — and the point on its **line** (within a click's tolerance and
   half its width of the path itself) and not snapped, the stroke is cut in two at the
   nearest place on it.
   - The **root** piece keeps the id, the motions and the acts. The **far** piece is a new
     element just above it in the stack, alike in style, group, frame and entrance, with no
     motion and no act, its joint at the cut and pinned to the root. It becomes the
     selection, so a click further along cuts again: shoulder, elbow, wrist.
   - **Which side is the root**: the one whose end touches something else (step 2's test at
     each end); if both do or neither does, the side the stroke's own joint is on; with no
     joint, the side of its first point.
   - A root that had no joint is given one at its own root end, pinned to whatever that end
     touches, so it turns from there whichever way the pen went. One it had stays where it
     was on the board.
   - The pieces are the eraser's (`scene/path_cut.rs` › `split_ranges`,
     `scene/shape_path.rs` › `piece_element`): the same points, sharing the one at the cut.
4. Otherwise every selected element gets the joint — the same place in the world on each.

`"set"` also when the joint was already exactly there: it is where it was asked to be, and
no step is taken. The design asked for a boolean; the three answers are what lets the panel
keep picking after a cut.

### The rest

| call                                                        | what                                                                                                                                                                                                                                        |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clearJoint()`                                              | takes the joint off the selection. What was pinned to it stays pinned                                                                                                                                                                       |
| `pinToAt(sx, sy)` → `boolean`                               | pins the selection to the topmost eligible thing under the point (step 2's rules), leaving its joint where it is; one with no joint is first given one there. `false`, nothing changed, when nothing there can carry it                     |
| `unpin()`                                                   | the joint stays, pinned to nothing and trailing nothing                                                                                                                                                                                     |
| `setLoose(ms \| null)`                                      | how long it trails behind; only for what is pinned                                                                                                                                                                                          |
| `addAct()` → `index \| null`                                | adds an act 600 ms after the last one is done (or at 0), with nothing set. `null` at eight                                                                                                                                                  |
| `setAct(index, patch)` → `index \| null`                    | each field of `patch` (`at`, `over`, `turn`, `dx`, `dy`, `scale`, `seen`, `bounce`) is one thing to set; values are held in range, the list is put in order again, and the answer is where the act is now                                   |
| `removeAct(index)`, `clearActs()`                           | one, or all of them                                                                                                                                                                                                                         |
| `setActsEvery(ms \| null)`                                  | 200 … 660,000; only for what has an act                                                                                                                                                                                                     |
| `aimActAt(index, sx, sy)` → `boolean`                       | sets the act's `turn` so the selection points at the place, about its pivot **as it is at that act**: what it is pinned to is where its own acts have it when this one is done, so a forearm is aimed from where the raised arm has put it  |
| `reachActAt(index, sx, sy)` → `boolean`                     | "Reaching": sets the `turn` of the act **and** of the act at the same `at` on what it is pinned to — made there, with the same `over`, when it has none. `false`, nothing changed, unless it is pinned to a thing with a joint (`canReach`) |
| `previewAct(index \| null, draft?)`                         | "The preview", below                                                                                                                                                                                                                        |
| `setMotionAt(index, kind, speed, amount, together, offset)` | motion `index` of the selection, 0 to 2: `index` equal to how many it has adds one, a `null` kind takes that one away, a `null` anything else leaves it. `setMotion` stays as it is                                                         |
| `setAnimation(motions, acts, actsEvery)`                    | replaces all three in one step, held to what each may be: what a preset writes                                                                                                                                                              |

Each act edit applies to every selected element that has an act at that index, so a group's
members are set alike. `clearActs` is not in the design: it is the "remove all" a mixed
selection is offered.

### The preview

`previewAct(index)` shows, **at rest**, the selection and its whole rig as they are when act
`index` is done: every act up to that moment, no motion, no group's motion, no lag. "Its
whole rig" is what the selection is pinned to, all the way up, and everything pinned to
that, all the way down — a forearm previewed alone would otherwise float off an upper arm
drawn where it rests. The moment is the scene's own: each thing's acts are read at the time
since **its** arrival, from the scene's cues (`engine/rig.rs` › `pose_since`).

It is `motions_now()` that carries the pose, the map the painter is already handed
(`PaintView::motion`), so nothing in the painter knows a preview from a show.

`draft` — the fields `setAct` takes — is shown **in place of** what the act says and written
nowhere: a slider being turned. `setAct` on release is then the one step of undo.

A way of looking: no element changes, no step of undo, no event. `previewAct(null)`, any
edit (`setAct` included: call `previewAct` again with the index it answers), a change of
selection, or `setPlayback` ends it.

### What the panel reads

`selectionStyle().enter` gains, beside what was there:

```
joint:     null | { to: string | null, toKind: string | null, loose: number, canReach: boolean } | "mixed"
acts:      Act[] | "mixed"          // in order: the index every act edit takes
actsEvery: number | null | "mixed"
motions:   Motion[] | "mixed"       // every one of them, not only the first
```

`to` is the live element it is pinned to and `null` for one that is deleted.

## The panel

> **Stub — for the engineer who builds the rows.** The Animate section's Joint, Moves,
> Acts and Presets rows, picking on the canvas (`canvasPick.ts`), the phone and tablet
> rows. Design: `rig-spec.md` §5. Nothing of it exists yet; every call above does.

## On the canvas: the ring and the line

> **Stub — for the engineer who draws the chrome.** For every selected element with a
> joint, a small ring at the joint and a thin dashed line to the joint (or the middle) of
> what it is pinned to, in the pose while a preview is on. Painted by the engine like the
> line editor's handles. Not built. What is: `joint_in_world(element)` is where the joint
> is as drawn, and `motions_now()[id].matrix` applied to it is where it is in the pose.

## What stands still is kept

> **Stub — for the engineer who keeps the layers.** `rig-spec.md` §10: still runs of the
> stack painted once and blitted while a scene is played or a pose previewed. Not built;
> a preview repaints the picture as a moment of a show does.

## In a story

> **Stub — for the engineer who rigs the world tour.** The pen's `joint`, `pinnedTo`,
> `acts`; `rig-spec.md` §8. Not built; `apps/web/src/lib/stories/worldTour.osidraw.json` is
> unchanged.

## Known limits

- **Resizing or flipping an element does not move its joint with it.** The joint is a
  place in the element's own coordinates, so moving and turning carry it; a resize rescales
  the box or the points and leaves the joint's numbers as they were, and editing a line's
  points re-bases them. The design says resizing carries it; that needs the joint rescaled
  wherever geometry is rewritten, and is not done.
- **"Under the point" is the engine's click test, and a freehand stroke is found by its
  whole box.** A joint placed inside the box of a slanting stroke is pinned to that stroke
  even where its ink is far away. The cut does not have this: it asks for the line itself.
- **A cut freehand stroke shows the cut.** The two pieces share the point at the cut and
  are each inked as a stroke of their own: a freehand stroke's width is worked out along
  it from its first sample (`freehand.rs`: streamline and thinning) and its last sample is
  drawn short, so the root piece thins just before the cut and the far piece begins at
  full width. At 100% that is a nick a pixel or two wide on a line 2 thick, and a plain
  step on one 4 thick with its points far apart. A line — sketchy or clean, straight or
  round — shows nothing. Mending it means building the two outlines as one, which is the
  renderer's (`render/path_data.rs` › `freehand_outline`) and not done.
- **Reaching solves turns only.** A `dx`, `dy` or `scale` on either of the two acts is left
  as it is and not allowed for, and the parent's own act is taken to be done when the
  child's is.
- **Two parts, no more.** A chain of three is not solved; Spine refuses it too.
- **An earlier scene's acts stand still.** A thing of a scene already told is where its
  last act left it; one whose acts start over is at the start of a cycle and does not go
  round.
- **A boiling line carries nothing.** What is pinned to a line that only boils stays put.
- **A pose is of the scene's own timing.** What it shows of an ancestor depends on when
  each arrived; an ancestor that arrives after the previewed moment is shown at rest.
- **Nothing here has a row in the panel yet**, and a selected joint is not drawn.

## Tests

- `engine/…/tests/ci_rig.rs` — the model as written and never as nothing; a joint in the
  world, turned and mirrored; every kind about the joint; a group about its first joint;
  the bend by distance; an act's smooth step, values from as drawn, an act overtaking one,
  the bounce at five moments and its peak, hidden at once, starting over and easing back,
  earlier scenes; the act's matrix at depth and motions in front; what is pinned going
  with what it is pinned to, a chain of three, a pin to nothing, a ring, sixteen up, a
  group's motion once, hidden carrying, a bending stroke handing down its turn, a waving one its rise and a boiling one nothing, loose;
  pointing and its wrap, reaching and its side; and on the engine: the click, turned and
  zoomed, a group's one joint, what may carry a joint, the snap in pixels, the cut — its
  two halves, its root side, a turned stroke, what is not cut — the joint's edits, the
  acts' edits, only the fields set, nothing while playing, aiming a forearm, reaching, the
  preview and what ends it, three motions, a preset, the facts, copies.
- `packages/contract/tests/element.test.ts` — the three fields accepted, refused when
  malformed or out of range, never added; `engineParity.test.ts` — none stripped.
- `e2e/rig.spec.ts` — on the canvas: a pinned thing follows; an act holds; a hidden thing
  is not painted and is back; a preview shows the pose at rest and is put back; a click on
  the middle of a stroke leaves two, the far one pinned.
