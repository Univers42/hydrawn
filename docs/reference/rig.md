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
cut?:       { before?, after? }     // a stroke cut at a joint: the samples past each cut end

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
  element carries its joint with it**, and whatever rewrites its points or its box moves
  the joint by the same rule ("The joint goes where the geometry goes").
- **`cut`** is what a freehand stroke cut in two at a joint keeps of the stroke it was: the
  samples that were past each of its cut ends, at most two an end, in its own coordinates.
  The ink at the cut is made from them ("A cut does not show"). Written by a cut at a
  joint (`setJointAt`, `cutJointAt`), and trimmed by the eraser at an end it removes;
  absent on a stroke that was never cut and on everything that is not a stroke.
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
  no scene, or has not begun to come in. The pinned element is not edited, so it is pinned
  again when what it names comes back (an undo).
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

| what                                                                    | where                                                                    |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| the model, an act's time, the bounce, pointing, reaching, who moves, FK | `engine/crates/draw-engine/src/scene/rig.rs`                             |
| a body's pivot, the bend about a joint, what a bending line hands down  | `engine/…/src/scene/motion.rs` › `Body`, `own`, `fastened`               |
| the click: snap, pinned-to, the cut; the acts; the preview; the facts   | `engine/…/src/engine/rig.rs`                                             |
| who has arrived, and who is still coming in                             | `engine/…/src/engine/playback.rs` › `arrived_since`, `coming_in`         |
| the id a copy's pin is given                                            | `engine/…/src/edit/clipboard.rs`, `engine/rig.rs` › `settle_pins`        |
| not painting what an act has hidden                                     | `engine/…/src/wasm/paint.rs` › `paint_elements_faded`                    |
| the ink of a cut stroke at the cut                                      | `engine/…/src/freehand.rs` › `stroke_outline_cut`                        |
| a joint carried by a resize, a flip, a turn, a cut                      | `engine/…/src/scene/rig.rs` › `Places`, `carry_places`                   |
| where the ring and the dashed line are; drawing them                    | `engine/rig.rs` › `joint_marks`; `wasm/paint.rs` › `paint_joint_marks`   |
| how far a thing is going somewhere, and whose travel it is              | `scene/rig.rs` › `going_at`, `Cast::going`, `Cast::group_going`          |
| how long it has been going (a wheel), and whether it ever goes          | `scene/rig.rs` › `gone_at`, `Cast::gone`, `going_nowhere`                |
| a limb that does not bend, and what the panel is told of it             | `scene/motion.rs` › `bends`, `bending`; `engine/rig.rs` › `RigFacts`     |
| an act moved by pointing                                                | `scene/rig.rs` › `acting_frame`; `engine/rig.rs` › `move_act_to_at`      |
| the selection's frame where a pose shows it, and no handle taken there  | `engine/rig.rs` › `posed_selection`, `selection_posed`; `shown_as`       |
| the bindings and the wrapper                                            | `engine/…/src/wasm/rig_api.rs`, `engine/src/engine.ts`                   |
| the fields on the wire                                                  | `packages/contract/src/element.ts` › `joint`, `acts`, `actsEvery`, `cut` |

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

**A group that moves as one has a joint only when the whole group was given one**: every
member has a joint, and they are one place in the world — within half a unit of the
first's (`SAME_JOINT_UNITS`), which is what a joint put on a whole group writes, give or
take what a resize rounds (`Body::of_group`). Otherwise it turns about its box, as a group
with no joint does. A figure whose legs were each given a hip has no joint as a figure:
taking the first one found made the whole figure dance about one hip.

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
  **anything up its chain** is in the same group (the same run of siblings sharing their
  outermost group): then the group's motion is in `total(parent)` already and is not
  applied twice. Not only the thing it is pinned to itself: a hand pinned to a prop that
  is pinned to the body of the hand's own group has the group's motion through the prop
  (`Cast::carried_by_its_group`). The same holds for a group's acts ("A whole group").
- `parent` is what `e` is pinned to, when that is there — arrived, or coming in; with
  none, `total(parent)` changes nothing.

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

**A stiff piece hands down its matrix and nothing else.** A swing or a flap told to be
`stiff` (`docs/reference/motion.md` › "A limb that does not bend") turns the whole line as
one piece: it has a real matrix, that matrix is in `total(parent)`, and `fastened` adds
nothing to it. So a band pinned half-way down a stiff thigh is turned exactly as the thigh
is — not by the lesser turn a bending line gives its middle — and a shin pinned to its
knee stays on the knee at every millisecond.

**Coming in.** A thing does nothing of its own until it has arrived: its acts count from
then, and it takes its motion up from then (`docs/reference/motion.md`). But it is
**pinned from the first of it**. While it is on its way in — part drawn, part faded up,
sliding to its place — `local(e)` is nothing and `total(e) = total(parent)`: it is in the
map with the whole matrix of what it is pinned to, which the painter puts in front of
however it is entering (`render/reveal.rs` › `placed`), and what is pinned to it is
carried through it (`scene/rig.rs` › `scene_motion_arriving`, `Member::coming`; the engine
says which, `engine/playback.rs` › `coming_in`: begun and not arrived). What has not begun
is in no picture and in no map.

It was not so at first, and an arm cut at the elbow came apart when it was played: every
piece enters as the stroke it was cut from did, one after the other, so the upper piece
had risen by the time the forearm was drawn — where the arm had been, to jump onto its
elbow the moment it was done.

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

**A scene waits for what happens once in it.** Its hold is never over before the last act
of any of its things is done, and `ACTED_HOLD_MS` (400 ms) more: `scenePlan()` says so
(`scene/rig.rs` › `acts_done_ms`, `docs/reference/playback.md` › "Playing"). What starts
over (`actsEvery`) is never done, and makes no scene longer.

**A whole group.** Acts put on a whole group selected as one are written the same on
every member, and that is what makes them the group's (`scene/rig.rs` › `acts_as_one`):
when a group — the run of siblings sharing their outermost group — has two members or
more and **every one of them has the same acts**, they are done by the group as one body.

- They count from when **the last of it arrived**, as a group's motion is taken up from
  then. Members drawn one after another do not set off one after another.
- They turn and scale about the group's one joint when the whole group was given one, and
  about the middle of the box round all of it otherwise (`Body::of_group`).
- The group's act goes in front of each member's own motions, and is left out for a member
  that anything of its own group carries: `total(e) = total(parent) · as_one'(e) ·
acts_as_one'(e) · motions(e)`.
- Hidden is the whole group's.

Read member by member, as it was at first, a group given a quarter turn fanned out —
each stroke began at its own arrival, 150 ms after the one before — and with no joint each
turned on its own middle. A group whose members' acts differ, or of which only some act,
is as it always was: each thing's acts are its own. So **two things grouped and given
the very same acts one by one are read as the group's**; give one of them another `over`
by a millisecond and they are two again.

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

### Moved by pointing

An act's whole matrix, for a thing pinned to something, is

```
lead · shift(dx·unit, dy·unit) · about(place, turn(θ) · scale(s))
```

`lead` being the matrix of everything it is pinned to, as their own acts have them at that
moment. A turn and a change of size leave the thing's **place** where it is, so the place
lands on `lead · (place + (dx, dy)·unit)`, and the shift that puts it on a point `w` of the
world is

```
(dx, dy) = (lead⁻¹ · w − place) / unit                    (`acting_frame`, `move_act_to_at`)
```

- **Its place** is what its act turns it about: its joint when it has one, otherwise the
  middle of its box; for a group that acts as one, the group's one joint or the middle of
  the box round all of it.
- **The convention is the one `dx`, `dy` always had**: units from as drawn, times the
  thing's unit at depth, and said **before** what it is pinned to carries it. So a forearm
  on an arm that hangs straight down is shifted along that arm's turn — `dx: 40` is forty
  units down the page there — and its joint lands on the click all the same.
- **The moment is the act's end**, with everything it is pinned to where its own acts have
  it then, as for pointing.
- **One thing answers for the selection, and one moment** (`engine/rig.rs` › `acting`):
  the first, in the order of the scene, that nothing else selected carries, and the end
  of **its** act. The pose shown, a click that points and a click that moves all ask
  there — so what a click solved is what is shown straight after. Asked each its own way,
  a shin drawn under the thigh it is pinned to (legs drawn first, selected with the leg)
  was shown at the end of the shin's act and solved at the end of the thigh's: the hip
  was 200 units from the click in the pose that followed it.
- **Several things selected.** The one that is placed is that one: the first, in the order of the
  scene, that is pinned to none of the others. The same shift is written on every one that
  nothing else selected carries — so they keep their places among themselves — and on none
  that another of them carries: it goes with what it is pinned to, and shifted as well it
  would go twice. A group that acts as one is one body: every member is written alike,
  which is what keeps its acts the group's, and a member pinned to another of its own
  group is not moved twice (`Cast::carried_by_its_group`).
- **Part of a group that acts as one is placed as what the click makes of it**
  (`engine/rig.rs` › `as_written`). A click writes the act of what is selected and of
  nothing else; one member of such a group, a double click in, has another act than the
  rest from then on, and that ends the group's acting as one: each does its own, about its
  own joint or middle, from its own arrival. So the shift is worked out for the member's
  **own** place, on the drawing as the click leaves it — worked out about the group's, it
  missed the click by how far the member is from the group's middle. "Point it at…" asks
  the same way. All of the group selected is the group still.
- A flip mirrors it like any `dx` (`acts_turned_over`): the mirrored thing goes to the
  mirror of where it went.

## Editing

Each is one step of undo, synced and saved like any edit; none touches a frame; none does
anything while a scene is played. All take what a person did — a screen point — and nothing
the web app worked out. `engine/…/src/engine/rig.rs`.

### `setJointAt(sx, sy)` → `"set" | "cut" | "end" | null`

1. **Snap.** With one stroke, line or arrow selected and the point within **12 pixels** of
   one of its ends (`JOINT_SNAP_PX / zoom` on the board), the point is that end, exactly.
2. **Pinned to** what is really under the point ("Pinned to: what is under the point").
3. **Cut.** With exactly one open stroke or line selected — not a loop, not an arrow, no
   label, bound to nothing — and the point on its **line** (within a click's tolerance and
   half its width of the path itself) and not snapped, the stroke is cut in two at the
   nearest place on it.
   - The **root** piece keeps the id, the motions and the acts. The **far** piece is a new
     element just above it in the stack, alike in style, group, frame and entrance, with no
     motion and no act, its joint at the cut and pinned to the root. It becomes the
     selection, so a click further along cuts again: shoulder, elbow, wrist.
   - **Which side is the root**: the side **the stroke's own joint is on**, when it has
     one — a person who clicked the shoulder first has said where the root is, whatever
     the hand end rests on. With no joint, the side whose end touches something else
     (step 2's test at each end); and if both do or neither does, the side of its first
     point. (The design had touching first. A shoulder clicked on an arm whose hand lay
     on a ball then made the hand half the root, its joint a whole piece away from it.)
   - **What was pinned to the stroke past the cut is pinned to the far piece**, in the
     same step: its joint is on that piece now. Cut at the wrist first and the elbow
     after, the hand was left pinned to the upper arm — the id it had been given — and
     stayed behind when the forearm bent.
   - A root that had no joint is given one at its own root end, pinned to whatever that end
     touches, so it turns from there whichever way the pen went. One it had stays where it
     was on the board.
   - The pieces are the eraser's (`scene/path_cut.rs` › `split_ranges`,
     `scene/shape_path.rs` › `piece_element`): the same points, sharing the one at the cut.
     A freehand stroke's pieces each keep the samples that were past the cut (`cut`), so
     the two at rest are drawn as the one stroke was ("A cut does not show").
4. Otherwise every selected element gets the joint — the same place in the world on each.

`"set"` also when the joint was already exactly there: it is where it was asked to be, and
no step is taken. **`"end"`** is `"set"` for a joint that step 1 snapped to an end of a
stroke step 3 could cut: the shoulder of an arm, with its elbow to come. The design asked
for a boolean; the answers are what lets the panel go on asking for the joints along a
stroke — after a cut, and after a joint on its end.

### `cutJointAt(sx, sy)` → `boolean`: the next joint along

Step 3 **and nothing else**: with exactly one open stroke or line selected and the point
on its line, further than the snap from both ends, the stroke is cut there as above — and
anywhere else nothing happens at all. No snap, no joint moved, nothing pinned again, no
step of undo; `false`.

It is what every click after the first is, down a stroke: shoulder, elbow, wrist. Those
used to be `setJointAt` again, and the click a person made to be done — on the paper, on
the body — was then a joint like any other: it carried the wrist just cut off to wherever
it landed and pinned it to whatever was there.

### Pinned to: what is under the point

`setJointAt` and `pinToAt` ask the same question (`engine/rig.rs` › `pin_under`,
`away_from`): what is the point **on**? Not the click's hit test, which finds a freehand
stroke anywhere in its box — on a figure every limb's box lies over the next one's, and
the wrong thing was pinned.

| the thing                                                   | the point is on it when                                                                                                                                                                  |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a stroke, a line, an arrow                                  | it is within a click's tolerance (10 px) **plus half the line's width** of its **path** — the curve as drawn, turned as it is turned                                                     |
| a closed loop — a stroke or a line that ends where it began | it is inside the loop, **coloured or not**, or on its line as above. A body drawn by hand is a loop with no colour, and an arm begun on its chest is the body's (`is_a_loop`)            |
| a rectangle, an ellipse, a diamond, a figure                | it is inside its outline — the painted one, round corners and all — **coloured or not**, or within the tolerance outside it. A body drawn as a bare oval carries an arm put on its chest |
| a text, a picture, a note, an embed                         | it is inside its box                                                                                                                                                                     |
| a label on a shape or an arrow                              | it is on the label: the shape stands for it                                                                                                                                              |

- **Topmost first.** Of everything the point is on, the one highest in the stack.
- **On nothing, the nearest.** When the point is on nothing, the nearest thing within
  **24 pixels** of it (`PIN_NEAR_SNAPS` × `JOINT_SNAP_PX`, so 12 units at 200%) is taken —
  measured to its ink or its outline as above — and of two as near, the one on top. A
  shoulder drawn a hair short of the body is still the body's. Nearest, not topmost: being
  on top says nothing about which of two things a point between them belongs to.
- **Never** a selected element, a frame, a label by itself, what someone else is holding,
  what is deleted, or anything pinned — directly or up its chain — to something selected.
  The last is what makes a ring of pins impossible to make.
- A cut asks the same of each end of the stroke to choose its root side, so an end within
  24 pixels of something counts as touching it.

No oracle: Excalidraw pins nothing. The distance to a shape's outline is the one arrow
binding already measures (`scene/outline_distance.rs`, the oracle's `distanceToElement`).

### The joint goes where the geometry goes

A joint is two numbers in the element's own coordinates, and so are the samples past a cut
end. Moving an element, or turning it by its handle, changes neither its points nor its
box, and carries them for free. Everything else that rewrites the points or the box takes
them along by **the rule it moves every other point by** (`scene/rig.rs` › `Places`,
`carry_places`):

| what is done                                                            | what the joint does                                                                                                                                                          | where                                               |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| one element resized by a handle, or sized by number                     | a path's joint is scaled as its points are, from its first point; a shape's keeps its share of the box. Dragged through the far side, it comes out mirrored with the element | `pointer_move.rs` › `carry_resized`                 |
| a selection resized                                                     | scaled about the corner that holds still, with the rest; through that corner, mirrored                                                                                       | `group_transform.rs` › `resize_group`, `map_points` |
| a selection turned                                                      | a shape's joint goes with its angle; a stroke's, whose turn is written into its points, is turned with them                                                                  | `group_transform.rs` › `rotate_group`, `map_points` |
| flipped                                                                 | mirrored across the same line — which for a box, whose inside is not mirrored, is the other side of the box                                                                  | `edit/flip.rs` › `flip_one`                         |
| one point of a line moved, added or deleted                             | **stays where it is on the board.** A line's origin is its first point and moves when that does; the joint's numbers are re-based so the joint does not                      | `selection/linear.rs` › `normalise_points`          |
| a line rebuilt from where its points are (an arrow following its shape) | stays where it is on the board                                                                                                                                               | `selection/linear.rs` › `from_world_points`         |
| cut by the eraser, or at a joint                                        | every piece has the joint where it was on the board, in its own new coordinates; samples past a cut stay with the end they are past, and an end the eraser made has none     | `shape_path.rs` › `settle_places`                   |
| read at another scale (`DrawElement::scaled`)                           | scaled, as every length is                                                                                                                                                   | `scene/element.rs`                                  |

Every drag is measured from where it began, never from the last move: the joint as it was
at the press is kept with the points (`GroupOrigin.places`, `Interaction::Resize ›
origin_places`), so a drag of twenty moves scales it once.

**What it does is turned over with it.** A joint is a place; an act has a hand — a turn
is one way round, a shift is to one side. When a thing is mirrored its acts are mirrored
with it, in the same step (`scene/rig.rs` › `acts_turned_over`, `Places::turned_over`):

| what is done                                      | what its acts do                                                                                                  |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| flipped side to side (or top to bottom)           | every `turn` is the other way round; `dx` (or `dy`) is the other way                                              |
| one thing dragged through its far side            | the same, along the thing's **own** axes: a box standing on end, mirrored along its length, has its `dy` reversed |
| a selection dragged through the corner that holds | the same, on the board's axes                                                                                     |
| over both ways at once                            | that is half a turn: `turn` stands, `dx` and `dy` are both reversed                                               |

So a figure duplicated and flipped to face the first does the mirror image of what the
first does. Before, the joint was mirrored and the pose was not: the raised arm of a
flipped figure went into the ground. The acts as they were at the press are kept with the
places for the same reason the joint is — mirrored from the move before, a drag of an odd
number of moves would have left them as they were. How long, how big, seen or not and
when are no direction and are not touched; nor is a **motion** ("Known limits").

### A cut does not show

A freehand stroke's ink is not a line of one width. It is an outline, as wide at each
sample as the pen was slow there and leaning the way the line was going, both worked out
from the samples either side (`freehand.rs`). Cut in two, each piece used to start over at
the cut — its first sample has no speed, so it was as wide as the pen ever is, and its
last was drawn to a point — and the two met at a step: a nick a pixel or two wide on a
line two thick, a plain step on one four thick with its samples far apart.

A stroke's width is worked out from its samples (`radius_at(speed)`), so a piece cannot be
told how wide it was: it has to be shown the samples. Each piece **keeps the samples that
were past the cut**, two an end (`cut.before`, `cut.after`), and its ink is made as the
whole stroke's was (`freehand.rs` › `stroke_outline_cut`):

- its two sides are laid from the samples of the stroke as it was drawn — the piece's own
  less the point the cut made, with the kept ones in their places — so every sample has
  the direction and the width it had;
- the outline stops at the cut, at the place on each side of the line that far along the
  step the cut is in. Both pieces work out the same two places;
- the end is closed by a **half turn** round the cut, as wide as the line is there. At
  rest it lies inside the other piece's ink; bent at the joint, the two are a round elbow.

**A stroke that carries its own width** (`pressures`, `docs/reference/drawing.md`) is cut
the same way, and keeps one thing more: how hard the pen pressed at each of the samples
past the cut (`cut.beforePressures`, `cut.afterPressures`, one for each sample). Its width
at the cut is the width that far between the two samples the cut fell between, and one of
those is past the cut; without its pressure each piece would be a little too wide or too
narrow there (`ci_freehand_pressure.rs` › `a_cut_stroke_is_as_wide_at_the_cut_as_it_was`).
The end of a piece no cut made keeps the round end the pen made.

A piece cut again keeps what it had at its other end, and a cut on a sample has that
sample on both sides. The samples go where the piece goes ("The joint goes where the
geometry goes"), turn with a stroke that bends (`Cut::carried`), and are part of what the
painter's path cache is keyed on (`path_data.rs` › `freehand_key_cut`). An SVG export
draws a stroke as one round-ended line of one width and never showed a cut.

How close: `ci_rig.rs` holds the two pieces' ink to the stroke's within **0.05 units**
about the cut for a stroke drawn by hand (0.014 measured), and 0.1 for one written with
its samples 13 apart round a curve (0.04); without the kept samples the same measure is
0.6 to 1.7. `e2e/rig.spec.ts` compares the canvas before and after, column by column for
20 pixels either side of the cut: no column holds three tenths more or less ink (a fifth
measured; seven tenths on a build that keeps nothing). What is left is under "Known
limits".

Lines — sketchy or clean — are drawn at one width and never showed a cut; they keep
nothing. The eraser's pieces end where the eraser went, which is an end one can see and is
meant to be: they are not changed, beyond keeping what a joint's cut had given them at
their other end.

### The rest

| call                                                                      | what                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cutJointAt(sx, sy)` → `boolean`                                          | "The next joint along", above: a cut on the selected stroke's line, or nothing                                                                                                                                                                                                                                                                                         |
| `clearJoint()`                                                            | takes the joint off the selection. What was pinned to it stays pinned                                                                                                                                                                                                                                                                                                  |
| `pinToAt(sx, sy)` → `boolean`                                             | pins the selection to the topmost eligible thing under the point (step 2's rules), leaving its joint where it is; one with no joint is first given one there. `false`, nothing changed, when nothing there can carry it                                                                                                                                                |
| `unpin()`                                                                 | the joint stays, pinned to nothing and trailing nothing                                                                                                                                                                                                                                                                                                                |
| `setLoose(ms \| null)`                                                    | how long it trails behind; only for what is pinned                                                                                                                                                                                                                                                                                                                     |
| `addAct()` → `index \| null`                                              | adds an act 600 ms after the last one is done (or at 0), with nothing set. `null` at eight                                                                                                                                                                                                                                                                             |
| `setAct(index, patch)` → `index \| null`                                  | each field of `patch` (`at`, `over`, `turn`, `dx`, `dy`, `scale`, `seen`, `bounce`) is one thing to set; values are held in range, the list is put in order again, and the answer is where the act is now                                                                                                                                                              |
| `removeAct(index)`, `clearActs()`                                         | one, or all of them                                                                                                                                                                                                                                                                                                                                                    |
| `setActsEvery(ms \| null)`                                                | 200 … 660,000; only for what has an act                                                                                                                                                                                                                                                                                                                                |
| `aimActAt(index, sx, sy)` → `boolean`                                     | sets the act's `turn` so the selection points at the place, about its pivot **as it is at that act**: what it is pinned to is where its own acts have it when this one is done, so a forearm is aimed from where the raised arm has put it                                                                                                                             |
| `reachActAt(index, sx, sy)` → `boolean`                                   | "Reaching": sets the `turn` of the act **and** of the act at the same `at` on what it is pinned to — made there, with the same `over`, when it has none. `false`, nothing changed, unless it is pinned to a thing with a joint (`canReach`)                                                                                                                            |
| `moveActTo(index, sx, sy)` → `boolean`                                    | "Moved by pointing": sets the act's `dx` and `dy` so the selection's place — its joint, its middle, a whole group's one place — is on the point when that act is done. `false`, nothing changed, for a point that is not one and when nothing selected has an act there. Rust and the binding: `move_act_to_at`, `moveActToAt`                                         |
| `posedOutOfScene()` → `boolean`                                           | whether the pose being looked at shows **all** of the selection outside its scene, where the frame cuts it off and nothing of it is painted. What the board says after a "Move it to…" that landed there ("Picking a place on the board"); `false` with no pose on, in a show, and when anything selected is in no scene or still shows inside its own                 |
| `previewAct(index \| null, draft?)`                                       | "The preview", below                                                                                                                                                                                                                                                                                                                                                   |
| `setMotionAt(index, kind, speed, amount, together, offset, stiff, going)` | motion `index` of the selection, 0 to 2: `index` equal to how many it has adds one, a `null` kind takes that one away, a `null` anything else leaves it; `stiff: false` and `going: false` take each off. `setMotion` stays as it is, and keeps both                                                                                                                   |
| `setAnimation(motions \| null, acts \| null, actsEvery, loose?)`          | in one step, held to what each may be: what a preset writes. Each of `motions` and `acts` is **said or left** — `null` leaves that half as it is (`actsEvery` goes with the acts), `[]` takes it all away. `loose`, when given, is said of every selected thing that is pinned in the same step (0 for not at all) and left alone otherwise (`set_animation_trailing`) |

Each act edit applies to every selected element that has an act at that index, so a group's
members are set alike. `clearActs` is not in the design: it is the "remove all" a mixed
selection is offered.

### The preview

`previewAct(index)` shows, **at rest**, the selection and its whole rig as they are when act
`index` is done: every act up to that moment, no motion, no group's motion, no lag. "Its
whole rig" is what the selection is pinned to, all the way up, and everything pinned to
that, all the way down — a forearm previewed alone would otherwise float off an upper arm
drawn where it rests. The moment is the scene's own: each thing's acts are read at the time
since **its** arrival, from the scene's cues (`engine/rig.rs` › `pose_since`), counted
from the arrival of the last selected thing that has that act — so a whole group, whose
acts count from when the last of it arrived, is shown with its act done on every member.

**A thing in no scene is shown in its pose too.** It is never played, and the note at the
top of the section says so; but an act being set is looked at at rest, and there a thing
in no frame has been "there" from the start. Before, hovering an act, typing a Turn and
dragging its slider all left such a thing exactly as it was drawn, while the document
changed under it.

**A posed thing is clicked where it is shown.** While a pose is on, the engine's hit
test — a click, a hover's cursor, a right-click — asks each posed thing about the point
taken back through its pose, and a thing the pose hides is not there
(`engine/mod.rs` › `element_at`). A press on the board then lets the pose go
(`engine/pointer.rs` › `begin_pointer`), after it has been read. So after "Reach for…"
the raised hand is selected by clicking the raised hand; clicking it where it was drawn —
bare paper, as shown — used to be the only way, and a click on the hand as shown selected
nothing and shut the panel. **Clicked, and not carried off**: a drag from there moves
nothing ("The frame in a pose").

**Nothing pinned is left behind.** A pose is looked at at rest, where everything is on the
board, so a thing that has not arrived at that moment of its scene is carried all the
same, as it is drawn — its own acts have not begun — exactly as one coming in is in a show
(`scene/rig.rs` › `scene_pose`). A hand drawn half a second after the arm it is on is
shown on the end of that arm when the arm's first act is looked at, not where it lies.

It is `motions_now()` that carries the pose, the map the painter is already handed
(`PaintView::motion`), so nothing in the painter knows a preview from a show.

**The selection's frame is where the pose shows it, and no handle is taken there.** "On
the canvas", below: the frame goes with the thing, and while a pose moves anything
selected, no corner, no rotation handle, no point of a line, no corner's radius and no
arrow's label is offered to the cursor or to a press — neither where the thing is shown
nor where it rests. `moveActTo`, `aimActAt` and `reachActAt` are edits and end the preview
like any other; the panel asks for it again, which is what shows the new pose at once.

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
bends:     (boolean | "mixed" | null)[]   // bends[i]: what motion i does to the lines it can bend
motionGoing: boolean | null         // the first motion's `going`; null when they differ
scene:     string | null | "mixed"  // the frame all of it is in
canCut:    boolean                  // a click on its line would cut it
goingNowhere: boolean               // a motion of it waits to go, and nothing ever takes it anywhere
```

`bends` has one answer for each place a motion has in the selection — as long as the
longest list of motions selected, whether or not the lists are alike. `bends[i]` is asked
only of what motion `i` **can bend**: a swing or a flap of a thing's own, not its group's,
on a stroke, a line or an arrow of three points or more (`scene/motion.rs` › `bending`).
`true`: it bends them along their length. `false`: it was told to be stiff. `"mixed"`: they
differ. `null`: it can bend nothing selected, and there is no "Bends" row to offer — a bob,
a swing on a box, a swing on a line of two points, a group's swing. A box selected beside a
thigh does not make the answer mixed: it is not asked. A motion's own `stiff` and `going`
are in `motions`; `motionGoing` is the first motion's, for the one row a small screen has.

`to` is the live element it is pinned to and `null` for one that is deleted. `scene` is
the id of the live frame that holds **all** of the selection, `null` when none of it is in
a frame, and `"mixed"` when it is in more than one or only partly in one; a frame that is
deleted, or an id that names something that is no frame, is no scene. `canCut` is true of
exactly one open stroke or line — not a loop, not an arrow, no label, bound to nothing —
which is all `setJointAt` and `cutJointAt` ever cut (`engine/rig.rs` › `can_be_cut`).

`motions` is each motion **as it is stored**, with nothing the defaults already say
(`Motion::normalized`): a document written by something else may say a "no" out loud —
`stiff: false`, `going: false`, `together: false`, which the contract allows — and that
is the same motion as one that says nothing. Read as it lay, two legs that move alike were
`"mixed"`. The document itself is not rewritten by being read; the engine drops the "no"
the next time it writes that motion.

`goingNowhere` is true when anything selected has a motion that says `going` and no act
of its own, of anything it is pinned to, or of its group changes where it is — for a
motion its whole group moves by, none of any member's either (`scene/rig.rs` ›
`going_nowhere`). Asked of the drawing as it is, not of a moment.

## On the canvas: the ring and the line

For every selected element that has a joint the canvas shows

- a **ring** at the joint: 7 pixels in radius, 2 thick, in the theme's accent over a wider
  ring of the paper's colour so it shows on ink of any colour, with a dot at its middle;
- when it is pinned, a thin **dashed line** (4 on, 3 off) from the ring's edge to where the
  thing it is pinned to holds it — **that thing's own joint, or the middle of its box when
  it has none** — ending in a dot;
- and **the thing it is pinned to, traced along its own shape** in the same dashes
  (`engine/rig.rs` › `pinned_to`, `PaintView.pinned_to`; `wasm/paint.rs` ›
  `paint_pinned_to`): the ink of a stroke, the edge of a box. Where strokes cross — a sash
  over a shoulder, a necklace at a neck — the topmost thing under the joint is what it was
  pinned to, and a line to that thing's middle, two pixels long under the ring, did not say
  which. The trace does; "Attach it to…" is the repair once it is seen to be wrong. Nothing
  is traced that is itself selected (it is traced as selected already).

The engine works out where: `engine/rig.rs` › `joint_marks` hands the painter the two
places of each mark **in the world** (`PaintView.joint_marks`, a `JointMark { at, to }`),
and `wasm/paint.rs` › `paint_joint_marks` converts them to the screen and strokes. The web
app positions nothing.

- **Screen-constant.** The sizes are pixels and the camera's scale is never in the
  transform: the ring is as big at 10% as at 3000%. Both themes: `theme.accent` and
  `theme.background`, as the point handles use.
- **In the pose.** While an act is previewed the places are put through what the preview
  moves (`motions_now()[id].matrix`): the ring is on the joint as it is shown, and the
  line's far end on the parent as it is posed. The selection's frame goes there too — "The
  frame in a pose", below.
- **Never in a show, never in an export.** `joint_marks` and `pinned_to` are empty while a
  scene is played — the selection may stand, a show has no editor over it — and an
  export's view never has them: it starts from a view with no editor chrome in it
  (`frame.rs` › `empty_view`). A video is copied off the board's canvas while it plays, so
  it has none either. **Nor is the selection itself drawn in a show**: no frame, no
  handles, no trace of each selected thing (`frame.rs` › `paint_view`). "Play this scene"
  is only offered with a selection, and with a figure selected every stroke of it was
  traced in the accent where it rests — a second figure standing over the one moving.
- **One mark for one place.** A whole group given one joint shows one ring.
- A pin to something deleted is drawn as no line; the joint is still ringed.
- Painted last, over the frame and its handles, and **also on a line of two points**,
  which has no frame: the overlay returns early for one, and the marks are painted before
  it does. Nothing new is counted in `overlay_is_empty` (`render/scroll.rs`): a mark exists
  only with a selection, which is counted already.
- The dash, the width and the stroke colour are put back as they were found; the dash
  through `set_dash_cached`, whose cache the next element reads.

No oracle. The ring follows the line editor's point handles (`paint_linear_handles`) for
how chrome is drawn, and is two pixels wider than one so a joint on the end of a line is a
ring round the handle.

### The frame in a pose

While an act is looked at and its pose shows anything selected somewhere other than where
it rests — moved, turned, sized or hidden (`engine/rig.rs` › `selection_posed`):

- **The frame is drawn where the thing is shown.** One thing: its own box, padded, turned
  and sized as the pose has it. Several: each traced along its own shape where it is
  shown, and the dotted box round all of them as shown. A line edited by its points, which
  has no frame at rest, is traced where it is shown. What the pose hides has neither. The
  engine works out the four corners in the world (`posed_selection` →
  `PaintView.posed`, a `PosedSelection { frame, several }`), from each thing **as an
  element where the pose has it** (`scene/rig.rs` › `shown_as`: a pose is a turn, one size
  both ways and a shift, so a posed thing is an element again), with the same functions
  that frame it at rest. `wasm/paint.rs` › `paint_posed_selection` converts and strokes.
- **No handle is drawn, and none can be taken** — not where the thing is shown, and not
  where it rests. Both, and why: a press on the board lets the pose go
  (`pointer.rs` › `begin_pointer`), so the thing is back where it rests before the first
  move of the drag. A handle taken where the thing is **shown** would be dragging a thing
  that is no longer under the pointer; one taken where it **rests** is a handle on bare
  paper that nobody can see. And the painter draws only what can be taken
  (`PaintView.handle_layout`). So `begin_select` and `hover_cursor` offer none while
  `selection_posed()`, and `PaintView.linear_handles` and `radius_handles` are empty.
  This is the answer for one thing and for several alike: the design allowed "drawn where
  shown, with handles" or "not drawn"; a frame with no handles is what is true of both.
- **Nothing is picked up from where it is not.** A press on a thing where the pose shows
  it, or inside the selection's frame as shown (`pointer_is_inside_selection` asks each
  thing as shown — for one thing, of the point taken back through the turn of its frame),
  is a **click and no more** (`pointer.rs` › `begin_press`): it selects what it landed
  on, or lets go of the selection inside whose frame it landed, exactly as a click at
  rest does — and a drag from it moves nothing. The cursor there is not the one that
  says "carry me". It is the rule the handles have, for the same reason: the press lets
  the pose go, so the thing is back where it rests before the first move of the drag.
  Picked up there — as it first was — a figure pressed where "Move it to…" had just
  shown it jumped back to where it was drawn and was dragged from there, 340 pixels from
  the hand, its rest place moved and its act untouched. The pose gone, the thing is where
  it is, and is picked up as ever. Inside its frame at rest is bare paper.
- **A pose that leaves all of the selection as it is drawn changes none of this** — an act
  with nothing set, or one that moves only something else of the rig: the frame and its
  handles are where the thing is, and work.
- Never in a show and never in an export (`empty_view`, which an export starts from, has none).

## The panel

Everything above has a row in the Animate section of the desktop panel
(`apps/web/src/lib/draw-chrome/AnimateRows.svelte`, mounted by `DrawInspector.svelte`), for
any selection that can enter. Top to bottom:

| row                                                               | what it shows                                                                                                                                                                                                                                                         | what it writes                                                                      |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| a note, when not in one scene                                     | "Only things in a scene are animated. Put a frame around it." for a thing in no frame, "These are not all in one scene…" for a selection in more than one. The rows stay: it keeps what it is given                                                                   | nothing                                                                             |
| **Ready-made**                                                    | thirteen buttons ("Presets", below), and under them, when a leg's motion is on several things at once, a line that says each of them swings by itself                                                                                                                 | `setAnimation(motions, acts, actsEvery, loose)`, one step                           |
| **How it appears**, **Start**, **Speed**, **How long it stays**   | as before (`docs/reference/playback.md`)                                                                                                                                                                                                                              | `setEntrance`                                                                       |
| **Where it turns**                                                | no joint: **Choose it**. With one: "It turns about its own point, attached to the ‹kind› under it.", **Move it**, **Remove**, **Attach it to…**, **Detach** if pinned, and **Add another along it…** when it can be cut                                               | a click on the board (`setJointAt`, `cutJointAt`, `pinToAt`), `clearJoint`, `unpin` |
| **Trails behind**, when pinned                                    | Not at all / A little / A lot                                                                                                                                                                                                                                         | `setLoose(0 \| 120 \| 260)`                                                         |
| **How it moves**, **How it also moves**, **A third way it moves** | the kinds, **Speed**, **Amount** (not for a blink), **Bends** where the engine says that motion has a line to bend, "The whole group moves as one" for a whole group, "On the other beat", "Only while it is going somewhere", and **Remove** on the second and third | `setMotionAt(index, …)`; the first row's Stays still is `setMotion(null)`           |
| **+ It also…**                                                    | opens a row of kinds with none pressed; nothing is written until one is picked ("Not after all" closes it). Offered while it moves in fewer than three ways                                                                                                           | `setMotionAt(count, kind)`                                                          |
| **At a moment**                                                   | the acts, which the panel calls gestures, in order ("Acts in the panel", below), **+ Add a gesture**, and "Again and again, every ‹n› s"                                                                                                                              | `addAct`, `setAct`, `removeAct`, `setActsEvery`                                     |
| **Play this scene**, when in one                                  | plays that one scene where it stands; it reads **Stop** while it does                                                                                                                                                                                                 | nothing: a show is a way of looking                                                 |

Every row reads `selectionStyle().enter` and nothing else, once per `styleRevision`, so it
follows undo, redo and a peer's edit; every write is one engine call and one step. What a
row says and what a field reads — seconds for milliseconds, per cent for a scale, "A
little" for 120 — are pure functions in `animateRows.ts`, each a line of
`animateRows.test.ts`. No row works out a place, an angle or a time.

**What each is called is in `animateWords.ts`**, English and French side by side
(`playback.md`). The words of the page and those of this document differ on purpose: a
_joint_ is "where it turns", to _pin_ is to "attach", an _act_ is a "gesture", a _preset_ is
"ready-made". The first are what a person reads; the second are the fields and the calls.

**The line under "Where it turns" says what a click will do** (`animateRows.ts` ›
`jointHint`), and speaks of a cut only where there can be one (`enter.canCut`): "Click
where it turns: a shoulder, a hip, a hinge." for a box, a loop or several things, with
"Click on its line to cut it there." after it for one open stroke or line. Once that
stroke has a joint, "Move it" is what the first button says and nothing on it
suggests an elbow: so **Add another along it…** is there, with "Another along its line
cuts it there — an elbow, a knee — and the far piece is attached to this one." under it.

**One motion's row never undoes another's.** `setMotion` replaces the whole list with one
motion; the rows go through `setMotionAt`, which touches the one it names. The first row's
**Stays still** is the exception, and means it: standing still is the absence of every motion.

**Bends: Along its length | Not at all.** A swing or a flap bends a drawn line along its
length — a tail, a scarf — unless it is told to turn it as one stiff piece, which is a
thigh (`motion.md` › "A limb that does not bend"). The row is there for motion `i` exactly
when `enter.bends[i]` is not `null`, and what is pressed is that answer: `true` is "Along
its length", `false` "Not at all", `"mixed"` nothing (`animateRows.ts` › `bendsRow`). The
web app counts no points and reads no kind for it: a bob, a swing on a box and a swing on
a line of two points have no row because the engine said so. A pick writes `stiff`, the
seventh argument of `setMotionAt` — `false` for "Along its length", which takes it off;
`null` would leave it. `stiff` stays stored through a change of kind that has nothing to
bend, so Swings → Bobs → Swings reads "Not at all" again.

**"Only while it is going somewhere"** is a box on every motion's row, the second's and the
third's their own: `going`, the eighth argument (`motion.md` › "Only while it is going
somewhere"). Ticked, the motion keeps its beat and reaches nothing until an act moves the
thing, what it is pinned to, or its group. The three boxes of a motion stand together,
six pixels apart, under its rows.

**A motion that waits to go and never will says so.** Under the boxes of a motion whose
box is ticked, when the engine says nothing ever takes the thing anywhere
(`enter.goingNowhere`, `scene/rig.rs` › `going_nowhere`: no act of its own, of anything it
is pinned to or of its group changes where it is): "It moves only while something takes
it somewhere. To send it: + Add a gesture, then Move it to…" (`animateWords.ts` ›
`goingNowhere`, `role="note"`). A leg given
Walks beside a body it was never pinned to, or on a body with no act yet, stood still for
the whole of its scene and nothing said why. It is gone the moment the body is sent
somewhere, and back if the leg is unpinned.

**A motion's row pressed while the scene plays is seen in the show.** How a thing keeps
moving is only ever seen while its scene is played, and the engine writes nothing to a
scene being played — so a pick used to end the show, and comparing "Along its length"
with "Not at all" meant pick, Play, and wait through the drawing-in, each time. Every
write of a motion's row — its kind, Speed, Amount, Bends, its boxes, Remove, "+ It also…" —
now goes through with `playOn` (`AnimateRows.svelte` › `moves`, `DrawSurface.svelte` ›
`runOnEngine`): the show steps aside for the write and plays on from the moment it was
at, with the change in it (`scenePlayer.ts` › `aside`). **And the scene is held again from
the start of its hold**, so what was picked has as long to be looked at as the scene
stays, however late the pick came, and one pick after another keeps it up; what happens
once in the scene happens again with it. Any other row — how it appears, a joint, an act, a preset —
ends the show first, as before. With nothing playing a pick shows nothing on the board:
press Play this scene, and pick while it plays.

**A selection whose things differ** shows what is true of all of it and no more. Each of
`joint`, `acts`, `actsEvery` and `motions` can be `"mixed"`:

- joint: "These do not all turn about one point." Choose, Remove, Attach and Detach stay — each means
  the same for every one of them.
- motions: one row of kinds with nothing pressed (or the kind they share), and a pick in it
  says what **all** of them do now (`setMotion`, as before). Speed, Amount, Bends, "as one"
  and "Only while it is going somewhere" only when the first kind is shared, set on that
  first motion alone. Bends has nothing pressed when the lines differ
  (`bends[0] === "mixed"`), and the going box is neither ticked nor clear when the things
  differ (`motionGoing === null`); a pick or a tick says it for all of them. No second
  row, no "+ It also…", no "On the other beat".
- acts: "These do not all do the same.", **+ Add a gesture** (each gets its own) and
  **Remove all** (`clearActs`). No list: an index would name a different act in each.

### Picking a place on the board

**Choose it**, **Move it**, **Add another along it…**, **Attach it to…**,
**Point it at…**, **Move it to…** and **Reach for…** ask for a click on the board. The button stays
pressed, the cursor over the board is a crosshair, and a bar under the tool bar says what
the click is for (`PickHint.svelte`, `role="status"`):

| button                                   | the bar                                                                                                                                                                  | the click calls           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| Choose it / Move it                      | "Click where it turns — Esc to cancel"                                                                                                                                   | `setJointAt(x, y)`        |
| …and every click after, along the stroke | after a joint on its end, "It turns at that end. Click the next place it turns — Esc to finish"; after a cut, "Cut there. Click the next place it turns — Esc to finish" | `cutJointAt(x, y)`        |
| Add another along it…                    | "Click on its line, where it turns next — Esc to cancel"                                                                                                                 | `cutJointAt(x, y)`        |
| Attach it to…                            | "Click what to attach it to — Esc to cancel"                                                                                                                             | `pinToAt(x, y)`           |
| Point it at…                             | "Click where it points — Esc to cancel"                                                                                                                                  | `aimActAt(index, x, y)`   |
| Move it to…                              | "Click where it goes — Esc to cancel"                                                                                                                                    | `moveActTo(index, x, y)`  |
| Reach for…                               | "Click what it reaches for — Esc to cancel"                                                                                                                              | `reachActAt(index, x, y)` |

`x, y` are the pointer's own canvas pixels, as the host's pointer callback hands them; the
engine says where that is on the board and what is there. **Whose click it is** is a pure
state machine, `canvasPick.ts`, that `DrawSurface.svelte` holds one state of and asks at
each seam (`canvasPick.test.ts`):

- **The press is claimed** — `handleCanvasPointerDown` returns `true`, so the engine never
  hears of it: it selects nothing, draws nothing, drags nothing. Only the primary button:
  the wheel still pans, and a pen's eraser button is not stranded.
- **The click is the release**, where the pointer is let go — pressed in one place and let
  go in another, the joint is at the other. A release the canvas never saw is no click.
- **A joint on a stroke keeps it going, along the stroke.** `setJointAt` answers `"end"`
  when the joint landed on an end of a stroke that can be cut, and `"cut"` when the click
  cut one — the far piece is then selected. From there the picking is **along** it
  (`Picking` `"along"`): each click is `cutJointAt`, so shoulder, elbow, wrist are three
  clicks, and "Add another along it…" is pressed for as long as it lasts. A `"set"` — a
  joint off the stroke, or on a thing that is never cut — is the last click, as before.
- **A click along it that cuts nothing is the last, and changes nothing.** Not the joint
  just placed, not what it is pinned to, not the selection: it is how a person says they
  are done, and no notice is shown for it. Only "Add another along it…" pressed and then
  missed says so: "That is not on its line, away from both ends: nothing was cut."
- **It ends with nothing done** on Escape, a second press of the button, a right-click, or
  the selection changing by anyone's hand but the engine's own as it cuts. A pinch or a
  long press drops the selection and puts it back, which is two events and no change: the
  ids are compared, and the press they interrupt is dropped.
- **Escape** is taken on the chrome's capture phase, ahead of the engine, whose own Escape
  clears the selection (`docs/reference/shortcuts.md`). The focus goes back to the button
  that started it when the keyboard started it; a press of the mouse on a panel button
  never took the focus off the board, so there is nothing to hand back.
- **A right-click** is stopped on the canvas host's capture phase: no menu opens and what
  it was on is not selected.
- **Two quick picked clicks are a double-click**, which the board answers by starting a
  text. One that comes while picking, or within half a second of a picked click, is
  stopped before the canvas hears it.
- A click the engine could do nothing with says so in a notice: "There is nothing there
  to attach it to.", "It cannot be moved there."
- **A move that put all of it outside its scene says so**: "It goes outside its scene
  there, where it is not seen." (`canvasPick.ts` › `pickWarning`, asked of the engine's
  `posedOutOfScene()` once the pose is shown again). It is written all the same — a thing
  may well leave its scene; that is how it walks off — but a frame cuts off what it holds,
  so the selection's frame is then drawn round nothing, below or beside the scene, and
  nothing else said why. Half out is seen, and says nothing.
- **A picking that is an act's shows that act's pose**: "Point it at…", "Move it to…" and
  "Reach for…" (`canvasPick.ts` › `pickPose`, anything that names an `act`). The pose is
  held while the click is waited for, with the pointer off the rows, and after it.

### Acts in the panel

One line an act — "After 1.2 s: turns 40°", or "as it was drawn" for an act with nothing
set — and **one open at a time**: eight acts unfolded would be eight screens of a panel
that is 216 pixels wide at its narrowest. The open one has

| control                           | writes (`setAct(index, …)`)                                                     |
| --------------------------------- | ------------------------------------------------------------------------------- |
| **After** ‹s›, **over** ‹s›       | `at`, `over`, in milliseconds                                                   |
| **Turn** ‹°› and a slider         | `turn`. The number is taken as typed (720 is two turns); the slider is ±180     |
| **Move** ‹across› ‹down›          | `dx`, `dy`. Shown to the hundredth (`shownMove`): a pointing is no round number |
| **Size** ‹%›                      | `scale`                                                                         |
| Shown / Hidden                    | `seen`                                                                          |
| "With a bounce"                   | `bounce`                                                                        |
| **Point it at…**, **Move it to…** | a click on the board: the turn, or the `dx` and `dy`, that put it there         |
| **Reach for…**                    | a click on the board. Only when the facts say `canReach`                        |
| **Remove**                        | `removeAct(index)`                                                              |

- **The act looked at is on the board.** The pointer over an act, or the focus in it, shows
  the pose (`previewAct(index)`); the pointer leaving the list, or the focus leaving it
  with the pointer elsewhere, puts the picture back. A slider being dragged, and a number
  being typed into Turn, Move or Size, shows the value tried as a **draft**
  (`previewAct(index, { turn })`) and writes once, on release or Enter — a drag is one
  step of undo.
- **Every edit ends a pose in the engine**, so the surface shows it again each time the
  panel is read back, for as long as the selection has that act (`animateRows.ts` ›
  `keptPose`). That is also why an arm just pointed stays where it points, and a body just
  moved is seen where it went, in its frame ("The frame in a pose"): the pose is held
  through "Point it at…", "Move it to…" and "Reach for…", and after, until the next press
  on the board — which is read **in the pose** before the pose is let go ("The preview"): the
  hand of the raised arm is clicked where it is seen.
- **"Move it to…" writes the two numbers above it.** The click is handed to the engine as
  the pointer's own pixels (`moveActTo`), which works out the `dx` and `dy` that put the
  thing's place — its joint, or its middle; a whole group's one place — on the click as it
  is when that act is done ("Moved by pointing"). One step. The Move fields then read
  them, where they can be typed over; the act's one line says "moves".
- **An act moved in time moves in the list**, and `setAct` says where to: the open rows
  and the pose go with it, and the focus too when it was in the After field.
- **At eight** "+ Add a gesture" is disabled and the line under it says why.
- "Again and again, every" is ticked with a time a breath after the last act is done, no
  sooner than two seconds and no later than the row's longest, which is the engine's
  (`everyDefault`).

### Presets

`animatePresets.ts`: data, and one call. A preset writes rows and nothing else, so the
rows under it then show all of it and any of it can be changed. `animatePresets.test.ts`
holds each to the contract's schema.

**A preset writes the half it is about.** A thing has what it keeps doing (its motions)
and what it does once (its acts). A way of moving says the motions and leaves the acts —
so a leg told **Walks** keeps the act that takes it somewhere;
Nods and Appears later say the acts and leave the motions; only Waves hello, which is both,
and Stays still, which is neither, replace both. An empty cell below is a half **left as it
is**, not one taken away. (Every preset used to replace both: Wags pressed on an arm that
had just been pointed took the pointing away, with nothing said.)

| ready-made       | motions                | acts                                                | every | trails |
| ---------------- | ---------------------- | --------------------------------------------------- | ----- | ------ |
| Waves hello      | swing, fast, small     | at 0: turn −70                                      |       |        |
| Nods             | left                   | at 0 over 0.3 s: turn 12; at 0.5 s over 0.3 s: back | 2.4 s |        |
| Steps            | swing, stiff           | left                                                |       |        |
| Steps, other leg | the same, `offset` 0.5 | left                                                |       |        |
| Walks            | swing, stiff, going    | left                                                |       |        |
| Walks, other leg | the same, `offset` 0.5 | left                                                |       |        |
| Sways            | sway                   | left                                                |       |        |
| Breathes         | pulse, slow, small     | left                                                |       |        |
| Wags             | swing, fast, small     | left                                                |       | 120 ms |
| Talks            | talk                   | left                                                |       |        |
| Blinks           | blink                  | left                                                |       |        |
| Appears later    | left                   | at 0: hidden; at 1.5 s: shown, both at once         |       |        |
| Stays still      | none                   | none                                                |       | 0      |

The first one is **Waves hello**, and a line that waves **Ripples**: one word in two rows
of one section says one thing. A preset that shares a word with a kind of motion is that
motion and nothing else (`animatePresets.test.ts`) — Sways, Talks, Blinks.

**The four leg presets are stiff**, because a leg is: a swing that bent a drawn leg along
its length was a rope. On a line the Bends row under them then reads "Not at all"; on a
box or a line of two points there is nothing to bend and no row, and `stiff` is stored
and does nothing — the one thing a preset writes that a row may not show, and it shows
the moment the thing is a line that could bend. **Walks** is Steps that waits: `going`, so
the box "Only while it is going somewhere" is ticked, and the leg stands until an act
moves the thing, what it is pinned to, or its group ("Move it to…" on the body).

**A leg's preset is one leg's.** Pressed on a whole figure — a group, or a body and its
legs selected together — Walks gave every one of them the same stiff swing: the body
rocked with the legs, each about its own hinge and all on one beat, and nothing said the
preset was meant for a leg. Under the presets the panel now says so whenever a swing or a
flap told to be stiff, of a thing's own, is on more than one thing at once: "Each of these
now swings by itself. Steps and Walks are for one leg: select one leg alone, then the other
for “other leg”." (`animateRows.ts` › `limbNote`, `role="note"`;
"more than one" is the selection's own count.) The preset still writes what it writes: it
cannot know which of them is a leg.

**A leg and the other leg stay on one line of the row** (`animatePresets.ts` ›
`presetGroups`, a preset named `‹id›-other` after the one before it). Thirteen buttons in
a row that wraps ended a line on "Steps", and began the next with "Steps, other leg" and
"Walks": the pairs read as three things. Each pair now wraps as one, which costs the
panel at its narrowest (216 pixels) a sixth line, and the sheet of a phone 390 pixels wide none.

A turn is clockwise when positive, so a raised arm is −70 for the arm on the right of a
figure; the one on the left wants 70, which is what the Turn row is for. **Trails** is the
joint's `loose`, said in the same step for what is pinned and left alone when a preset
says nothing of it — the engine's `set_animation_trailing`, which `setAnimation`'s fourth
argument reaches.

### Play this scene

The first row of the section (`ScenePlayRow.svelte`, mounted above `AnimateRows.svelte` by
whoever draws the section; it was the last row, under every act, and a person looking for
it scrolled past seven). Beside it, a slider over the scene: one moment of it on the
board (`docs/reference/make-a-video.md` › "Play this scene, and a moment of it").

For a selection all in one frame (`enter.scene`): the existing player (`scenePlayer.ts`)
is given that one scene and plays it **where it stands** — no presenting, no camera, the
panel and the selection left as they were. The engine writes nothing to a scene being
played, so the show is let go by whatever a person does next: the button again (**Stop**),
Escape, a press on the board, a row of the panel (which is then written), another
selection — **but not by a motion's row**, which is written and seen in the show as it
plays on ("The panel"). While it plays nothing of the editor is over it — no selection frame, no
handles, no joint — and all of it is back when the show is let go. When the scene has
had its hold, the board is the drawing again — a presented
show keeps its last moment up until it is left (`docs/reference/playback.md` › "Playing");
one played from the panel is let go at its end, because the panel is what is being used.

### States, keys, themes

- Nothing selected, or frames alone: the section is not there (`can.animate`).
- Every control is a button, a checkbox, a number field or a range, in document order, so
  Tab reaches all of it; the focus is drawn by the chrome's own ring. The panel's buttons
  do not take the focus from a mouse press, as none of the panel's do.
- Nothing in the section eases or moves; under `prefers-reduced-motion` the buttons'
  hover transition is off too.
- Colours are the chrome's tokens (`board.css`), so both themes; a pressed picking button
  and the act shown on the board are in the accent.
- The panel is 264 pixels wide on a desktop and 216 on a tablet and a phone, at any width
  of window it is shown in. The bar is as wide
  as its words and never wider than the board less 24 pixels.
- The two buttons of **Bends** are each as wide as their words and share what is left:
  "Along its length" is twice "Not at all", and halves of the row left the one with no
  margin at all.

## By hand

Ten steps from a blank board to a figure that waves, steps and talks. Nothing here is
typed and no file is opened: a mouse, the tool bar and the Animate section of the panel.
`e2e/rigByHand.spec.ts` does **exactly these**, in this order, and then reads the board —
change the one and the other is wrong.

1. Pick **Frame** and drag a box on the board. That is the scene: only what is in a frame
   is ever played.
2. Pick **Draw**. Inside the frame, draw a body and a head: each a loop that ends where it
   began.
3. Draw the arm as **one stroke**, starting on the body and going out to where the hand is.
4. Draw two legs, each from the hip down, and a small loop on the head for a mouth.
5. Pick **Select** and click the arm. In the panel, under **Animate**, press
   **Choose it** under "Where it turns", and click the arm three times: where it leaves the body, in its middle, and
   nearer its end — shoulder, elbow, wrist. Then click on the paper (or press Esc) to be
   done. The arm is three pieces now, each pinned to the one before it and the first to
   the body, and it looks exactly as it did.
6. Click the middle piece, the forearm. Press **+ Add a gesture**, then **Reach for…**, and
   click beside the head. The whole arm bends to put the end of the forearm there, and the
   board shows it at once.
7. Click the last piece, the hand — **where it is now shown**, up beside the head — and
   press **Wags**, under Ready-made.
8. Click one leg and press **Steps**; click the other and press **Steps, other leg**.
9. Click the mouth and press **Talks**.
10. Press **Play this scene**, at the top of the section. The figure is drawn stroke by
    stroke; its arm comes up as soon as it is there, the hand wagging on the end of it;
    the legs step, one and then the other; the mouth talks. When the scene has had its
    hold, the board is the drawing again.

Every preset only wrote rows that are there to be read and changed — the hand's **How it
moves** row now says Swings, Fast, Small, and its **Trails behind** says A little — and the act the
reach made is two acts, one on the forearm and one on the upper arm, each with a **Turn**
that can be dragged while the arm is watched.

### A walk, by hand

Five steps to a figure that walks across its scene and stops. The third test of
`e2e/rigByHand.spec.ts` does **exactly these**, with a mouse; on a phone and a tablet they
are the same steps with a finger, the Animate sheet for the panel, **Done** for Esc and
the board panel's **Play** for the last.

1. Pick **Frame** and drag a box; pick **Draw** and, inside it, draw a body — a loop —
   and two legs, each a stroke from the body down (or from the foot up: it is the next
   step that says which end is the hip).
2. Pick **Select** and click a leg. Press **Choose it** and click the end of the leg
   that is on the body: its hip. The board asks for the next joint along it — a knee —
   and a leg here has none: press Esc, or click the paper. The row now reads "attached
   to the stroke under it", and the body is traced in dashes.
3. Press **Walks**, under Ready-made. Do the same for the other leg — its hip, then
   **Walks, other leg**. Under the presets each leg's **Bends** now reads "Not at all" and "Only while
   it is going somewhere" is ticked: a leg that stands until something takes it somewhere.
4. Click the body. Press **+ Add a gesture**; type **1.5** in After and **2** in over; press
   **Move it to…** and click where the figure is to go. It is shown there at once, in
   its frame, legs and all, and the body is still selected.
5. Press **Play this scene** — straight away, with the body still selected: it is the
   last row of the body's own section, and playing lets the pose go. The figure is
   drawn, stands a moment, walks to the click — its feet apart and together, one and then
   the other — and stands there as it was drawn. Then the board is the drawing again.

(Step 4 used to end "the next press on the board puts the picture back", and step 5 then
asked for a button that press had taken away: a press on the bare paper lets go of the
selection, and the Animate section — Play with it — is there only for a thing that is
selected. The pose needs no press to be let go; and after one, click the body again.)

What each of those is for:

- **The hip is what makes a leg the body's.** A joint clicked on the body pins the leg to
  it, and that is the whole of the walk: the body's act carries the leg, and "going
  somewhere" is asked of what a leg is pinned to (`motion.md` › "Only while it is going
  somewhere"). A leg with no joint swings where it was drawn while the body leaves.
  **Anything else that goes with the body is pinned the same way** — a head at its neck,
  a tail at its root — or it stays behind.
- **After 1.5 s** is so that the body sets off once the legs are drawn. An act counts from
  when its own thing arrived, the body is drawn first, and a body that leaves at 0 takes
  two half-drawn legs with it.
- **over 2 s** is the walk. A step is 0.45 s at the Normal speed, so two seconds is four of
  them; the 0.4 s an act takes when nobody says is one hurried half step.
- **The scene waits.** It is held until the act is done and a moment more, however short
  its own hold: nothing has to be set on the frame for the walk to be seen
  (`docs/reference/playback.md` › "Playing").

What is not in the five steps and is one press each: **Amount: Big** on both legs for a
stride (the story's Mia has it), **Bobs** on the body with "Only while it is going
somewhere" for the bounce of a walk, and a second act with **Move it to…** to come back.

**What goes wrong, and what is done about it.** Each of these stopped the first person to
follow the steps who had not built them.

| a person…                                                                        | and then                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| clicks the **shoulder first**, as the hint says: "a shoulder, a hip, a hinge"    | the joint is on the end of the stroke and the board goes on asking: "It turns at that end. Click the next place it turns". It used to end there, with a row that said "Move the joint" and nothing about an elbow            |
| is done, and **clicks away** instead of pressing Esc                             | nothing happens. It used to be one more joint: the wrist went to wherever the click landed and was pinned to what was there                                                                                                  |
| comes back for an elbow **later**                                                | **Add another along it…** is in the row of any stroke that has a joint and can still be cut                                                                                                                                  |
| looks at the upper arm's act and sees the **hand left behind**                   | fixed: a pose carries everything pinned, whenever it arrives ("The preview")                                                                                                                                                 |
| presses Play and sees the **forearm drawn where the arm was**, then jump onto it | fixed: what is coming in goes with what it is pinned to ("Coming in")                                                                                                                                                        |
| presses the preset **Wave** and the motion **Wave** and gets two things          | the first is **Waves hello**, the second **Ripples**                                                                                                                                                                         |
| clicks a thing and **draws a dot** on it                                         | after a stroke the tool is still Draw: pick Select first (step 5). Not changed: it is how the pen works everywhere                                                                                                           |
| draws a leg **from the foot up** and it swings from the foot                     | a stroke with no joint swings about where the pen first touched down. **Choose it**, on the hip and click away                                                                                                               |
| raises the **left** arm with Waves hello and it goes down                        | a turn is clockwise when positive, whichever side of the figure it is on: its Turn wants 70 and not −70                                                                                                                      |
| cannot find **Play this scene**                                                  | fixed: it is the first row of the section, with a slider over the scene beside it (`make-a-video.md`)                                                                                                                        |
| clicks the **raised hand** after "Reach for…" and the panel shuts                | fixed: a posed thing is clicked where it is shown ("The preview"). The click used to land on bare paper, because the hand was hit-tested where it was drawn                                                                  |
| starts the arm **well inside** a hand-drawn body and clicks where it leaves it   | fixed: the inside of a loop is the loop, coloured or not, so the piece left in the body is pinned to the body and the arm to that piece. It used to cut off a stub pinned to nothing, and the arm stayed when the body moved |
| puts the **wrist in first** and the elbow after                                  | fixed: what was pinned past a cut goes to the far piece. The hand used to stay pinned to the upper arm                                                                                                                       |
| presses **Wags** on an arm that points, and the arm drops                        | fixed: a preset that is a way of moving leaves what the thing does once ("Presets")                                                                                                                                          |
| **flips** a copy of the figure to face the first, and its arm goes down          | fixed: what a thing does is mirrored with it ("The joint goes where the geometry goes")                                                                                                                                      |
| gives the **whole figure** an act and it comes apart                             | fixed: the same acts on every member of a group are the group's ("A whole group")                                                                                                                                            |
| sets an act on a thing **in no frame** and nothing on the board answers          | fixed: the pose is shown at rest whether or not the thing is in a scene. It is still never played until it is in one, which the note at the top of the section says                                                          |
| presses **Play this scene** with the figure selected and sees two figures        | fixed: a show has no selection drawn over it                                                                                                                                                                                 |
| cannot tell **which thing** a joint was pinned to where strokes cross            | the thing it is pinned to is traced in dashes while the pinned thing is selected ("On the canvas")                                                                                                                           |
| on a phone, taps **Draw** straight after dragging a frame and nothing happens    | fixed: the board cancels its own touch moves, so the browser has no fling for the tap to stop (`docs/reference/mobile.md` › "A tap straight after a drag")                                                                   |
| tells a body to walk for two seconds and **the scene ends** before it is there   | fixed: a scene is not over before what happens once in it has happened (`playback.md` › "Playing"). "Play this scene" and the camera used to leave after the 1.2 s a scene is held when nobody says                          |
| **zooms in** on where the figure is to arrive, and it arrives without its legs   | fixed: what is on screen is asked of where a thing is shown (`rendering.md` › "While a show is on"). By its box at rest, only what had been drawn inside the window was painted                                              |
| on a phone, sends a body across the scene and it is there **in a blink**         | fixed: an act's **over** is on a phone and a tablet too (`mobile.md` › "Animate and Scene"). There was no way to say how long, and 0.4 s is not a walk                                                                       |
| presses Play and the body **leaves while its legs are being drawn**              | an act counts from when its own thing arrived, and the body was drawn first: its After wants to be past the legs (step 4). Not changed: it is what lets an arm rise while the rest of a figure is still coming               |
| moves the body and the **head stays** where it was                               | the head was never pinned. **Choose it** (where it turns), at the neck: what is pinned goes with what it is pinned to, and nothing else does                                                                                 |
| gives a leg **Walks** and it never steps                                         | said under its box: "It moves only while something takes it somewhere…" — the leg has no hip on the body, or the body has no act that moves it ("The panel")                                                                 |
| selects the **whole figure** and presses Walks, and all of it rocks              | said under the presets: Steps and Walks are for one leg ("Presets"). Not changed: the preset cannot know which of them is a leg                                                                                              |
| clicks **outside the scene** with "Move it to…" and the figure is gone           | said in a notice: "It goes outside its scene there, where it is not seen." Written all the same: a thing may leave its scene                                                                                                 |
| **drags the figure** where "Move it to…" has just shown it                       | fixed: nothing is picked up from where it is not ("The frame in a pose"). It used to jump back to where it was drawn and be dragged from there                                                                               |
| presses the bare paper after step 4 and **Play this scene is gone**              | the section is the selected thing's: click the body again. The steps no longer ask for that press                                                                                                                            |
| picks **Bends** and sees nothing change                                          | a motion is seen while its scene is played: press Play this scene and pick while it plays — the show plays on with the change in it, and holds the scene again                                                               |

## What stands still is kept

While an act is looked at (`previewAct`) the rig in its pose is **live for the painter**,
exactly as what a played scene moves is: everything under the first posed thing is one
kept picture, everything over the last another, and a slider turned repaints the span
between them and neither layer. The pose is never a gesture — nobody else is sent it. The
whole of it, with what moves each key and what it costs, is
`docs/reference/rendering.md` › "While a show is on"; `e2e/showLayers.spec.ts` holds the
pose over one box and under another, one element painted for a value tried, and the board
put back exactly when the preview ends.

## In a story

"Mia & Pip go around the world" (`docs/reference/stories.md`) is rigged with these fields
and nothing else — what the panel's rows write, written by a script, down to the two
values a person picks and cannot type: a motion off the first beat is on **the other one**
(`offset` 0.5, "On the other beat"), and what trails behind trails **a little** (120 ms).
`apps/web/src/lib/stories/index.test.ts` holds every story to the rows' own constants
(`OTHER_BEAT`, `TRAIL_OPTIONS`); the story had ten eyes at 0.4 of a cycle and thirty
strokes trailing 140 ms, which the panel showed as neither choice. Its pen
(`e2e/stories/worldTour/pen.ts`) has `joint(element, at, to, loose)`, which takes a place in
the scene as a click does and writes it in the element's own coordinates, and
`acts(element, acts, every)`; `cast.ts` pins every part of the two figures to the part that
carries it. What that took is in `stories.md` › "What happens once", and is worth reading
before rigging anything by hand or by script:

- an act goes on **one** thing, and the rest are pinned — or on every member of a group
  alike, which makes it the group's ("A whole group"). Acts that differ from stroke to
  stroke of a drawn group each count from that stroke's own arrival;
- a thing that must act at a moment of something else has to **arrive before** it;
- a pose that is drawn cannot be come from: draw the thing at rest and let an act pose it;
- a face that changes is two drawings hidden in turn, the one that comes back overlapping
  the one that goes;
- a turn is clockwise as it is written: a script that draws a figure facing the other way
  says its turns the other way round. Flipping one on the board does that for you.

`e2e/stories/worldTour.spec.ts` holds the story to all of it on the canvas.

## Known limits

- **Where two cut pieces meet, an edge is a shade darker.** The two half turns lie on each
  other at rest, and a canvas darkens an antialiased edge it paints twice: for about the
  line's width at the cut, the edge pixels are up to a fifth of a pixel's ink darker — an
  eighth more ink in the one column the cut is in. Seen at 8× if looked for; not at 1×.
  Under an opacity below 100 the whole overlap is darker, as any two things lying on each
  other are.
- **A cut piece is simplified for the zoom from its own first point.** An outline is
  thinned to a third of a device pixel before it is smoothed (`render/path_data.rs`), and
  which points are kept depends on where the outline begins — so anywhere along a piece an
  edge can sit a third of a pixel from where the whole stroke's sat, and the faint point a
  stroke ends in can fade out a few pixels sooner or later. It is the change any stroke
  shows from one zoom level to the next, and is not at the cut.
- **Between two samples a piece's edge runs straight to the cut** where the whole stroke's
  curved: the outline is smoothed through its half-way points, and the two places a cut
  adds are gone straight through. Hundredths of a unit on a stroke drawn by hand; four
  hundredths with samples 13 apart round a curve 220 across.
- **A cut end's half turn is twelve straight steps**, never simplified away: at a zoom
  where a line is hundreds of pixels wide, a bent elbow is a polygon of twenty-four sides.
- **Near is 24 pixels, whatever is there.** A joint put between two things less than 48
  pixels apart, on neither, is pinned to the nearer; put somewhere crowded, to something a
  person may not have meant. "Attach it to…" is the repair.
- **A joint on a text does not follow the text's box as it is typed in.** Only a resize, a
  flip and a turn carry it.
- **Reaching solves turns only.** A `dx`, `dy` or `scale` on either of the two acts is left
  as it is and not allowed for, and the parent's own act is taken to be done when the
  child's is.
- **Two parts, no more.** A chain of three is not solved; Spine refuses it too.
- **An earlier scene's acts stand still.** A thing of a scene already told is where its
  last act left it; one whose acts start over is at the start of a cycle and does not go
  round.
- **A boiling line carries nothing.** What is pinned to a line that only boils stays put.
- **A pose is of the scene's own timing.** What it shows of each thing depends on when it
  arrives: one that arrives after the previewed moment is shown as it is drawn, carried by
  what it is pinned to, with none of its own acts.
- **A thing scratched in is uncovered where it is drawn, not where it is carried.** Every
  other entrance goes with what the thing is pinned to; the scribble's marks are laid
  across its box at rest (`wasm/paint.rs`, the scratch clip), so a thing that scratches in
  while what it is pinned to has already moved it is cut to the wrong place until it has
  arrived. Give what is pinned another entrance.
- **A posed thing has no handles.** Its frame is where it is shown, and nothing of it can
  be resized, turned or reshaped until the pose is let go — by a press on the board, which
  also picks it up ("The frame in a pose").
- **The frame round several posed things is the box round their boxes as shown**, by the
  same rule as at rest; it is not the box at rest put through the pose, which for a group
  that turns would be a turned box.
- **"Move it to…" places one point.** The thing's joint or middle lands on the click; where
  the rest of it lands is its turn's and its size's. And with several things selected that
  are not one group acting as one, only the first that nothing else selected carries is
  put on the point: the others keep their places beside it.
- **An act moved by pointing is solved at its own end**, with what it is pinned to where
  its acts have it then. An act of the parent that is still under way at that moment is
  read where it has got to, not where it will end.
- **A flip mirrors what a thing does once, not how it keeps moving.** A motion has no
  stored direction to reverse: a drift still goes to the right and a spin the same way
  round on a flipped thing. Swing, sway, flap and dance read their side from the drawing
  and come out mirrored of themselves.
- **An act's shift is on the board's axes.** Turning a thing by its handle does not turn
  its `dx`, `dy`: "moves 10 to the right" stays to the right. Only a mirror reverses it.
- **A group acts as one only when every member has the very same acts.** Change one
  member's, or leave one out, and each acts alone again, from its own arrival and about
  its own joint or middle ("A whole group").
- **Reaching and pointing a whole group** aim it about the group's one place; reaching is
  still two single parts, not two groups.
- **A click "where it leaves the body" on an arm begun inside the body cuts the arm
  there.** The piece left inside is pinned to the body and carries the rest, so it holds
  together; but it is a piece more than was meant. Start the arm on the body's line, or
  click the arm's own end.
- **A joint is placed with a pointer or a finger.** There is no way to say where from the
  keyboard; every other row of the section is reached and worked by Tab.
- **A phone and a tablet have these rows in a simpler form**, and place a joint by a tap:
  the first motion, an act's when, how long, turn and where it goes, no reaching and no
  acts that start over
  (`docs/reference/mobile.md` › "Animate and Scene"). Their sheet shuts for the tap, which
  is why the picking is held by `DrawSurface.svelte` and not by the rows.
- **An act's index is its place in time, not its name.** With two people setting the same
  thing's acts, a row can come to show another act when a peer's edit puts the list in a
  different order.
- **Tab out of an After field that moved its act lands on After again**, in the act's new
  place, not on the field after it.
- **A preview of an act that hides the thing shows nothing**, selection frame apart: that
  is what the act does.
- **"Play this scene" plays one scene from its start**: what an earlier scene would still
  be doing is not shown, and the camera is not sent to the frame.
- **An act says when it starts by a number somebody types.** It counts from when its own
  thing arrived, so a body drawn before its legs sets off before they are drawn unless
  its After is past them ("A walk, by hand"). Nothing says "once all of it is here" but
  a whole group given the same act, which counts from the last of it ("A whole group").
- **A walk's feet slide.** A leg that is going swings at its own pace and reach; an act
  eases in and out. Nothing fits the one to the other: at the act's quickest a foot that
  is down slips back.
- **A posed figure cannot be dragged to where it should go.** A press on it where its pose
  shows it is a click and no more ("The frame in a pose"); where it goes is said by "Move
  it to…" again, or typed. Dragging it there — the drag writing the act's Move — would be
  the natural gesture, and is not built ("Open questions").
- **A move typed off the scene is not announced.** "It goes outside its scene…" is said
  after a "Move it to…" click; numbers typed into Move that take the thing out of its
  scene show the same empty frame and say nothing.
- **Pointing several things, one of which carries another, turns each by the same
  amount.** "Point it at…" writes its turn on every selected thing with that act, the
  carried ones too — a thigh and its shin both selected fold at the knee and the foot is
  not what points. "Move it to…" leaves the carried ones alone; pointing does not.
- **"Move it" on a stroke's own line cuts it.** `setJointAt` is one rule whoever
  asks: a joint put on the line of an open stroke, away from its ends, is a cut. To move a
  shoulder along its arm without cutting, put it on the end.

## Open questions

Things a first user met that are a choice of design and were left as they are:

- **Dragging a posed figure could set where it goes.** After "Move it to…" the figure is
  shown at its place and the hand goes to it. That press is now a click and nothing more;
  it could instead be the same edit as "Move it to…", followed under the pointer. A new
  gesture with its own undo step and its own rules for a turned or pinned thing: the
  owner's to ask for.
- **"Play this scene" plays the scene once.** A motion's row pressed while it plays holds the
  scene again, so two answers can be compared without playing it twice — but the first
  pick has to come before the scene has had its hold (1.2 s when nobody says). It could
  play on until Stop.
- **A board drawn under the light theme is faint under the dark one**, the world tour
  story among them: its line work is the light theme's ink, and in the dark theme Mia's
  legs — which are what tell her walk — are dark lines on dark paper, only her shoes seen
  moving. The engine has the answer (`oneInk`, `docs/reference/theme.md`), and the app
  does not mount its boards with it: every board ever drawn would look different in the
  dark theme the day it did.
- **A preset shows nothing pressed.** It is one step that writes rows, not a state — but
  the rows it wrote are a screen further down, so a press seems to do nothing until the
  scene is played.
- **Only what is selected shows its joint.** A figure's other joints are invisible until
  each piece is clicked; there is no way to see the whole chain at once.
- **Every piece of a cut stroke enters as the stroke did, one after another.** The acts of
  each count from its own arrival, so an arm starts to rise before its forearm is drawn.
  It holds together ("Coming in"), but a person might expect the whole arm to be drawn
  and then move.

## Tests

- `engine/…/tests/ci_rig.rs` — the model as written and never as nothing; a joint in the
  world, turned and mirrored; every kind about the joint; a group about a joint only when
  every member shares it;
  the bend by distance; an act's smooth step, values from as drawn, an act overtaking one,
  the bounce at five moments and its peak, hidden at once, starting over and easing back,
  earlier scenes; the act's matrix at depth and motions in front; what is pinned going
  with what it is pinned to, a chain of three, a pin to nothing, a ring, sixteen up, a
  group's motion once, hidden carrying, a bending stroke handing down its turn, a waving one its rise and a boiling one nothing, loose;
  pointing and its wrap, reaching and its side; and on the engine: the click, turned and
  zoomed, a group's one joint, what may carry a joint, the snap in pixels, the cut — its
  two halves, its root side, a turned stroke, what is not cut — the joint's edits, the
  acts' edits, only the fields set, nothing while playing, aiming a forearm, reaching, the
  preview and what ends it, three motions, a preset, the facts, copies. **Round two**: a
  shin pinned to a stiff thigh on its knee at every millisecond of two cycles, and a band
  on a stiff piece turned exactly as it is; a leg going where what it is pinned to is
  going, on that thing's clock and not its own, half a step on the ramp, a whole one under
  way, straight once there, and no jump of the foot; a leg going where its group goes as
  one, on the group's clock; a group's own bob only while going, through a member that
  carries it, and never when nothing does; an act moved to a click for a free thing with a
  turn and a size on it, at 200%, with a joint, refused for what is no point, no act and a
  show; a pinned thing landing through the arm that carries it, with the shift written in
  that arm's turn; two things one of which carries the other; a whole group, a member
  pinned inside it or not, written alike and still one body, one step; a flip mirroring
  where an act was moved to; `stiff` and `going` set, left, taken off, kept by `set_motion`
  and written by a preset, and `bends` and `motionGoing` for a line, a box, the two, two
  lines that differ, and nothing while playing; a thing as a pose shows it, turned,
  mirrored and drawn; the frame where the pose shows it, corner for corner, no handle
  offered or taken where it rests or where it is shown, picked up inside the frame as
  shown, back when the pose is over, untouched by a pose that moves nothing, absent from a
  show and an export; and several things framed together as shown. **What review found**:
  a wheel that spins only while going, through the two travels that flipped it and one
  that did not — forwards at every millisecond and never faster than a spin, stopped where
  `gone_at` says and staying, about its joint on the cart, from its own arrival, where it
  stopped in a scene told earlier, and a group's as one; a leg standing under a body the
  next act has stopped; part of a group that acts as one moved and pointed about its own
  place, two of three keeping their places, all three the group still; the pose after a
  click the moment that was solved, for a shin drawn under its thigh; a motion that says
  every "no" out loud read as one that says nothing, and the document not rewritten;
  nothing picked up from where a pose shows it — a filled thing, a hole in its frame, a
  thing of its rig — with the cursor saying so and no step taken; `goingNowhere` for a
  leg on a body with no act, with a turn, sent somewhere, unpinned, with its own act, and
  for a group's own motion; and `posed_out_of_scene` below the scene, half out, inside,
  beside a thing that stays, in no scene and in a show. **Pinned to**: the
  stroke under the point and not one whose box it is in, a bare shape's inside, a loop with
  and without a colour, a text's box, the nearest within 24 pixels and not the topmost, in
  pixels at 200%. **The joint with the geometry**: a box sized by number and dragged
  through its far side, a stroke's joint on its point through a resize of five moves, a
  selection resized, turned over, turned and flipped, a turned box and a turned stroke
  flipped, a line's point moved and a line rebuilt, the eraser's pieces, another scale.
  **The cut**: the two pieces' ink against the stroke's about the cut (and against
  themselves with nothing kept), the samples kept — between samples, on one, down a chain,
  none for a line — going with a resize and a flip and ending at the eraser, a stroke never
  cut inked exactly as it was, the half turn, the cache key, a bend. **The marks**: where,
  tied to a joint or a middle, one for a group, in the pose, none in a show or an export.
  **Joints along a stroke**: `"end"` for a joint on an end of what can be cut and `"set"`
  for an arrow, a loop, a joint off the line and two things; `cutJointAt` cutting on the
  line and changing nothing off it, on an end, on the paper, while playing, and for
  anything but one open stroke — the wrist where it was cut after the click that ends the
  run; the `canCut` fact. **Coming in**: a forearm being drawn carried by the arm that has
  risen, with nothing of its own act; a hand carried through a forearm that is itself
  coming in; what has not begun in no map; nothing moved when nothing carries it; and a
  pose that leaves nothing pinned behind, whenever it arrives. **What a review found**: a
  joint put in nearer the root taking with it what was pinned past it, the root's side
  either way, one step of undo; the side a joint is on being the root whatever the other
  end rests on; a group's motion once through a pin that leaves the group and comes back;
  a point that is not a number placing nothing and writing nothing; a group given acts
  doing them as one from the arrival of its last member — at a finite moment, played by
  the engine, and in a pose — about its one joint or the middle of all of it, once for a
  member pinned inside it, hidden as one, aimed as one, and each alone when their acts
  differ; a flipped figure doing the mirror image of what it did, each way and back; a
  resize that turns a box, a stroke and a selection over, in several moves, mirroring
  what each does once; one stroke cut thirty-six times at places drawn from a seed, in
  any order, with every piece pinned to a piece its joint is on an end of, and one root;
  a thing in no scene shown in its pose; a posed thing picked up
  where it is shown and not where it was drawn, a hidden one not at all, and any press
  letting the pose go; no selection drawn over a show and all of it back after; what a
  joint is pinned to handed to the painter, never when it is selected too, in a show or
  in an export; a preset's half left when it is not said; an arm begun inside a hand-drawn
  body pinned to it; and the half-unit rule either side of the bound, at two depths.
- `apps/web/src/lib/draw-chrome/canvasPick.test.ts` — whose click it is: what starts and
  ends a picking, the primary button alone claimed, the release as the click and a missed
  one as none, the engine's six calls with the pointer's own pixels — where an act goes
  being `moveActTo` and never a turn, its pose held as a pointing's is — a cut and a joint on
  an end going on **along** the stroke — every click after being `cutJointAt` — and
  anything else ending, the selection compared by ids and not read while the engine cuts,
  a pinch and a long press, the double-click, the words, and no notice for the click that
  ends a run. `animateRows.test.ts` — what each row shows and reads, against the
  contract's limits, the line under "Where it turns" for what can and cannot be cut, a
  Bends row for each of the engine's four answers and what a pick in it writes, the going
  box, a move shown to the hundredth, when the line under the going box is said, and the
  line under the presets for a leg's motion on several things. `canvasPick.test.ts` also
  has the words for a move that landed out of sight. `scenePlayer.test.ts` — the show
  stepping aside for a write with neither clock touched, a held scene held again, an ended
  one played again, and the show put back when the write throws.
  `animatePresets.test.ts` — every preset accepted by `drawElementSchema` with nothing
  dropped, one call each, none that uses a motion's word for something else,
  which half each one writes and which it leaves, the two feet of a pair apart by the
  beat alone, a walk a step that says `going`, and each pair on one line of the row. `stories/index.test.ts` — every story's
  `offset` and `loose` among the values the rows write (`OTHER_BEAT`, `TRAIL_OPTIONS`).
- `engine/src/host/pointerInput.test.ts` — a finger's moves on the board cancelled, left
  alone when the browser has taken them, and not listened for once the canvas is let go.
- `engine/…/tests/ci_rig.rs` also holds the two facts the panel needed: which scene the
  selection is in, and a preset's lag in the same step as its swing.
- `e2e/rigPanel.spec.ts` — with the mouse and the panel: a joint placed by a press, a drag
  and a release that moves nothing; pinned to, trailing, unpinned, pinned again, removed,
  a step each; Escape, the button, a right-click and another selection ending a picking
  with the selection kept and the focus handed back; a stroke cut at two joints by three
  clicks, two of them a double-click; the shoulder first — a joint on the stroke's end,
  the picking going on along it, the click that ends it on the body moving and selecting
  nothing — and "Add another along it…" for a wrist later, said when it misses the line;
  what the line under the row says of a box and of a stroke; every field of an act; the pose on the canvas for
  the act looked at and for a value tried, gone with the pointer, and gone with the rows
  when the panel is hidden from under the pointer; an act followed
  through a re-sort; pointing to −90°, and a reach whose two turns put the hand on the
  click; presets; three motions and the first row's pace leaving the other two; a mixed
  selection; eight acts; Tab through every control, no word cut off, nothing eased under
  reduced motion; a thing in no scene — told so, and its act shown on the board while a
  turn is typed and while it is looked at — and one played where it is, let go **while
  it plays** by another selection and by a press on bare paper that draws, moves and
  selects nothing; a way of moving pressed on an arm that acts leaving the act, and a nod
  leaving the swing. **Round two**: Bends on a stroke's swing and its flap — written, one
  step, undone, kept through a bob, absent for a box and for a bob, not made mixed by a
  box beside a stroke, nothing pressed for two strokes that differ and a pick saying it
  for both; "Only while it is going somewhere" on each motion's own row, neither ticked
  nor clear for things that differ; Steps reading "Not at all" on a line; "Move it to…"
  left by Escape, the button, a right-click, another selection and "Point it at…", then a
  click that puts the body's middle on it — the two numbers in the rows, the body
  painted there and not where it was drawn with the pointer on the board, a second act's
  own click, one step — and a click on a zoomed board shown to the hundredth; Walks and
  Walks, other leg; and each pair of presets on a line of its own. **What review found**:
  a motion's row pressed while its scene plays — Bends, Speed, the kind — written with the
  show playing on and still moving, the scene held again 2.8 s after Play where it would
  have ended at 2, ending by itself after the last pick, and any other row ending the
  show; the line under the going box for a leg whose body has no act, gone when the box is
  cleared and when the body is sent somewhere, back when the leg is unpinned, and the line
  under the presets for Walks on a body and a leg together; an arm sent to a click **not
  dragged** from where its pose shows it — the cursor, mid-drag, the release, its act
  untouched, still selected — and picked up where it is; and one sent below its scene
  written, with the notice that says where it went.
- `e2e/mobile.spec.ts`, `e2e/tablet.spec.ts` — the same rows in a phone's sheet and a
  tablet's popover, in their simpler form: a joint placed by a tap after the sheet has shut
  for it, and an act pointed by one; the first motion's Bends and its going box, with the
  second motion they do not show left as it was, and Walks; an act **moved** by a tap —
  "Tap where it goes", Cancel, the hip under the finger, the leg painted where it went
  with the sheet shut, and at rest again at the next press; and on the phone the joints of a drawn arm tapped one
  after another — the shoulder on its end, the bar staying with **Done**, the elbow, a tap
  on the body that ends it and moves nothing, and a wrist later by "Add another along it…"
  (`docs/reference/mobile.md` › "Animate and Scene").
- `e2e/rigByHand.spec.ts` — the proof a person can do it, with no scene handed to the
  board, no engine call that sets anything and **every entrance left as it comes**. Three
  tests:
  - **The arm of the design.** A frame dragged, a body and an arm drawn with the pen, the
    arm selected by a click, "Choose it" and a click on its middle (two strokes
    where one was, the far one pinned to the near one and the near one to the body), "+
    Add a gesture" and "Point it at…" with the board still asking for the next joint, the
    upper piece given Swings. Then the document — the turn within three degrees of the
    angle to the click — and the canvas: as drawn at rest; at the moment the forearm has
    arrived, one unbroken line as long as it was drawn; at the moments the swinging elbow
    is back where it was drawn, the forearm exactly where it was pointed, a minute on too;
    and through two swings no ink out past the body off the arm, and the arm shorter by
    its fold. Shown red on an engine that keeps the pin in the document and carries
    nothing by it, and on one that writes no pin.
  - **A walk, by hand**, the five steps as written: a body and two legs drawn with the
    pen, each hip a click on the end of its leg — the board asking for a knee, and
    told there is none by Esc and by a click on the paper — Walks and Walks, other leg
    with Bends reading "Not at all" and the going box ticked, an act on the body typed
    to 1.5 s and 2 s and moved to a click, and "Play this scene" watched until the body
    is seen **on the click before the show is over** — pressed straight after the
    click, the body still selected and still shown where it was sent; and a press on the
    paper afterwards leaving no Play to press. Then the document — both legs
    pinned to the body at the hips clicked, the two presets as they are, the act's
    shift putting the body's middle on the click to a pixel — and every 50 ms of the
    scene: all of it drawn and standing as drawn before it sets off; the body on the
    click across and down, and staying; the feet apart and together twice or more on the
    way, a stride forty pixels wider than standing; and from the act's end on, the legs
    at knee height and at the feet where the drawing has them, moved by the act, to two
    pixels. Shown red on a scene that is over after its own hold (the body is never seen
    to arrive: 340 pixels short), on a panel that hands the click over as (y, x), and on
    an engine that is always going (the feet are apart before it sets off).
  - **The ten steps of "By hand"**, as written: a whole figure, shoulder–elbow–wrist in
    one run of clicks with what the bar says at each, the click that ends it changing
    nothing, the reach shown at once with nothing left where the arm was drawn, **the hand
    clicked where it is shown** (worked out from the two turns the reach wrote, and
    checked for ink first), Wags, Steps
    and Steps, other leg, Talks, and "Play this scene" watched on its own clock until it
    ends. Then every 50 ms of the scene from its first moment: no ink of the arm ever off
    the body — **not while the forearm is being drawn on an upper arm that has risen** —
    the feet stepping apart and together, the mouth opening and shutting. Shown red on an
    engine that carries nothing still coming in, on one whose joint on an end is the last
    click, and on a panel whose clicks along a stroke are `setJointAt`.
- `engine/…/tests/ci_playback.rs` — a scene held until the last act in it is done and
  400 ms more, from the acting thing's own arrival; `ci_show_layers.rs` and
  `render/bounds.rs` — what an act carries into the window painted, and out of it not
  (`docs/reference/playback.md`, `rendering.md`).
- `e2e/stories/worldTour.spec.ts` — a whole story rigged with these fields: a hand that
  goes with its arm, an arm raised once that is still up a minute later and from the next
  scene, a mouth that opens when its bubble starts, eyes that blink, an arm whose two turns
  are the engine's own reach **and whose hand, played, is on the line from her shoulder to
  the top of the tower**, every offset the other beat and every lag "a little", and a file
  the contract strips nothing from; and a walk — one act on her skirt, the engine's own
  "Move it to…" at her mark, her feet stepping only while she travels, and the picture of
  her on her mark the one a figure drawn there gives (`docs/reference/stories.md`).
- `packages/contract/tests/element.test.ts` — the four fields accepted, refused when
  malformed or out of range, never added; `engineParity.test.ts` — none stripped.
- `e2e/rig.spec.ts` — on the canvas: a pinned thing follows; an act holds; a hidden thing
  is not painted and is back; a preview shows the pose at rest and is put back; a click on
  the middle of a stroke leaves two, the far one pinned; three strokes cut and compared
  with themselves uncut, column by column; the ring, its dashed line and its dot, the same
  size at 300%, on a dark board, gone with the joint; the ring in the pose and not in a
  show; the ring on a line of two points; what a joint is pinned to traced in dashes, and
  not the thing above it in the stack; no accent anywhere on a played scene with its
  figure selected, and the same count of it back after; a loose hand level while its arm
  is half-way up, on the arm's end, and in line once the lag has passed; a bounce past
  straight up at a quarter of its time and on it at the end; acts that start over giving
  the same picture a cycle on and another half a cycle on; an eye shut for a moment and a
  mouth open, half shut and never held; and a leg with a knee, in two colours — the stiff
  thigh's middle on the straight line from hip to knee, both inks on the knee where the
  turn puts it, and the trailing shin's foot on its end, every 60 ms of two cycles. Shown
  red on an engine that reads no `stiff`.
