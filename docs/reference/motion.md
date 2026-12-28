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
}
```

An element nobody set moving stores nothing, and a default is never written: a board saved
before this reads exactly as it did.

## Who owns what

The law holds: **the engine owns the render data**. Where a thing is at a moment is Rust.
The web app sets the word and owns the clock; it computes no position, no angle and no
curve in time.

| what                                                                  | where                                                               |
| --------------------------------------------------------------------- | ------------------------------------------------------------------- |
| the model, the tables, every matrix and every displaced point         | `engine/crates/draw-engine/src/scene/motion.rs`                     |
| who is moving at a moment, the clock, the edit, the selection's facts | `engine/…/src/engine/playback.rs`                                   |
| one placement for an element: its motion in front of its entrance     | `engine/…/src/render/reveal.rs` › `placed`                          |
| the frame's edge cutting off what the show has moved                  | `engine/…/src/engine/frame.rs` › `clip_what_the_show_moves`         |
| painting it: the matrix, and a line drawn from its displaced points   | `engine/…/src/wasm/paint.rs` › `PLACED`, `FRESH`, `replay_fresh`    |
| the binding and the wrapper                                           | `engine/…/src/wasm/playback_api.rs`, `engine/src/engine.ts`         |
| the field on the wire                                                 | `packages/contract/src/element.ts` › `motion`                       |
| the rows                                                              | `DrawInspector.svelte` › Animate; `inspector.ts`; `shapeActions.ts` |

`engine.setMotion(kind, speed, amount, together)` sets the selection's motion as one step of
undo. A `null` kind takes it away; a `null` speed, amount or together leaves that one as it
is. It **replaces** the element's list with one motion: the panel sets one, and a script or
an AI may write up to three in the document. It says nothing of the `offset` and takes none
away: the one the motion it replaces had is kept. `selectionStyle().enter` reads it back
(`motion`, `motionSpeed`, `motionAmount`, `motionTogether`, `motionMixed`).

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

In Rust the two-argument `set_playback(frame_id, t_ms)` stands, and
`set_playback_at(frame_id, t_ms, show_ms: Option<f64>)` is the one that takes both
(`engine/playback.rs`). The same two clocks twice are one picture, painted once; the same
`tMs` at another `showMs` is another picture as soon as something on screen loops.

## What moves, and when

- **Only what has arrived.** An element still coming in is not moving yet.
- **A thing takes its motion up; it does not snap into it.** It is drawn where it rests,
  and the clock did not wait for it — the moment it arrives a bob is some way up and a sway
  some way over. So for 400 ms (`SETTLE_MS`) its reach grows from nothing to what was said,
  along a smooth step (`taken_up`): every length, every angle and every share of its size is
  multiplied by it, and a bend is that share of its **angle**, so an arm is as long while it
  takes its swing up as it is at rest. A spin has no reach, and turns to where the clock has
  it by the shorter way round. A group takes its motion up from when the **last** of it
  arrived; a member's own from when that member did. What belongs to an earlier scene has
  long been there and moves in full.
- **Only what is in a scene.** An element in no frame never moves. What belongs to the scene
  being played or to an earlier one does; a later scene is blank paper.
- **The phase runs from the show's clock, not from the arrival**, all through taking it
  up too, so two things with the same motion move together — and the two dancers land on
  the same beat. (The scene's own clock, when the host gives no other: "Two clocks".)
- **A group waits for its last member.** A body does not bob away from a wing that is still
  being drawn.
- **A label rides its shape.** It takes its shape's matrix, even while it is still being
  written; a motion of its own is ignored.
- **`setPlayback` at a new moment is a new picture when something on screen has moved**:
  the engine works out what every mover is doing at the moment and compares it with the
  moment before (`engine/playback.rs` › `set_playback`). A moment that leaves every one of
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
  whose tip trails. Two points are a stick and swing as one.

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

## The panel

In the Animate section, under the entrance rows (`docs/reference/playback.md`):

| row                            | what                                                                |
| ------------------------------ | ------------------------------------------------------------------- |
| Moves ("How it moves")         | Still, then the twelve kinds. Still is pressed when nothing is set  |
| Pace ("How fast it moves")     | Slow, Normal, Fast. Only when it moves                              |
| Amount ("How much it moves")   | Small, Normal, Big. Only when it moves                              |
| "The whole group moves as one" | a checkbox. Only when it moves and the selection is one whole group |

A selection that moves in more than one way presses nothing and offers no Pace or Amount:
there is no one kind to say. Picking a motion sets it on all of them.

`prefers-reduced-motion` does not stop a played scene's motion: the person pressed Play.
Nothing in the panel itself animates.

## In a story

The world tour (`docs/reference/stories.md`) is drawn by a script, and its pen
(`e2e/stories/worldTour/pen.ts`) writes the word and nothing else: `motion` on a stroke is
the stroke's own, `together(name, draw, enter, motion)` writes the group's on every member
with `together: true`, and `limb` draws an arm and its hand as one stroke from the shoulder,
because a stroke that swings turns about its first point and a hand drawn apart would be
left in the air.

## Known limits

- **The player does not pass the show's clock yet.** The engine takes it ("Two clocks"),
  and with it nothing starts again when a scene does. But `scenePlayer.ts` and the video
  export still call `setPlayback(frameId, tMs)` with the scene's clock alone, and do not
  tick during a flight — so on screen what is still moving from an earlier scene still
  jumps back to where its motion begins, until they hand `showMs` on and keep showing the
  next scene at 0 while the camera flies. At the end of a play the last scene stands
  still: the show is over.
- **Every motion is a loop.** A thing does the same thing for as long as its scene is held.
  What happens once — a head that turns, a hand that rises and stays — is an **act**
  (`docs/reference/rig.md`), which the engine has and the panel does not yet.
- **A grown group scales each member about its own base, and a popped one each about its
  own middle.** There is no box of the group in the reveal.
- **One thing moving repaints the whole picture at every new moment.** A new picture is a
  full repaint of everything on screen: nothing like the layers a drag keeps is kept for
  what stands still beside a mover. `e2e/motionBudget.spec.ts` holds the cost inside a 60 Hz
  frame for 2,000 elements with one of them bobbing; it is many times a pan of the same
  board all the same.
- **A built piece passes in front of the one below it** on its way up: that is z-order.
- **Culling uses the box at rest.** A thing that rests off screen is not painted even when
  its motion or its entrance would bring it on.
- **`sway` turns about the bottom of the element's own box** unless it has a joint. A leaf
  that sways by itself comes off its branch: give it a joint where it grows from
  (`docs/reference/rig.md`), a `swing`, which turns about its first point, or sway the
  group.
- **Amount does nothing for `spin` or `blink`**, and the panel offers `wave` and `boil` on
  shapes they fall back on, and "as one" beside them on a group, where a wave is a bob and
  a boil nothing. The panel does not know the fallbacks.
- **The panel has no row for `offset`.** A script or an AI writes it; the rows keep it.
- **A mouth shuts towards its middle** unless it has a joint. `talk` and `blink` scale
  about the middle of the box, so a mouth drawn as a smile flattens rather than drops its
  jaw; given a joint at its hinge, it shuts towards that.
- **An element in no frame keeps a motion it was given and never plays it.** The panel
  shows it; nothing moves. The story's pen writes none there (`pen.ts`).
- **A phone and a tablet have no Animate rows**, as for the entrances.
- **The AI's sketch format does not carry `motion` or `enter`**
  (`apps/web/src/lib/mermaid/skeleton.ts`), so the AI guides do not offer them. An AI that
  writes a whole `.osidraw` document can.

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
- `packages/contract/tests/element.test.ts` — the field accepted, refused when malformed or
  longer than three, never added.
- `apps/web/…/inspector.test.ts`, `shapeActions.test.ts` — the lists, and when each row shows.
- `e2e/motionPanel.spec.ts` — the rows write the field and read it back.
- `e2e/motion.spec.ts` — read off the canvas: what was told to move is another picture a
  moment later and what was not is the same one; at rest nothing moves and it is where it
  was drawn; a built group's first piece is in place while its last is not there, and a
  piece rises from below; a swinging stroke's joint stays put while its tip crosses over;
  a coloured loop that swings takes its colour with its line; a line that waves leaves
  nothing in the path cache.
  And the show's clock: the same moment of a scene at another moment of the show is
  another picture for what bobs, the same one for what is still, and the same two clocks
  again are the same picture.
- `e2e/motionBudget.spec.ts` — 2,000 elements held in a scene with one of them bobbing:
  every moment a full repaint, and inside a 60 Hz frame.
- `e2e/stories/worldTour.spec.ts` — a held Brazil is a different picture a moment later;
  the pyramid's first stone is laid before its cap.
