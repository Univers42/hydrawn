# Motion: what is drawn can move

`CLAUDE.md` points here. Once a thing has arrived in a played scene it can keep moving: a
cloud drifts, a wing flaps, water moves like water. **No oracle**: Excalidraw animates
nothing. This is the other half of playback (`docs/reference/playback.md`): an entrance is
how a thing arrives, a motion is what it does once it has.

## The one idea

**A motion is a way of looking, exactly as playback is.** It is a word on an element —
`sway`, `flap`, `wave` — and a function of a clock. It writes nothing: no element changes,
no step of undo, no event, nothing synced or saved. It is shown only while a scene is
played (`setPlayback`). At rest, in the editor, nothing moves, and bounds, hit testing and
selection never see it.

The clock is the host's, handed in with every moment: `setPlayback(frameId, tMs, showMs?)`
("Two clocks", below). So a moment is a picture: the same on every machine, and the same in
a frame of an export as on screen.

```
motion?: Motion[]            // at most three; absent on everything nobody set moving
Motion = {
  kind:      "sway" | "bob" | "drift" | "wave" | "swing" | "flap" | "dance" | "spin" | "pulse"
             | "boil" | "talk" | "blink"
  speed?:    "slow" | "normal" | "fast"    // slow is 1.8 times the period, fast half: the entrance's factors
  amount?:   "small" | "normal" | "big"
  together?: boolean                       // the whole group moves as one body
  offset?:   number                        // 0 … 1: the share of its cycle it starts at
  stiff?:    true                          // a swing or a flap turns a line as one piece: no bend
  going?:    true                          // it moves only while the thing is going somewhere
}
```

An element nobody set moving stores nothing, and a default is never written: a board saved
before this reads exactly as it did.

## Who owns what

The law holds: **the engine owns the render data**. Where a thing is at a moment is Rust.
The web app sets the word and owns the clock; it computes no position, no angle and no
curve in time.

| what                                                                  | where                                                                     |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| the model, the tables, every matrix and every displaced point         | `engine/crates/draw-engine/src/scene/motion.rs`                           |
| who is moving at a moment, the clock, the edit, the selection's facts | `engine/…/src/engine/playback.rs`                                         |
| one placement for an element: its motion in front of its entrance     | `engine/…/src/render/reveal.rs` › `placed`                                |
| the frame's edge cutting off what the show has moved                  | `engine/…/src/engine/frame.rs` › `clip_what_the_show_moves`               |
| painting it: the matrix, and a line drawn from its displaced points   | `engine/…/src/wasm/paint.rs` › `PLACED`, `FRESH`, `replay_fresh`          |
| what a moment paints and what it keeps: the live set, the two layers  | `engine/…/src/engine/live.rs`, `render/scroll.rs`, `rendering.md`         |
| the binding and the wrapper                                           | `engine/…/src/wasm/playback_api.rs`, `engine/src/engine.ts`               |
| the field on the wire                                                 | `packages/contract/src/element.ts` › `motion`                             |
| the rows                                                              | `AnimateRows.svelte`; `animateRows.ts`, `inspector.ts`; `shapeActions.ts` |

`engine.setMotion(kind, speed, amount, together)` sets the selection's motion as one step of
undo. A `null` kind takes it away; a `null` speed, amount or together leaves that one as it
is. It **replaces** the element's list with one motion, which is what the panel's Stays still
and a pick for a selection that does not all move alike mean; every other row of the panel
goes through `setMotionAt(index, …)`, which sets the one motion it names and leaves the
other two (`docs/reference/rig.md` › "The rest"). `setMotion` says nothing of the `offset`
and takes none away: the one the motion it replaces had is kept, and so are its `stiff` and its `going`.
`selectionStyle().enter` reads it back (`motion`, `motionSpeed`, `motionAmount`,
`motionTogether`, `motionGoing`, `motionMixed` for the first motion, `motions` for all of
them, and `bends` for whether each bends what is selected).

## Two clocks

`setPlayback(frameId, tMs, showMs?)` is given two times, for two questions.

- **`tMs`, the scene's clock**: the time since this scene began. It says what has been
  drawn, who has arrived and how long ago — every entrance, and how far a thing has taken
  its motion up (`taken_up`). It starts at 0 with every scene.
- **`showMs`, the show's clock**: the time since Play, running on through every scene and
  every flight between two. It is what the **phase** of every looping motion runs from, so
  a cloud that was drifting in the scene before is where it had got to when the next one
  begins, and has not gone back to where its drift starts.

`showMs` is optional. Left out — and when it is not a number — the scene's clock is used
for both, which is how every motion ran before there were two: it starts again with each
scene. `motion_clock_ms()` reads back the clock the phases are on.

**Both hosts hand it on.** The player (`scenePlayer.ts`) counts it from Play, through
every flight — during which it keeps showing the next scene at 0, so what an earlier scene
moves keeps moving under the camera — and stops it with Pause. The export
(`export/videoExport.ts`) gives each picture its own time in the video, `n / fps`
(`docs/reference/playback.md` › "Playing", "Export"). Neither passes two arguments any
more; a script or a spec that does still gets the scene's clock for both.

In Rust the two-argument `set_playback(frame_id, t_ms)` stands, and
`set_playback_at(frame_id, t_ms, show_ms: Option<f64>)` is the one that takes both
(`engine/playback.rs`). The same two clocks twice are one picture, painted once; the same
`tMs` at another `showMs` is another picture as soon as something on screen loops.

## What moves, and when

- **Only what has arrived.** An element still coming in is not moving yet: it has taken
  none of its motion up and none of its acts has begun. It **is carried**, though, by what
  it is pinned to, from the first of it — a forearm is drawn on the end of an arm that is
  already swinging (`docs/reference/rig.md` › "Coming in").
- **A thing takes its motion up; it does not snap into it.** It is drawn where it rests,
  and the clock did not wait for it — the moment it arrives a bob is some way up and a sway
  some way over. So for 400 ms (`SETTLE_MS`) its reach grows from nothing to what was said,
  along a smooth step (`taken_up`): every length, every angle and every share of its size is
  multiplied by it, and a bend is that share of its **angle**, so an arm is as long while it
  takes its swing up as it is at rest. A spin has no reach, and turns to where the clock has
  it by the shorter way round — **as that was the moment it arrived**, read once and not
  again at every moment ("A spin has no reach", below). A group takes its motion up from when the **last** of it
  arrived; a member's own from when that member did. What belongs to an earlier scene has
  long been there and moves in full.
- **Only what is in a scene.** An element in no frame never moves. What belongs to the scene
  being played or to an earlier one does; a later scene is blank paper.
- **Only a scene that can be seen is worked out.** One told long ago is left alone until
  its frame is on screen, or something on screen is pinned to a thing in it: what it moves
  is cut at its own frame, so it shows nowhere else. What is on screen has the same matrix
  either way (`playback.md` › "What a picture works out").
- **The phase runs from the show's clock, not from the arrival**, all through taking it
  up too, so two things with the same motion move together — and the two dancers land on
  the same beat. (The scene's own clock, when the host gives no other: "Two clocks".)
- **A group waits for its last member.** A body does not bob away from a wing that is still
  being drawn.
- **A label rides its shape.** It takes its shape's matrix, even while it is still being
  written; a motion of its own is ignored.
- **`setPlayback` at a new moment is a new picture when something on screen has moved**:
  the engine works out what every mover is doing at the moment and compares it with the
  moment before (`engine/playback.rs` › `set_playback`), as it was told and as it is on the
  canvas now, which a pan while paused changes. A moment that leaves every one of
  them where it was is not painted again — the same moment asked for twice, so a paused
  player costs nothing, and the 150 ms a boil holds one set, which is nine moments of one
  picture at sixty a second.

## On the other beat: `offset`

A motion's `offset` is the share of its cycle it is already through when the clock starts:
the engine reads `turns(motion, t) + offset` wherever it read `turns(motion, t)`. Two legs
with the same `swing`, one of them with `offset: 0.5`, step: where one is forward the other
is as far back. It is a share of one **cycle** — a sway there and back, one hop of a dance,
one set of a boil, one syllable, one blink — and of the cycle of what the motion is made
into: a wave on a box is a bob, on the bob's clock.

From 0 to 1; what is outside that is read as the nearest that is, and 0 is never stored.
`setMotion` does not set it (the panel's own row for it is to come), and keeps it.

## A limb that does not bend: `stiff`

A `swing` or a `flap` on a stroke, a line or an arrow of three points or more **bends** it
along its length ("Deforming motions", below): right for a tail, a scarf, hair; wrong for a
thigh. With `stiff: true` it does not. The whole piece is turned about its hinge — its
joint when it was given one, otherwise its first point, the end the bend hangs from — by
the reach a stiff body gets: the row of the table below, `A·sin(ωt)` for a swing and the
flap's own beat for a flap. Its points stand (`Moved::points` is `None`) and it has one
matrix, exactly as a line of two points always had.

- **What is pinned to a stiff piece goes through its matrix**, and not through the turn a
  bending line hands down (`fastened`, `docs/reference/rig.md` › "What a bending line hands
  down"): the knee is on the end of the thigh because both are put by the same matrix.
  A thigh that swings stiff with a shin pinned to its knee, the shin trailing behind
  (`joint.loose`) and swinging stiff itself, is a leg with a knee
  (`ci_rig.rs` › `what_is_pinned_to_a_stiff_piece_stays_on_its_joint_at_every_millisecond`,
  `e2e/rig.spec.ts` › "a leg with a knee").
- **On anything else it changes nothing**: a wave still waves and a boil boils, a box that
  swings swings as it did, a line of two points was a stick already, and a group's motion
  (`together`) moves its members as one stiff body whatever they are. It is stored all the
  same when it was said — only `false` is never stored — so it is still there when the
  kind is changed back.
- **Whether a motion bends a thing is the engine's answer**, never worked out from points
  by the host: `scene/motion.rs` › `bending(motion, element)` is `Some(true)` (it bends it
  along its length), `Some(false)` (it would, and was told to be stiff) or `None` (it has
  nothing to bend there), and the selection's facts carry it as `bends`
  (`docs/reference/rig.md` › "What the panel reads"). One place decides a bend —
  `scene/motion.rs` › `bends` — and the points that move, what is handed down to a pinned
  thing and whether a label rides the line all ask it.

## Only while it is going somewhere: `going`

A loop cannot be stopped, so a figure an act moves across a scene slid with its legs still,
or stepped for ever once it had stopped. A motion with `going: true` has its **reach**
multiplied by `g`, from 0 to 1 — on top of what it has taken up — and is otherwise the
motion it was:

- `g` is up while the thing is **in an act that changes where it is**: an act whose `dx` or
  `dy` differs from **where the thing is as the act begins** — at rest for the first (an
  act's values are from as drawn), and otherwise where the act before had got it to,
  finished or not. A turn, a change of size and hiding are no travel.
- **Its stretch is from the act's `at` to its `at + over` — or to the next act's `at`,
  when that comes first.** An act is abandoned the moment the next one begins
  (`rig.md` › "Acts"), and the thing is not going where it was being taken any more
  (`scene/rig.rs` › `stretches`). So no two stretches of one thing overlap. An act typed
  to begin before the one before it is done used to keep its whole window: a body sent on
  half a second into a two-second act was there at 0.9 s, and its legs walked on the spot
  until 2 s — the defect the field is there to remove.
- Whose act: **the thing's own; anything it is pinned to, all the way up; or its group's**,
  when the group acts as one (`docs/reference/rig.md` › "A whole group") — the most of
  them. Each **on its owner's clock**: a thing's acts count from its own arrival, a group's
  from when the last of it arrived, and `actsEvery` cycles are honoured. A leg pinned to a
  body that arrived half a second after it steps when the body sets off, not half a second
  early.
- **Inside the travel**, `g` comes up along a smooth step over its first 200 ms
  (`GOING_SETTLE_MS`) and goes down over its last 200, so a leg is at rest the moment the
  travel ends: `g = smooth_step(min(t − at, at + over − t) / 200)`. A travel shorter than
  400 ms never reaches 1 (300 ms peaks at 0.84), and one that takes no time is none.
- **0 otherwise** — before, after, and for a thing of a scene told earlier, which has been
  there for ever. Stateless: a function of the clock (`scene/rig.rs` › `going_at`).
  Continuous, and never changing by more than `1.5 / 200` a millisecond.
- **It multiplies reach, never time.** The phase is the show's clock all the while, so two
  legs on opposite beats (`offset`) are opposite at every moment of the walk, the ramps
  included.
- **A group's motion** (`together` and `going`) asks it of the group: the most of any
  member's — the group acting as one, a member an act of its own moves, or whatever any of
  them is pinned to. One body: when any of it is carried somewhere, it is going there.

### A spin has no reach

Every other motion is taken up, and held back while a thing stands, by multiplying how far
it reaches. A share of an angle that runs round and round is not less of a turn: wherever
the angle is read from — 0 to a whole turn, or the shorter way round — it steps by a whole
turn somewhere, and that share of the step is a jump. It was read the shorter way round
at every moment, so a wheel **flipped half a turn in one millisecond** as the clock's
angle passed half way: once, for 400 ms, when a spin was taken up — and at every setting
off and every stopping once `going` held its reach under 1. No function of the clock's
angle and a share can be 0 at one end, the clock's angle at the other and continuous
between: a spin is held back in what a turn does have (`scene/motion.rs` › `spun`).

- **A spin that goes only while going somewhere has turned for as long as the thing has
  been going.** Its **speed** is what `g` multiplies: the angle is a turn for every
  `period` of `gone`, and `gone` is `g` added up since the thing arrived
  (`scene/rig.rs` › `gone_at`, in closed form: the smooth step's own integral over each
  ramp). It sets off as the thing does, stops as it stops, **and stays where it
  stopped**: a wheel on a cart. It is not on the show's clock, and "On the other beat"
  says nothing of it — it begins as it is drawn. A wheel drawn once the cart is under way
  turns from when it arrived.
- **Whose going**: the thing's own, everything it is pinned to, and its group's, as for
  `g` — but **added up**, each on its own clock and a group's acts counted once, where `g`
  is the most of them. What has gone is not forgotten when something else sets off: a
  wheel on a cart that stands on a barge turns while either goes, and as fast as both
  where both go at once.
- **Again and again** (`actsEvery`): every cycle adds the same again, the way back
  included — it turns the same way going back. In a scene told earlier it is where it
  stopped; with `actsEvery`, as it is drawn.
- **Taking a spin up** (no `going`): the body turns from as it is drawn to where the clock
  has it, the shorter way round as that was **when it arrived**, and is on the clock from
  400 ms on: `taken_up(since) · (short(clock(arrival)) + turn · since / period)`.

Three things the design left open, as built:

- **Being eased back to rest at the end of an `actsEvery` cycle is travel too**, when the
  last act had left the thing somewhere else: the last `min(400, P − end)` ms of the cycle
  is a stretch like any other. It is going back, and a figure that slid home with its legs
  still was the defect this field is for.
- **Two travelling acts end to end are two stretches**, and `g` touches 0 between them: an
  act eases in and out, so the thing itself stands still for that instant. One that cuts
  the other short is two stretches too, and `g` touches 0 where the one gives way to the
  next — the thing does not stand there, and its legs settle for an instant mid-stride.
- **A thing with a `going` motion is among what moves all the while**, with a matrix that
  changes nothing while it stands: it is live for the painter before it sets off, and no
  kept layer has it (`docs/reference/rendering.md` › "While a show is on";
  `ci_show_layers.rs` › `a_thing_that_moves_only_while_going_is_live_before_it_sets_off`).
  A moment that leaves it standing is not painted again.

With `stiff` this is a walk: an act moves the body (`moveActTo`, `rig.md` › "The rest"), the
legs swing stiff on opposite beats and `going`, and a small `bob` with `going` on the body
is the bounce of it. By hand it is five steps (`rig.md` › "A walk, by hand"), and the
scene it is in is held until the act is done (`playback.md` › "Playing").

Every length below is in drawing units for an element with no `sizeScale` and is multiplied
by the element's unit (`docs/reference/dynamic-size.md` › "Depth"). An angle and a
percentage are not lengths and are not scaled.

## Rigid motions: a transform about a pivot

| kind    | what                                                                                                                | pivot                                                                   | small / normal / big                                 | period at normal  |
| ------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------- | ----------------- |
| `sway`  | turns back and forth, a sine                                                                                        | the middle of the bottom of its box                                     | 3° / 6° / 12°                                        | 2,400 ms          |
| `bob`   | rises and falls, a sine                                                                                             | —                                                                       | 3 / 6 / 12 units                                     | 1,400 ms          |
| `drift` | travels sideways and back, a sine                                                                                   | —                                                                       | 20 / 40 / 80 units                                   | 9,000 ms          |
| `spin`  | turns round, steadily                                                                                               | the middle of its box                                                   | — (a turn is a turn)                                 | 8,000 ms a turn   |
| `pulse` | grows and shrinks, a sine                                                                                           | the middle of its box                                                   | 3% / 6% / 12%                                        | 1,600 ms          |
| `swing` | turns back and forth about its joint                                                                                | a stroke, line or arrow: its **first point**. Anything else: top-centre | 10° / 20° / 35°                                      | 900 ms            |
| `flap`  | like a swing, quicker; 35% of the beat going down, the rest coming up                                               | as `swing`                                                              | 16° / 28° / 44°                                      | 360 ms            |
| `dance` | hops (`-\|sin\|`, never below the ground), leans one way on one hop and the other on the next, squashes as it lands | the middle of the bottom of its box                                     | hop 6 / 12 / 22 units, lean 4° / 8° / 14°, squash 4% | 640 ms a hop      |
| `talk`  | a mouth: shuts and opens along its own upright, a syllable at a time, in bursts                                     | the middle of its box                                                   | 35% / 60% / 80% of its height                        | 170 ms a syllable |
| `blink` | an eye: as drawn, and shut for the last 160 ms of each cycle                                                        | the middle of its box                                                   | — (an eye shuts or it does not)                      | 3,600 ms          |

Every matrix is in **world** space and goes in front of the element's own transform, so a
thing that bobs rises up the page whichever way it is turned, and every member of a group
that moves as one is handed the very same matrix.

**An element that was given a joint turns and scales about it, whatever the kind**: the
pivots in the table are for one nobody gave a joint (`docs/reference/rig.md` › "The joint
is the pivot"). What it is pinned to, and what it does once, are on that page too; what
follows here is one thing moving by itself.

### A mouth and an eye

Both are a change of height and nothing else — as wide as it was, about the middle of its
box, **along its own upright**, so a mouth on a head that is turned shuts the way the head
is turned. Both are stiff on anything, a stroke included (no point is moved), both are
something to a group that moves as one, and both are taken up like any other motion.

- **`talk`**: `scale_y = 1 − A · open(t)`, with `A` 0.35 / 0.6 / 0.8 by amount and
  `open(t) = |sin(π · turns)| · said(⌊turns / 3⌋)`. One turn is a syllable: shut, open,
  shut. Syllables come three to a **burst**, and a burst is said or it is a pause:
  `said(n)` is 1 for about five bursts in seven and 0 for the rest, by a hash of the
  element's `seed` and `n` (`talk_said`). So it speaks and pauses as speech does, a pause
  begins and ends on a shut mouth, and the same mouth says the same bursts every time it
  is played. For a group that talks as one the seed is its first member's.
  `period_ms` gives the syllable, after which a mouth is shut again; which bursts it says
  never comes round.
- **`blink`**: `scale_y` is 1 but for the last 160 ms of each cycle, where it goes down to
  0.08 and back along half a sine. Slow and Fast change how often, not how long: the 160 ms
  are the same at every speed. Amount does nothing. The other eye, given an `offset`,
  blinks at another time.

## Deforming motions: the line itself changes shape

These move the **points** of a freehand stroke, a line or an arrow. On anything moved as
one stiff body they fall back (`scene/motion.rs` › `stiff`): `wave` to a `bob`, `boil` to
nothing.

- **A fallen-back wave is a bob in every way.** It has the bob's reach, 3 / 6 / 12 units,
  and the bob's clock, 1,400 ms — not the wave's 1.5 / 3 / 6 and 1,800. `period_ms` of a
  wave is the wave's; of what it falls back to, ask for the bob's.
- **A stiff body is any other kind of element, and any group that moves as one** — a group
  of strokes included (below). A thing that only boils and has no line to boil does not
  move at all: it is not listed as moving, and costs no repaint.

- **`wave`** — water. Each point is moved along y by `A·sin(2π(x/λ − t/T))`, `x` being the
  point's own x in the element: `λ` 90 units, `T` 1,800 ms, `A` 1.5 / 3 / 6 units. The crest
  travels along the line, which is what makes it water and not a bob.
- **`boil`** — the line boil of hand-drawn film: every point strays by a small seeded noise
  (0.5 / 1 / 2 units), a new set every 150 ms, three sets in turn. Seeded from the element's
  `seed`, so it is the same boil every time.
- **Bend**, for a `swing` or a `flap` on three points or more: the stroke is not a stiff
  stick. Each point is turned about the joint by `θ(s) = A·sin(ωt − 0.9·s)·s^0.6`, `s` being
  how far along the stroke it is (0 at the joint, 1 at the tip): the tip turns furthest and
  arrives last. That lag is the distortion during the movement — an arm that whips, a wing
  whose tip trails. Two points are a stick and swing as one, and so does a line of any
  length told to be `stiff` ("A limb that does not bend").

**A closed stroke with a colour is deformed with its colour.** Ink and fill are generated
from the same displaced points, every frame, and kept in no cache: the path cache is keyed
on points, and a line that waves would leave a path behind it at every frame. On a closed
stroke `s` is the distance from the joint as a share of the farthest point, and the loop
stays closed.

**Closed is asked twice, and the two are not the same question.**

- _How a line moves_ asks whether it closes **at its own scale**: its ends within 8 units
  times the element's unit (`closes`). Made at 1%, a line whose ends are half a unit apart
  is wide open; made at 10,000%, one whose ends are a hundred apart is closed. A closed
  line's ends go together.
- _Whether it takes a colour_ is the fill's question, and that is 8 units at every depth,
  as the oracle has it (`render/opts.rs` › `is_path_a_loop`). The fill asks it of the points
  it is handed, which at a moment of the show are the displaced ones — so a wave or a boil
  must never change the answer, or a line just open would flash its colour on with every
  third set of a boil. For a line **with a colour**, wherever its ends are near enough for
  a wave or a boil to carry them across that distance (8 units and twice what the motion
  moves a point by), they go together too (`hold_what_the_fill_reads`). A bend never needs
  it: it turns every point about the first and leaves each as far from it as it was.

**A wave has only as much shape as the line has points.** A two-point line tilts; a line
with a point every 20 units is a zigzag against a 90-unit wave. A freehand stroke, which is
dense, waves smoothly.

## A group moves as one

A motion with `together: true` treats the whole group as one body. The group is the run of
a scene's children that share their outermost group — the run a group's entrance is
(`scene/playback.rs` › `unit_end`). The pivot and the box are the union of its members,
and every member gets the same matrix: a bird bobs as a bird.

- The group's motions are read off **the first member that has any**. The panel writes the
  same motion on every member, so any one of them says what the whole does.
- **The group is one stiff body, whatever it is made of.** As one, a `wave` is a `bob` and
  a `boil` is nothing — on a group of strokes too; no member's points are moved by the
  group's motion. A group told only to boil as one does not move, and is not among what
  moves. To boil or wave the strokes of a group, give each the motion without `together`.
- **A length is in the unit of the group's largest member** (`group_motion`). A group can
  hold things made at two depths, and how far it bobs must not depend on which of them is
  in front.
- An element's own motions, the ones without `together`, are applied first and in the order
  listed; then the group's. A wing flaps on a body that bobs.
- Every pivot is where the element is **at rest**: a second motion does not turn about
  where the first has put it.
- More than three motions are read as the first three.

## Entrances that move a thing into place

Four of the entrances travel rather than draw: Build, Drop, Slide, Grow
(`docs/reference/playback.md` › "Arriving without being drawn"). The painter asks one
function, `placed`, where an element is — its motion in front of its entrance — so the
element, its label and the gap cut under that label are all put by one matrix and never
disagree. And a thing does not jump when its entrance hands over to its motion: it is put
exactly where it rests at that moment, and takes the motion up from there ("What moves, and
when").

**The frame cuts off what the show moves.** Anything moving, or travelling in, is clipped to
its scene's frame even when it rests wholly inside it: a cloud drifts out past the edge, a
sign slides in from outside it. At rest and in an export nothing is clipped that was not
before.

**Three entrances neither draw nor travel** (`playback.md` › "Cut in, bit by bit,
uncovered", a fresh design of 2026-12-29): a thing cut in, or one part of a group in
pieces, is not there and then is, and an uncovered thing stands where it rests behind
one hard edge. `travels` is false for all three and `placed` has nothing to say of them,
so each takes its motion up from rest the moment it has arrived — which for a thing cut
in is the moment it appears.

**A thing that leaves stops moving because it is gone** (`playback.md` › "Things that
leave"): it is in the reveal at no progress, as a thing that has not begun is, so it has
no motion and is in no picture.

## The panel

In the Animate section, under the entrance and the joint's rows
(`docs/reference/playback.md`, `docs/reference/rig.md` › "The panel"), once **for each
motion** a thing has — up to three:

| row                                     | what                                                                                                                                                                                                                       |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "How it moves"                          | Stays still, then the twelve kinds: Sways, Bobs, Drifts, Ripples (`wave`), Swings, Flaps, Dances, Spins, Pulses, Trembles (`boil`), Talks, Blinks. Stays still is pressed when nothing is set, and takes every motion away |
| Speed (read aloud "Speed it moves")     | Slow, Normal, Fast. Only when it moves                                                                                                                                                                                     |
| Amount (read aloud "How much it moves") | Small, Normal, Big. Only when it moves, and not for a blink, which is one size                                                                                                                                             |
| "The whole group moves as one"          | a checkbox. Only when it moves and the selection is one whole group                                                                                                                                                        |
| Bends (read aloud "How it bends")       | Along its length, Not at all: `stiff`. Only where the engine says the motion has a line to bend                                                                                                                            |
| "On the other beat"                     | a checkbox: `offset` 0.5. Neither ticked nor clear for an offset a script wrote that is neither                                                                                                                            |
| "Only while it is going somewhere"      | a checkbox: `going`. On every motion's row. Under it, when nothing ever takes the thing anywhere, a line says it will stand still, and what would move it                                                                  |
| "+ It also…"                            | a second and a third motion: a row of kinds, then rows of its own and a Remove                                                                                                                                             |

The three rows are "How it moves", "How it also moves" and "A third way it moves". A
row writes its own motion and no other (`setMotionAt`): the first row's speed set with two
more under it leaves both. The ready-made ones — Steps, Walks, Sways, Breathes, Talks, Blinks and the rest —
are in `rig.md` › "Presets"; what Bends shows and when is in `rig.md` › "The panel".
The choices stand in two columns, so that no word is cut or broken in two in either
language at the panel's narrowest, 216 pixels; every word is in `animateWords.ts`
(`playback.md`).

**A pick in these rows while the scene is played from the panel is seen in the show**: it
is written and the show plays on, the scene held again from the start of its hold
(`rig.md` › "The panel"). With nothing playing, a choice of kind, Speed or Amount plays on
the thing itself for four seconds: pointed at or reached with an arrow key before it is
kept, and once when it is (`playback.md` › "Seen before it is kept").

A selection that does not all move alike has one row, presses nothing unless the first
kind is shared, and offers no second row and no "On the other beat": there is no one list
to show. Bends and the going box are the first motion's there, with nothing pressed and
neither ticked nor clear where the things differ. Picking a motion in it sets that one motion on all of them.

`prefers-reduced-motion` does not stop a played scene's motion: the person pressed Play.
Nothing in the panel itself animates. What a choice shows on the board does not either,
until "Show it" is pressed.

## In a story

The world tour (`docs/reference/stories.md`) is drawn by a script, and its pen
(`e2e/stories/worldTour/pen.ts`) writes the word and nothing else: `motion` on a stroke is
the stroke's own, `together(name, draw, enter, motion)` writes the group's on every member
with `together: true`, and `limb` draws a forearm and its hand as one stroke from the elbow.
What carries that hand when the arm above it moves is no longer the stroke: the forearm is
pinned to the upper arm (`docs/reference/rig.md` › "In a story"). An `offset` in it is
always the other beat, which is what the panel writes: the legs in Brazil are the same
swing, one leg half a cycle on, and Pip's eyes blink half a cycle after Mia's. Those legs
are `stiff`, as the ready-made Steps and Steps, other leg write them; and in Japan Mia
**walks**: Walks and Walks, other leg on hers, a small bob on her skirt, each `going`,
and one act that moves the skirt they are all pinned to (`stories.md` › "What it took").

## Known limits

- **At the end of a play everything stands still where it was.** The last moment stays on
  screen — a loop stopped part-way, an act's pose held — until the show is left or played
  again (`playback.md` › "Playing"). Nothing goes on moving once the show is over.
- **A loop is not at the same point of its cycle in a played show and in its export.**
  Neither starts it again at a scene, but a played flight takes the time it takes and an
  exported one a whole number of frames, and an export has no flight into its first scene
  (`playback.md` › "Known limits").
- **"Play this scene" starts the show's clock with the scene.** One scene played where it
  stands is a show of one scene: what an earlier scene's loops would be doing by then is
  not shown.
- **A motion is smooth in a scene that is in steps.** A scene's rhythm
  (`playback.md` › "The rhythm") puts what comes in on a beat and nothing else: a thing
  that bobs in a scene on twos is somewhere new at every picture, and so is a thing an
  act moves. A cut-out film that moves its pieces on the beat too is not made here yet.
- **Every motion is a loop.** A thing does the same thing for as long as its scene is held.
  What happens once — a head that turns, a hand that rises and stays — is an **act**
  (`docs/reference/rig.md`), with rows of its own in the same section. The one way a loop
  is stopped is `going`: it runs only while an act carries the thing somewhere.
- **A leg that trails bends both ways.** `joint.loose` turns a shin by how far the thigh
  was turned a moment ago, forwards as readily as back: nothing knows which way a knee
  folds.
- **`going` reads acts, and nothing else that moves a thing.** A cloud that drifts, an
  entrance that slides, a camera that flies are not going somewhere.
- **A wheel turns by how long, not by how far.** A spin that goes only while going turns
  at a spin's own speed for as long as the thing is going, whatever the distance and
  whichever way: it does not roll backwards on the way back, and a long slow travel turns
  it as fast as a short quick one. Its Speed is the one thing that says how fast.
- **A motion that waits to go and is never taken anywhere stands still.** The panel says
  so under its box (`rig.md` › "The panel"); a document written by something else is not
  told.
- **A grown group scales each member about its own base, and a popped one each about its
  own middle.** There is no box of the group in the reveal.
- **What a moment paints is the span from the first thing the show moves to the last, not
  the movers alone.** What stands still under the first and over the last is kept in two
  layers, as a drag keeps what it does not hold (`docs/reference/rendering.md` › "While a
  show is on"); what stands still **between** two movers is painted with them at every
  moment, because that is the only way it stays over the one and under the other. Two
  layers, not one a run: one thing bobbing among 2,000 paints one element a frame
  (`e2e/motionBudget.spec.ts`, 0.9 to 1.3 ms p95 where a full repaint was 7.0), and a
  story whose movers are spread through its stack paints most of what is on screen, as
  before: a held scene of the world tour paints 35 to 67 of the 54 to 77 things it shows,
  and its last sheet 295 of 330 (a probe on 2026-12-29, held by no test).
- **Under a moving camera a show is a full repaint a frame.** No layer is kept through a
  flight between two scenes, a pan or a zoom: each frame paints what is on screen, as it
  did before anything was kept, until the camera lands.
- **A scene costs what it holds, whatever of it is on screen.** Who moves and where is
  worked out for the scenes that can be seen and no other (`playback.md` › "What a picture
  works out"), but for the whole of each: one zoomed into still answers for everything in
  it. The frame clips and the cull go over the whole board at every frame.
- **A built piece passes in front of the one below it** on its way up: that is z-order.
- **An entrance is culled by the box at rest.** What a motion or an act moves is on screen
  where it is **shown** (`render/bounds.rs` › `intersects_viewport_shown`,
  `rendering.md` › "While a show is on"): a figure an act walks into the window is
  painted, and one it walks out is not. A thing still **coming in** — sliding, dropping —
  is not in that map yet, and is asked of where it will rest.
- **A line that a motion bends is given room, not measured.** Its box as shown is its box
  at rest grown by how far its furthest point has strayed, which is never too small and
  can be a few units too large: a frame it is painted in when it was just out of sight.
- **`sway` turns about the bottom of the element's own box** unless it has a joint. A leaf
  that sways by itself comes off its branch: give it a joint where it grows from
  (`docs/reference/rig.md`), a `swing`, which turns about its first point, or sway the
  group.
- **Amount does nothing for `spin`** (nor for `blink`, which has no Amount row), and the panel offers `wave` and `boil` on
  shapes they fall back on, and "as one" beside them on a group, where a wave is a bob and
  a boil nothing. The panel does not know the fallbacks.
- **"On the other beat" is half a cycle and nothing else.** Any other `offset` is a
  script's or an AI's; the rows keep it and show the box as neither ticked nor clear.
- **A mouth shuts towards its middle** unless it has a joint. `talk` and `blink` scale
  about the middle of the box, so a mouth drawn as a smile flattens rather than drops its
  jaw; given a joint at its hinge, it shuts towards that.
- **An element in no frame keeps a motion it was given and never plays it.** The panel
  shows it under a line that says so ("Only things in a scene are animated. Put a frame around it."); nothing moves. The
  story's pen writes none there (`pen.ts`).
- **A phone and a tablet set the first motion only**: "How it moves", Speed, Amount and "as one".
  A second and a third, and "On the other beat", are a desktop's, and are kept untouched
  there (`docs/reference/mobile.md` › "Animate and Scene").
- **The AI's sketch format does not carry `motion` or `enter`**
  (`apps/web/src/lib/mermaid/skeleton.ts`), nor do the MCP tools. An AI that writes a
  whole `.osidraw` document can, and both guides say how — the fields of an entrance, a
  motion, a joint and an act, and a two-piece arm worked through
  (`apps/web/static/ai-guide.md` › "Format C", `packages/ai-link/src/guide.ts` ›
  "Drawings that move"; `apps/web/src/lib/ai/prompt.test.ts` holds that document to the
  contract).

## Tests

- `engine/…/tests/ci_motion.rs` — the maths: the identity for a still element; every rigid
  motion at its quarter periods and back where it began a period later; the joint that does
  not move, and that it is the joint the rest turns about; amounts, speeds and depth; a
  group's one matrix, its unit at two depths in either order, and that as one a wave is a
  bob and a boil nothing; the wave's amplitude, its 90 units and its travelling crest; the
  bend; a filled loop made from the same points as its ink; closed at its own scale, and
  the fill's reading never changed by a motion; nothing at rest, nothing before arrival;
  at rest the moment it arrives and taken up along the smooth step, a bend by its angle,
  a group from its last member;
  a stiff swing and a stiff flap as one turn about the hinge with no point moved, the far
  end a rigid turn of where it was drawn, and what `bending` says of each kind; `stiff` and
  `going` stored only when true; `going_at` nothing before, all of it in the middle, nothing
  after, its ramps, its steepest millisecond, a short travel, what is and is not travel,
  cycles and the way back; a `going` motion's reach times it at the clock's own phase, and
  two legs opposite all through a walk; an act cut short by the next no longer going, and
  one that says the same place still on its way; `gone_at` as `going_at` added up, to the
  millisecond, through a hop, a cut-short act and cycles; a spin taken up with no
  millisecond that turns it a degree, arriving either side of the clock's half turn;
  two moments are two pictures, and two moments of one boil set are one; an offset as that
  share of a cycle on, for every kind at every speed, written only when said and kept by
  `set_motion`; a mouth open by its table through a burst it says and shut through one it
  does not, five bursts in seven; an eye shut for the last 160 ms of each cycle; the show's
  clock running the loops while the scene's draws things in and has them take their
  motion up.
- `engine/…/tests/ci_motion_paint.rs` — which entrances travel; one placement from a motion
  and an entrance, in that order; the frame's edge.
- `engine/…/tests/ci_playback.rs`, `ci_reveal.rs` — the four entrances' durations, a built
  group member by member, and where each is at a moment.
- `engine/…/tests/ci_entrances.rs` — that what is cut in, comes in pieces or is uncovered
  never travels and is never placed.
- `packages/contract/tests/element.test.ts` — the field accepted, refused when malformed or
  longer than three, never added; `stiff` and `going` carried through, refused when not a
  yes or a no, and never added.
- `apps/web/…/inspector.test.ts`, `shapeActions.test.ts` — the lists, and when each row shows.
- `e2e/motionPanel.spec.ts` — the rows write the field and read it back.
- `e2e/motion.spec.ts` — read off the canvas: what was told to move is another picture a
  moment later and what was not is the same one; at rest nothing moves and it is where it
  was drawn; a built group's first piece is in place while its last is not there, and a
  piece rises from below; a swinging stroke's joint stays put while its tip crosses over;
  a coloured loop that swings takes its colour with its line; a line that waves leaves
  nothing in the path cache, and a hundred moments of three waving things paint those
  three and never the box that stands still beside them.
  And the show's clock: the same moment of a scene at another moment of the show is
  another picture for what bobs, the same one for what is still, and the same two clocks
  again are the same picture.
- `engine/…/tests/ci_show_layers.rs` — what the painter keeps by: what a show moves and
  what is coming in are live, what has not begun is not, and none of it is a gesture sent
  to a peer; the kept layers' key from moment to moment, across an arrival, across a seek
  that moves nothing live, with a show on and off; an act looked at; where the span falls;
  a thing that moves only while going, and a leg pinned to it, live before it sets off;
  and what is on screen asked of where a thing is shown — what an act carries into the
  window handed to the painter with what is pinned to it, what it carries out not, and
  the moment that brings a thing into sight a new picture.
- `engine/…/src/render/bounds.rs` (unit) — a thing shifted, turned about a far point and
  bent, each on screen by the box it is shown in and off it by the same.
- `e2e/motionBudget.spec.ts` — 2,000 elements held in a scene with one of them bobbing: a
  moment paints one element and neither kept layer, inside one 60 Hz frame with no
  exception for CI; the same 2,000 with nothing moving are painted once.
- `e2e/showLayers.spec.ts` — movers and still things alternating eight times through the
  stack, against a full repaint of the same board: at each moment, held, sought back and
  on, under a moved camera, in a resized window, and at rest again when the show is over;
  an act looked at, in its pose over one box and under another, and put back exactly.
- `apps/web/…/scenePlayer.test.ts`, `export/videoExport.test.ts` — the show's clock as
  each host hands it on, every `show` recorded with its three arguments.
- `e2e/playback.spec.ts` — the show's clock on the canvas, played through a real flight: a
  drifting cloud of the first scene does not jump at the scene change, moves during the
  flight, stands still while paused, and is not where a clock started again would put it.
- `e2e/stories/worldTour.spec.ts` — a held Brazil is a different picture a moment later;
  the pyramid's first stone is laid before its cap; a mouth talks while its bubble is
  written, eyes blink and the clouds of an earlier scene still drift, on the show's clock;
  and Mia's walk in Japan — her feet apart and together while her skirt's act carries
  her, together from the moment she is on her mark, and the picture of her there the
  one a figure drawn there gives, looked at so closely that where she was drawn is off
  the screen.
- `e2e/rigByHand.spec.ts` — the same walk made with a mouse: `rig.md` › "Tests".
