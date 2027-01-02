# Playback: a board played as a video

`CLAUDE.md` points here. A board can be played scene by scene, each element coming in as if
drawn by hand. **No oracle**: Excalidraw animates nothing, so this is a fresh design, built
on the presentation (`docs/reference/presentation.md`) and recorded by the recorder
(`docs/reference/recording.md`). What a thing does once it has arrived — a cloud that
drifts, a wing that flaps — is `docs/reference/motion.md`.

Playback hides the contents of other presentations and prepares the next scene in its own presentation. A drawing shown in two must be copied or kept outside a frame. See [Several presentations on one board](videos.md).

## The one idea

**A scene is a frame, and a scene's timeline is its children entering one after another in
the order they were drawn.** Array order is creation order and z-order
(`docs/reference/zorder.md`), so a board she drew top to bottom plays top to bottom with
nothing set. The settings are the three ways to depart from that.

| setting                                                 | where      | what it changes                                                                                        |
| ------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------ |
| How it appears: Drawn, Fades in, Pops up, Already there | an element | how it comes in. Drawn traces it; Already there is there from the scene's first moment                 |
| How it appears: Rises, Falls, Slides in, Grows          | an element | it arrives whole, and moves into its place (below)                                                     |
| How it appears: Scribbled in                            | an element | it is there whole and covered, and a scribble uncovers it (below)                                      |
| How it appears: At once, Bit by bit, Uncovered          | an element | it is simply there at its turn; a group's parts one at a beat; uncovered by one hard edge (below)      |
| From: Left, Right, Top, Bottom, Round                   | an element | the side a thing Uncovered is uncovered from                                                           |
| Start: In turn, Together with the one before            | an element | whether it waits for the one before it, or starts with it                                              |
| Speed: Slow, Normal, Fast                               | an element | how long its entrance takes                                                                            |
| How long it stays: Stays, Leaves after                  | an element | whether it is gone again, and how long after it arrived ("Things that leave")                          |
| Stays for                                               | a frame    | how long the finished scene is held before the next, and never less than what happens once in it takes |
| its sentence, and its words                             | a frame    | what is said over it, and the length that comes to ("How long a scene lasts")                          |
| To go to the next scene: Camera glides, Cut             | a frame    | how the scene gives way: the presentation's flight, or at once                                         |
| Rhythm: Smooth, In steps                                | a frame    | whether everything in it comes in smoothly, or a step at a time on a beat ("The rhythm")               |
| Everything here appears                                 | a frame    | how its things enter when they do not say: in place of Drawn                                           |
| Drawn with                                              | the film   | nothing, a pen, or a hand holding one, seen drawing it ([`hand.md`](hand.md))                          |

And one way to say the order apart from the stack: a scene drawn **in pieces**, one key
between two of them and pauses where she asks ([`pieces.md`](pieces.md)).

An element nobody has animated stores nothing. A board saved before any of this reads
exactly as it did.

**The words are in one place.** What each row and each choice is called, in English and in
French, is `apps/web/src/lib/draw-chrome/animateWords.ts` (`ANIMATE_WORDS_EN`,
`ANIMATE_WORDS_FR`), and the lists of `inspector.ts` are built from it. A choice says what a
thing does and not what to do to it, so it is not the engine's word: "Rises" writes `build`,
"At once" writes `cut`. Below, a name in bold is the engine's idea, with the panel's word
beside it where the two differ.

## Who owns what

The law holds: **the engine owns the render data**. What a scene looks like at a moment,
how long an element takes, and how long a scene lasts are all Rust. The web app owns the
clock and nothing else, as it does for the presentation's flight.

| what                                                                          | where                                                                                         |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| the timeline: who enters when, for how long                                   | `engine/crates/draw-engine/src/scene/playback.rs`                                             |
| how long a scene lasts: the one rule                                          | `engine/…/src/scene/length.rs`                                                                |
| drawing part of something: an outline so far, a stroke so far, a text so far  | `engine/…/src/render/reveal.rs`                                                               |
| where a thing that is built, dropped, slid or grown is at a moment            | `engine/…/src/render/reveal.rs` › `arrival`, `placed`                                         |
| what a scribble has uncovered of a thing, and whose box it crosses            | `engine/…/src/render/reveal.rs` › `scratch_marks`, `scratch_boxes`                            |
| what an uncovering edge has passed; the lines of a text that comes bit by bit | `engine/…/src/render/reveal.rs` › `wipe_clip`, `partial_lines`                                |
| what of a picture is uncovered so far: along its plan, or by a scribble       | `engine/…/src/render/reveal.rs` › `uncover`, `scribble`                                       |
| a picture's plan as it is kept, and the order it is drawn in                  | `engine/…/src/scene/draw_plan.rs`                                                             |
| which pictures want a plan, and keeping one                                   | `engine/…/src/engine/picture_plan.rs`                                                         |
| reading a picture's plan off its pixels                                       | `engine/crates/draw-trace/src/plan` (in the tracer's worker)                                  |
| having the plans read: when, and waiting for them                             | `apps/web/src/lib/draw-chrome/drawPlans.ts`                                                   |
| a scene's step, and the moment a stepped scene shows                          | `engine/…/src/scene/playback.rs` › `scene_step_ms`, `on_step`                                 |
| the moment on screen, and the two edits                                       | `engine/…/src/engine/playback.rs`                                                             |
| which scenes are worked out for a picture, and the answer kept for it         | `engine/…/src/engine/seen.rs`                                                                 |
| painting an element so far                                                    | `engine/…/src/wasm/paint.rs` › `REVEAL`, `replay_traced`                                      |
| the fields on the wire                                                        | `packages/contract/src/element.ts` › `enter`, `scene`                                         |
| Play and a moment of a scene, at the top of its rows                          | `ScenePlayRow.svelte`; `video/scrub.ts` (`make-a-video.md`)                                   |
| the two clocks: play, pause, on to the next scene                             | `apps/web/src/lib/draw-chrome/scenePlayer.ts`                                                 |
| the rows                                                                      | `AnimateRows.svelte`, `SceneRows.svelte`; `inspector.ts`                                      |
| a choice seen on the board: what is on it at a moment, and for how long       | `engine/…/src/engine/animate_preview.rs`                                                      |
| … its clock, its states and its Undo; the engine and the browser it is given  | `animatePreview.ts`; `previewHost.ts`                                                         |
| … a row that can be pointed at and walked with the arrows; the line           | `ChoiceRow.svelte`, `choiceRow.ts`; `PreviewLine.svelte`, `previewLine.ts`, `previewWords.ts` |
| the rows on a phone and a tablet                                              | the same two, through `ShapeActionRows.svelte` (`mobile.md`)                                  |

`engine.setPlayback(frameId, tMs, showMs)` shows a scene as it looks `tMs` after it began,
`showMs` after the show did. The third is the show's own clock: it runs what loops and
draws nothing in (`docs/reference/motion.md` › "Two clocks"). The player and the export
both hand it on ("Playing", "Export" below).
**It writes nothing**: no element changes, no step of undo, no event, nothing synced or
saved. It is session state like the eraser's marks, and painted the same way: a revision
the cached layer is keyed on (`render/scroll.rs` › `chrome_digest`). What is coming in and
what moves is painted afresh at each moment over two kept layers of what stands still
(`docs/reference/rendering.md` › "While a show is on"). `clearPlayback()` ends
it. What has arrived is not in the reveal map at all and is painted as it always is, so a
scene at its end is the scene, byte for byte.

## How a thing is drawn in

**Drawn in, never faded in.** A colour that brightens from nothing is a fade, and a fade is
the one thing a hand cannot do. Everything Drawn can trace or lay down, it does at full
strength, a part at a time.

- **A shape**: its outline traced first, as a hand would, and its fill laid in under the
  end of that, so a shape is never a block of colour with no edge.
- **A colour** (a solid fill): brushed in with a marker — six slanted sweeps across the
  shape, the first going out and the next coming back, each at full strength where it has
  been (`render/reveal.rs` › `brush_sweeps`). The painter clips the fill to the sweeps.
- **A hatching** (hachure, cross-hatch, zigzag): drawn stroke by stroke, in the order rough
  laid them (`sketch_so_far`).
- **A stroke, a line, an arrow**: along its length. An arrow's head goes on once its line is
  drawn. **A freehand loop with a colour** is a shape: its line is traced, then its colour
  is brushed in under it (below).
- **A text**: letter by letter, **each where it will stay**. A centred or a right-aligned
  line begins where the whole of it will (`render/lettering.rs` › `text_plan`, with the width
  of the finished line), so what is written does not slide while it is written. The canvas
  centres what it is handed, and it was handed the letters so far. A line written from right
  to left still slides: its letters so far would have to end where it begins.
- **A label**: written letter by letter **once its shape is drawn** — a speech bubble, then
  what is said in it — and what comes next waits for its last letter. Under a shape that
  fades or pops in, it does as its shape does.
- **A picture** someone brought in: uncovered along the lines a pen would have drawn it
  with, then its colours brushed in — or, when it has no lines, by a marker scribbling
  across it ("A picture is drawn in", below). Never faded.
- **A page, a note**: nothing to trace, so Drawn fades them in.

### Arriving without being drawn

Drawing a line little by little is one way to bring a thing in. Four entrances bring it in
**whole and opaque, and move it into its place** — as Fades in and Pops up are entrances of a
finished thing, not tracings of one.

| How it appears      | what                                                                                                                                                                    | how long |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Rises (`build`)     | rises into place from below, by its own height and 24 units more, easing out. Over the first quarter it goes from clear to opaque, so it does not show under the ground | 420 ms   |
| Falls (`drop`)      | falls into place from 260 units above and bounces once                                                                                                                  | 520 ms   |
| Slides in (`slide`) | comes in from 320 units to the left, easing out                                                                                                                         | 420 ms   |
| Grows (`grow`)      | grows from the middle of the bottom of its box as it stands, turned or not, to 6% over its size and back                                                                | 420 ms   |

- **A group that is built is built piece by piece.** Its members go one after another, end
  to end, in the order they are in — put the bottom course first — each for an equal share,
  the whole of it in 1,100 ms (`GROUP_BUILD_MS`) and never slower than its members one by
  one. The same for a group that drops.
- **A group that slides or grows goes together**, every member over the same moment, as a
  group that fades does. Each member grows about its own base: for these the reveal
  carries no box of the group (a scratch has one: "Scratched out").
- **"Its box" is the box as it stands**, for the height a built thing rises by and for the
  base a grown one grows from alike (`render/reveal.rs` › `arriving`). A thing turned on its
  side or on its head still comes up from the ground under it. A motion's pivot is the
  other way about: a sway turns about the thing's own base, turned with it.
- **A label travels with its piece**: it has its shape's cue and goes as far as the shape
  does.
- **The scene's frame cuts it off.** What starts outside the frame — a sign sliding in — is
  not seen until it crosses the edge (`engine/frame.rs` › `clip_what_the_show_moves`).
- A length is in drawing units and is multiplied by the element's unit, like every other
  (`docs/reference/dynamic-size.md` › "Depth").

Where the thing is at each moment is `render/reveal.rs` › `arrival`, pure and tested
natively. The painter asks `placed` for one matrix, the entrance's with any motion in front
of it (`docs/reference/motion.md`).

### Scratched out

**Scratch** (`scratch`, "Scribbled in" in the panel) is neither a tracing nor a journey. The whole thing — its line, its colour, its
label — is there from the first moment, at full strength, and **covered**; a scribble going
back and forth across it uncovers it, as a coin does a scratch card.

- **Nine passes**, slanted, side by side across the thing's box from its top left to its
  bottom right: the first going out and the next coming back, each a ninth of the way
  across and a tenth of that over, so no paper shows between two. The pass under way
  reaches as far as it has got. `render/reveal.rs` › `scratch_marks(width, height, progress)`
  gives the four-cornered marks so far, pure and tested natively, as `brush_sweeps` gives a
  marker's.
- **The painter clips the thing to the marks** (`wasm/paint.rs` › `paint_elements_faded`)
  and changes nothing else about it: what a pass has crossed is the drawing as it is, and
  what none has is paper. Never a tint: a strength is a fade.
- **700 ms** (`SCRATCH_MS`), whatever is scratched and however long its line; Slow and Fast
  as for every entrance.
- **A group is scratched out as one.** Every member, and a label on one, comes in over the
  same moment, and the scribble crosses **the box of all of it** — `scratch_boxes` gives
  each member that one box — so one scribble uncovers the whole drawing, not nine small
  ones a stroke of it each. This is the one entrance whose reveal has a box of the group.
- **The box is the one it rests in**, turned or not, and six units and a line's width over
  on every side, so the last pass leaves no edge of a line still covered. It does not
  travel (`travels` is false for it), and its motion does not begin until it has arrived.
  The marks are laid across the box **where it is drawn**: of the entrances it is the one
  that does not go with what a thing is pinned to (`docs/reference/rig.md` › "Known
  limits").

### A picture is drawn in

**A fresh design, 2026-12-29; no oracle** — Excalidraw animates nothing. It is what the
tools made for whiteboard videos do with a picture someone brings in (Doodly's draw path,
VideoScribe's reveal stroke), worked out by the app instead of clicked in by hand.

A picture has no strokes to trace. So it is **whole from the first moment and covered**,
as a scratched thing is, and uncovered by a **fat line** laid along the way a pen would
have drawn it. What is under the line is the picture itself, at full strength; nothing is
re-drawn, so what ends on the board is the picture as it was, pixel for pixel
(`e2e/drawnIn.spec.ts`).

- **Its plan** is that way: the picture's marks as strokes along their middles, and its
  colour areas as outlines, thing by thing in the order a hand would take them. It is
  read off the picture's pixels by the tracer, in its worker
  ([`vectorize.md` › The line plan](vectorize.md#the-line-plan)), and **kept with the
  picture** — `drawPlan` on the element, a text the engine packs
  (`scene/draw_plan.rs`). Kept and not worked out again at play time so that **every
  machine draws the picture in the same order**: two browsers do not bring a picture
  down to the very same pixels, and would not read the very same plan.
- **An SVG's plan is its own paths**, and nothing is traced
  ([`images.md` › An SVG's own shapes](images.md#an-svgs-own-shapes)): each line along
  itself, each colour's edge and then the colour, in the order the file has them. The
  order departs from the file's in one way, and what is drawn from the paths in another,
  both because what is uncovered is the **finished** picture, where the shapes already lie
  over one another (`scene/svg_shapes.rs` › `SvgShapes::lines`):
  - **a colour waits for everything that lies on it.** The sky is the first thing in most
    files; laid in first it would show the whole landscape in one go. So a face is
    outlined, its eyes are drawn, and it is coloured round them, and the sky comes last. The
    three other orders keep to this too (`scene/draw_plan.rs` › `in_order`).
  - **a line is drawn only where it is seen**: not behind a shape that hides it, and not
    where the edge of a colour that fills the picture's corner — a sky, a ground — is only
    the edge of the picture. An outline that merely touches that edge is drawn all round.

  Two kinds of SVG are read as pixels are instead. **Line art written as outlines** — each
  line a thin filled shape, as font and logo tools write it — would have a pen go round
  both edges of every line; the tracer finds the middles. And more than 1,500 sub-paths is
  no drawing.

- **A line is drawn**, at an even speed along the whole of the pen's way: each thing's
  lines, then that thing's colours, then the next thing. A line of the plan is laid a
  quarter wider than the widest its mark was measured, and a pixel and a half more, so a
  mark's soft edge is under it too (`render/reveal.rs` › `uncover`, `Uncovered`).
- **A colour is brushed in** by the marker's six slanted sweeps across its box
  (`brush_sweeps`), shown where the area's outline and the sweeps both are. That is two
  clips and one painting of the picture: a see-through picture is not painted twice.
- **What the plan missed comes up at the end.** A plan covers marks; a soft shadow, a
  mark too small to plan and the paper's own tone are in no line. Over the last tenth of
  the entrance (`PLAN_DRAWN_BY`) the rest of the picture comes up round what is drawn. The
  two are put together on a canvas of their own and laid on the board as one
  (`wasm/paint.rs` › `paint_coming_up`): painted one over the other, a picture that lets
  anything through was darker where it was drawn, until the entrance ended
  (`e2e/pictureStates.spec.ts`).
- **How long**: 0.6 ms for each unit of the pen's way, as a stroke takes, and never under
  0.6 s nor over 2.4 s (`MIN_PICTURE_MS`, `MAX_PICTURE_MS`). Slow and Fast as for every
  entrance.
- **With no plan it is scribbled in**: a marker goes back and forth across its box in
  slanted rows a fourteenth of its longer side apart, 1.3 rows wide so no hairline is left
  between two, from the top row down, 900 ms (`scribble`, `SCRIBBLE_MS`). That is a
  picture whose plan has not been read yet — for the half second that takes — and a
  **photograph**, which has no paper and no line: its plan says so, and it is scribbled
  in for good. It is also **a traced picture**: a group every member of which is a flat
  colour with no line round it (what Vectorize's editable shapes are) has nothing to draw
  it along, and laid down colour by colour it comes in as a pile of patches. Such a group
  is scribbled in as one, over the box of all of it (`scene/playback.rs` ›
  `is_flat_picture`; the engine's own name for that entrance is `EnterKind::Scribble`,
  which nobody can say and nothing stores).
- **The order** a picture's plan is drawn in is its entrance's (`enter.order`): **As it
  comes** — the plan's own, one thing at a time as a page is read, the pen taking the
  nearest stroke next — **Left to right**, **Top to bottom**, or **Outside in**. The
  three sort the picture's things, and each thing's lines, by where they begin; a thing's
  colour still follows its own lines. As it comes is what nothing said means and is not
  stored. The row is offered for a picture drawn along its lines and for nothing else
  (`inspector.ts` › `drawsInOrder`): a scribble has no line to take in any order.
- **Who reads the plans.** The engine says which pictures want one
  (`picturesWantingPlan`): those a scene **draws in**, that have none. A picture in no
  scene, or one that fades or pops in, wants none, so a board of photographs costs
  nothing. The web app has each read once, one at a time, a moment after the board last
  changed (`drawPlans.ts` › `PlanMaker`), and hands the answer to the engine
  (`setDrawPlan`), which refuses it while something is being dragged or played — the
  maker asks again — or while somebody else has the picture selected: it is wanted again,
  and given what was read, once they let go. Otherwise the engine keeps it: **stamped**, so
  it is saved and sent like any edit, and **no step of undo**. An undo of an older step, and a peer's copy made
  before the plan reached them, do not take it away: it is read off the picture, which
  has not changed (`clipboard.rs` › `inherit_picture`).
- **The video waits.** A picture still waiting for its plan would be scribbled in here
  and drawn along its lines on the next machine, and its scene would be a different
  length. The export waits for every plan before it asks how long a scene is
  (`DrawSurface.svelte` › `exportVideo`, `PlanMaker.settled`), and gives up on a picture
  that cannot be read or taken rather than wait for good.

A plan is the picture's however its element is sized, turned or mirrored: every point of
it is a fraction of the picture, and a line is as fat in a box pulled out of shape as it
was in the picture (the mean of the two ways it was pulled).

### Cut in, bit by bit, uncovered

**A fresh design, 2026-12-29: no oracle, and beyond the pace below.** Everything above
draws a thing in or carries it in, which is what a whiteboard video does. A cut-out film
does neither: every piece of it is simply **there**, whole, at its turn, on a beat. These
three entrances are that film, and with a scene's rhythm ("The rhythm") they are all of it.

- **Cut in** (`cut`, "At once" in the panel): not there before its turn, and all of it at it. Never a part of it,
  never a strength of it. It takes no time; what comes next comes one gap later. A group
  cuts in as one, its labels with it. Slow and Fast change nothing: there is nothing to be
  slow about.
- **Bit by bit** (`pieces`): **a group's parts one at a beat**, in the order they are in,
  each cut in at its own turn — the first at the group's. A beat is the gap between two
  entrances: 90 ms, and in a stepped scene one step. Slow is 1.8 beats (two steps), Fast
  half a beat (one step: never less).
  - **A group inside the group is one part**: the two strokes of an eye, grouped, arrive
    together. A part is a run of members that share the group one in from the outermost.
  - **A label is on its part.**
  - **A text on its own comes line by line**, its first line at its turn. A line is whole
    or not there (`partial_lines`); the lines are the text's own, as it is stored. A text
    inside a group is one part like any other.
  - **One thing that is not a text is one part**: a picture set to come bit by bit cuts in.
    It is for things drawn or brought in separately; for one picture, Uncovered.
  - Nothing travels and nothing is traced: a reveal of a part is 0 or it is not in the map.
- **Uncover** (`wipe`, "Uncovered"): the whole thing is there from the first moment and covered, as a
  scratched thing is, and **one hard edge** uncovers it — from the left, the right, the
  top or the bottom, straight across; or **going round**, what a clock's hand has passed
  since twelve about the middle of its box, so a quarter of the way is exactly the top
  right quarter (`wipe_clip`). The painter clips the thing to that outline and changes
  nothing else about it: what the edge has passed is the drawing at full strength, and
  what it has not is paper.
  - It takes **four beats** (`WIPE_BEATS`): 360 ms in a smooth scene, and four steps in a
    stepped one — so there it comes in four chunks, and going round, in the four quarters.
  - **A group is uncovered as one**, over the box of all of it, from the side its first
    member says; the box is the one a scratch uses, at rest and a little over, and like a
    scratch it does not go with what a thing is pinned to.
  - The side is `enter.from`, and the left is what nothing said means. It is kept through
    a change of entrance — a thing told to come from the top and then to fade still says
    the top, for when it is uncovered again — and read by no other entrance.

### The pace

**Measured, not chosen.** The timings are the ones of the series the look is modelled on,
read off one episode at five frames a second (`docs/reference/stories.md` › "What the
episode does"): a drawing is on the page in a fifth to a half of a second, a keyword is
written in under half of one, and a scene is built in a second or two and then held. The
first numbers here were a guess at "drawn by hand", and a scene spent five sixths of its
time being built — the wrong way round.

| what                              | how long (`scene/playback.rs`)                    |
| --------------------------------- | ------------------------------------------------- |
| a shape, outline and fill         | 450 ms                                            |
| a stroke, a line, an arrow        | 0.6 ms a unit of length, between 150 and 1,200 ms |
| a text                            | 30 ms a character                                 |
| **a group, the whole of it**      | **450 ms**                                        |
| a fade, a pop                     | 350 ms, 280 ms                                    |
| a build, a slide, a grow; a drop  | 420 ms; 520 ms                                    |
| a scratch                         | 700 ms                                            |
| a group that is built or dropped  | 1,100 ms, the whole of it                         |
| a thing cut in                    | none: it is there at its turn                     |
| a group in pieces                 | one part a beat: 90 ms, or one step               |
| an uncover                        | four beats: 360 ms, or four steps                 |
| between one entrance and the next | 90 ms; in a stepped scene, one step               |
| Slow, Fast                        | 1.8 times, half                                   |

With a pen seen drawing it a film is a little slower: [`hand.md` › The time it
takes](hand.md#the-time-it-takes).

**A group is one entrance.** A drawing is many strokes and arrives as one thing: a run of
a scene's children that share their outermost group is drawn end to end with no pause, each
member for the share of the time its own length is of the whole, the lot in 450 ms — and
never slower than its members one after another would be. The first member says how the
group enters (its kind, its speed, whether it waits); a group that fades or pops does so
as one. A label is written inside its shape's group. So a figure of twenty strokes she
draws and groups (Ctrl+G) arrives like one of theirs does, in half a second, where stroke
by stroke it took six.

**A colour with no line** — a wash — is laid in from the first moment of its entrance: it
has no outline to wait for (`render/reveal.rs` › `laying_in`).

### The rhythm

**A fresh design, 2026-12-29.** A scene is **smooth**, as every scene was, or **in steps**:
its frame says how many pictures of the video one step lasts (`scene.step`, 1 to 12), and
then everything in it comes in a step at a time.

- **A step is a count of pictures, not of milliseconds.** That is the one length that is
  the same in every picture of an exported video: a step of 80 ms in a video of thirty
  pictures a second is two pictures and three by turns, which is what the first film
  rebuilt here could not be rid of. What a step comes to in time is the count over the
  rate the scene is shown at (`step_ms`, `scene_rate`).
- **Every entrance begins on a step and takes a whole number of them**: the number
  nearest what it takes in a smooth scene, and never fewer than one. The gap between two
  entrances is one step, in place of 90 ms.
- **The first step's worth is there at its turn**, so no step shows nothing new. A line
  of four steps is a quarter drawn on its first, half on its second, whole on its fourth;
  words land a few letters a step; an entrance of one step is a thing cut in. In the
  timeline this is a cue's `lead`: how much of the entrance is behind it at its turn.
- **All through a step the picture is the same one.** The engine asks its timeline about
  the moment the step began (`on_step`), with a millionth of a step's slack so that the
  picture a step begins on — whose time is its number over the rate, in floating point —
  never falls a hair before it.
- **Only what comes in is stepped.** What moves once it has arrived (`motion.md`) and
  what a thing does once (`rig.md`) go by the clocks as they are.
- A group that is drawn is still one entrance: the whole of it in whole steps, its
  members end to end inside them.

**The rate is the film's.** A step needs a number of pictures a second, and that is the
one the video is downloaded at: `scene.rate`, 24, 25, 30 or 60, chosen in the Download
step (`export.md` › "Download"). It is one number for the whole film, written on every
frame by one call (`engine.setFilm`), and a frame made later takes it from those there are
(`engine/film.rs` › `join_film`). Nobody having chosen, it is **30** (`PICTURES_A_SECOND`)
and a step of two is 67 ms; at 25 the same step is the 80 ms a cut-out film moves on. It
is read in one place, `scene_rate`, and the export asks the engine for the same number
(`filmFacts`), so a step is a whole number of the file's pictures at every rate.

**Everything here appears** (`scene.enter`) is the other thing a frame says of all it
holds: how a thing enters that does not say how itself, in place of being drawn. A thing's own
"How it appears" shows what its scene says until it says otherwise, and stores nothing for it.
A thing told to be **drawn** keeps the word (`enter.kind: "draw"`), in every scene: what
the scene says later is not what was chosen here
(`ci_entrances.rs` › `draw_chosen_by_hand_stays_when_the_scene_is_told_something_else_later`).
What says nothing of its own is not stored: in turn, at a normal speed, an order as it comes,
a side a thing is uncovered from anyway (`Entrance::without_defaults`). Neither row is shown
for a scene whose things are all there at once.

### Things that leave

**A fresh design, 2026-12-29.** A thing stays to the end unless it is told otherwise:
`leave: { kind: "cut", stay }` and it is **gone `stay` milliseconds after it has
arrived**, at once, as it would have been cut in. A card that flashes by used to cost
three of a thing's eight acts.

- Its stay is counted from its **arrival**, the end of its entrance; for a group, from
  when the last of it arrived, so a drawing leaves as it came, as one. A label goes with
  its shape: a stay set with only the label selected is its shape's, as every Animate row
  is (`engine/playback.rs` › `entering_selection`).
- When it does not say how long, 1,200 ms (`DEFAULT_STAY_MS`), which is not stored. The
  longest is ten minutes.
- **In a stepped scene it stays the whole number of steps nearest that, and never none.**
  A card told to stay 0.12 s on ones is gone three pictures later at twenty-five a
  second, and four at thirty.
- **Leaving holds nothing up.** What comes next comes a gap after the thing arrived, not
  after it left; and a scene is no longer for a stay that outlasts it.
- **A scene that is over is over for all it held**: what was told to leave is not there
  in the scenes after its own, however long it was to stay.
- A thing that has left is not painted: it is in the reveal at no progress, as a thing
  that has not begun is.

### A freehand loop with a colour is filled

Ported from the oracle, which this project had left out: a `freedraw` whose last point is
on its first and that has a `backgroundColor` is filled, under its ink
(`packages/element/src/shape.ts@1118751f:245-251, 978-989` — a rough curve through the
points simplified to 0.75, with `stroke: "none"`). It is what puts a flat colour under a
hand-drawn outline: a face, a dress, a wash of sky. `render/shape.rs` › `unit_drawable`;
the SVG export writes the same points as a `<polygon>` under the `<polyline>`.

### A stroke that carries its own width is drawn in at that width

A freehand stroke with `pressures` (`docs/reference/drawing.md` › "A stroke carries its own
width") is traced as wide, place for place, as it will be when it is whole: the part drawn
so far has a pressure for each of its points, and the nib — the point between two samples
it ends on — the pressure that far between theirs (`render/reveal.rs` ›
`partial_pressures`). Its far end is round while it is drawn, as its end will be: the nib
of a marker. A stroke with none is traced as it always was.

### A freehand line keeps its corners

**Where ours departs from the oracle, and why.** The oracle fills a freedraw from the
outline `perfect-freehand` gives it, smoothed through the half-way points of that outline
(`getStroke` and `getSvgPathFromStroke`,
`packages/element/src/shape.ts@1118751f:1236-1244, 1323-1344`). That outline is dense — a
point every half a nib or so (`smoothing: 0.5`) — so the smoothing rounds a corner off by a
pixel. Ours is **simplified first**, to a third of a device pixel at the zoom it is drawn
for (`render/path_data.rs` › `freehand_outline`), which is what keeps a board of
thousands of strokes inside a frame; and a curve through the half-way points of a simplified
outline rounds each point off by as much as its neighbours are far. A line a hand drew is
never straight, keeps its points, and comes out as it should. A loop made of straight runs
— a house, a door, a gate — was reduced to its corners, and each was cut off from the
middle of one side to the middle of the next; the two sides of the line, simplified apart,
kept different points, so the line was thick here and thin there; and the colour, rough's
spline through the same few points, bulged past it.

So a corner is found, kept, and gone through:

- **A corner** (`freehand.rs` › `corners`) is a sample where the line turns by more than
  50° (and by no more than 170°: past that it is doubling back on itself), comes in
  straight or goes out straight (the sample next to it on one side turns by no more than
  5°), and turns at least twice as far as the sample on its other side. The last two are
  what tell it from **a curve drawn with few samples** — a small circle is six samples
  turning 60° each — which is most of what turns that sharply, and which stays the curve
  it was.
- **On both sides of the line.** A corner's two outline points, one each side, are never
  simplified away (`simplify_keeping`), and the path runs straight into each and straight
  out (`smooth_closed_corners_at`; `render/deep.rs` › `smooth_closed_steps_cornered` for a
  stroke far larger than the canvas). A loop that begins on a corner goes round that one
  as it goes round the others: its two ends are the same two points.
- **In the colour's curve alike** (`render/shape.rs` › `cornered_fill`): the same corners
  are kept through the oracle's simplifying to 0.75, and the colour is laid along one
  rough curve for each run between two of them, joined at the corner.
- **A stroke with no corner is untouched**: the same outline point for point, the same
  path character for character, the same fill. A corner a hand draws is spread over two or
  three samples by the streamline and is seldom one — this finds the corners of a line
  written with its samples on the runs, which is what a script's pen writes.

What it does not do: two corners one step apart — a box narrower than its samples are
spaced — are each other's turning neighbour and are rounded as before; the ends of an
**open** stroke are rounded from the last point kept, as before; and a sketched pattern
(`roughness` above 0) still strays a unit or two either side of the line, as rough's fill
does on every shape.

### A solid colour inside a freehand loop is not sketched

**A fresh design, 2026-12-29: beyond Excalidraw, by the owner's decision of that day.** The
oracle sketches the colour of a freehand loop as it sketches every fill: rough strays the
curve by `roughness + fillShapeRoughnessGain`, which is 1.3 units for the pen's own
Sloppiness on a loop under 20 units wide and 1.8 on a larger one. It lays that under a line
`strokeWidth × 4.25` wide (`packages/element/src/shape.ts@1118751f:980-988, 1200-1244`),
which hides the stray. Our line is `strokeWidth` wide, one pixel at S, so the stray showed:
paper between the colour and the line on one side, colour past the line on the other. A
narrow black loop with a black Background — a lock of hair — had white streaks along it.

So when the Fill style is **Solid**, the curve is laid at roughness 0 whatever the stroke's
Sloppiness: through the simplified points, and with nothing taken from the seed
(`render/shape.rs` › `unit_drawable`, the `Freedraw` arm; a loop with corners goes through
`cornered_fill` at the same 0). The canvas, a PNG and a video all paint that curve. The SVG
export never sketched it — it writes the loop's own points as a `<polygon>` — so the file
now holds the colour the board shows, to within what simplifying to 0.75 rounds off.

What did not change, and is held in place by a test: a **pattern** (hachure, cross-hatch,
zigzag) inside a freehand loop is still rough's, sketched from the seed; so is the fill and
the line of every other shape; a stroke's ink never was. A board made before this opens with
its solid loops laid cleanly, and no file changes: nothing is stored.

`ci_freehand_fill_covers.rs` (twenty seeds: no paper inside the line, no colour past it,
the exported polygon the same shape), `ci_freehand_fill_scope.rs` (everything else, pinned
on the tree before the change), `ci_freehand_corners.rs` › the solid colour of a loop with
no corner is rough's curve unsketched, `e2e/freehandFill.spec.ts` (eight loops drawn with
the pen, read off the canvas).

### While a scene is played

- **A frame is a camera, not a drawing.** No frame has a border or a name while a scene is
  played, recorded or exported (`engine/playback.rs` › `set_playback`, `frame.rs` ›
  `frame_chrome`). At rest they are back.
- **A scene holds what is dropped in it, and what a new frame is drawn round.** A thing dragged
  over a frame is in it when it is let go of with the pointer inside, though it sticks out
  ([`groups.md`](groups.md)); one a new frame is only drawn across is not. A picture as wide
  as the screen leaves no room to draw one round it, and a scene that holds nothing plays
  and exports as a still page. So the panel says it: on a frame with nothing in it,
  "Nothing is in this scene…" (`selectionStyle().scene.empty`), and under Animate, on a
  thing that is in no scene, **Put it in a scene of its own**: the engine lays a frame
  round what is selected, with the oracle's margin, and puts it in
  (`engine.wrapSelectionInFrame()`, `groups.md` › "Wrap selection in frame"), one step of
  undo, and the thing stays selected (`animateRows.ts` › `putInScene`; its words are `ANIMATE_WORDS.wrap` and `.scene.empty`).
- **The scenes after this one are blank paper.** What belongs to a scene later on the path
  is not drawn until the story gets there; what belongs to an earlier one is whole; what is
  in no scene is always there. So a story can open on an overview of a sheet that fills as
  it is told, and a scene nested in another is not there before the camera goes to it.
  The order is the path's (`scene/playback.rs` › `scene_order`, the host's
  `slidesFromScene`).

A path is cut **by length, not by operation**: a rectangle's side is one curve and its
corner another a tenth as long, and tracing an operation at a time would crawl round the
corners and leap down the sides (`ci_reveal.rs`).

Partial paths are built afresh and cached nowhere. The path cache holds a shape's whole
geometry; a part of it is a different path every frame for the second an entrance lasts.

### What a picture works out

**The scenes that can be seen, however many have been told.** Everything a show moves is in
a scene, and is cut at that scene's own frame wherever an act has taken it. So a scene
whose frame is out of the window has nothing on screen, and what it moves is not worked out
(`engine/seen.rs` › `scenes_seen`). What is:

- the scene being played, and every scene told whose frame meets what is being painted: the
  window, and while the camera moves the margin round it that the kept picture has;
- every scene one of those is **pinned** to, to the end of the chain. The arm that carries
  a hand on screen may be off it;
- a scene with a thing on screen that lies wholly **outside** its own frame, or a label
  reaching out of the frame its shape is inside: that frame cuts it only while the show
  moves it;
- a scene somebody else at the board is moving a thing of; and every scene told, while a
  frame is in hand or something is changing frames, which takes the rest of its group with
  it whatever scene that is of.

Nothing else is left out: the scenes asked for are whole, and each matrix is the one it was
with every scene asked. `ci_playback.rs` holds that on three hundred made-up films, against
every scene told worked out. An export asks for its own picture's rect, not the screen's.

**Once a picture.** What moves is wanted three times — to tell this picture from the last,
for the live set ([`rendering.md`](rendering.md) › "While a show is on"), and to paint. The
answer is kept by all it is worked out from: the scene's revision, the moment
(`set_playback_at` writes the clocks and who has arrived, and nothing else does), and the
scenes asked for. So a pan while paused asks again when it brings a scene into view, and
only then. `debugSnapshot().show` counts it: `thingsWorkedOut` and `scenesWorkedOut` for the
last answer, `timesWorkedOut` since the page opened.

**A moment seen through another camera or window is another picture.** A moment is painted
when what moves on screen is not what was moving there (`engine/playback.rs` ›
`set_playback_at`), and there are two pictures it must differ from neither of: the last
moment as it was told, and the canvas, which may have been painted since — of that moment,
but after a pan while paused, a resize, an edit, or with a thing in a peer's hand
(`moving_on_canvas`). Without the second, what a pan brought on screen and the next moment
took off it stayed painted. And what a peer shows of a film, and lets go of, is another
picture though nothing of the scene changed (`engine/peers.rs` › `set_peers`): a frame in
their hand cuts what it holds somewhere else.

Counted on 2026-12-31 on the film of `e2e/longFilm.spec.ts`, 34 scenes of five moving things
apart on the board: a picture of the last scene worked out 170 things with every scene told
asked, and 5 since, as one of the first does. Telling a moment of the last scene took 1.7 to
2.1 times what one of the first did, and takes 0.4 to 0.6 (that film, the engine alone in
headless Chrome on a developer's machine): fewer scenes are left to hold back as blank.

## How long a scene lasts

A scene is its drawing — until its last child has arrived (`scene_cues`, `cues_end`) —
and then a hold. **One rule says what the hold is** (`scene/length.rs` › `LengthSays`),
and the player, the exporter and the panel all read its answer (`scenePlan()` ›
`holdMs`, `selectionStyle().scene`):

1. **a time she typed** in "Stays for": the drawing, then that long — as it always was;
2. else **a voice** on the scene: as long as the voice and 0.3 s more
   (`VOICE_TAIL_MS`), and never less than the drawing;
3. else **a target**, the estimate from the words of its sentence
   (`max(2 s, words × 0.4 s)`, `scene/script.rs` › `target_ms`): that long, and never less
   than the drawing;
4. else the default hold, 1.2 s after the drawing.

- **A board made before this changes by nothing.** Its frames say a hold or say nothing,
  and both read as they did: the typed hold is handed back as it is stored, never worked
  out through a sum that could lose a bit of it. `ci_script.rs` holds every kind of scene
  there was to the bit, and `e2e/stories/worldTour.spec.ts` holds the gallery's story,
  scene by scene, to the numbers it had before.
- **A typed 1.2 s is a typed time**, though 1.2 s is also what nothing said means: it is
  stored, and comes before a voice or a sentence added later. Until 2026-12-29 it was
  dropped from a scene that said nothing else, so a board saved before then cannot tell
  that it was typed: such a scene goes by its voice or its words.
- **The voice is as long as it is heard**: the take between the two ends it is trimmed
  to (`scene/voice.rs` › `SceneVoice::played_ms`), and it counts whether or not the sound
  itself has reached this device yet — a scene whose sound is still on its way is already
  as long as it will be (`ci_voice.rs`).
- The panel shows what the rule comes to — "Lasts 5.6 s", and from what
  (`SceneLengthRow.svelte`) — and **Stays for shows the hold as it is played**, so a
  scene going by its words shows the time left after its drawing. Typing there is line 1.
  Where a typed time hides a voice or a sentence, **Go by its voice again** or **Go by
  its words again** lets it go (`engine.clearSceneHold()`), and what was under it was kept
  all along.
- `scene.note` is the sentence and times nothing; `scene.target` is the estimate. Both
  are written by `engine.addScenes` and `engine.setSceneNote` (`make-a-video.md`).

## Its voice

A scene's voice is heard whenever the scene is played — Play, Play this scene, Listen — and
a short piece of it at a moment looked at from the slider. **It has no clock of its own**
(`sound/voicePlayer.ts`): each frame it is told which scene is on the board and how far
in, and makes the sound agree. The part of the take between its trimmed ends is laid at
the scene's first moment, so at moment `t` of the scene the take is `t` into that part.

- The clock moves on: the voice plays, started at the place the clock is.
- The clock stands — a pause, a flight between scenes, a scene held while the next one's
  pictures decode: the voice stops, and starts again from the right place when it moves.
- The sound is more than 120 ms from the clock, or the clock jumps: it is started again
  where the clock is.
- Another scene: the voice of the one before ends.

A take has to be decoded before a sample of it is heard, so a scene's voice is asked for
with its pictures (`sound/voiceBank.ts` › `ready`, beside `engine.sceneReady`): a show
waits for its first scene's voice with the board as it was, and each scene's is decoded
while the one before plays. A voice that cannot be decoded does not stop the show: its
scene is silent.

Measured in `e2e/voice.spec.ts`: each tone of a known sound is heard within 60 ms of where
the scene's clock says it should be (in practice under 10).

## Playing

`ScenePlayer` (`scenePlayer.ts`) is the presentation with the next step taken for her. It
keeps **two clocks** and reads both in one loop, a frame at a time:

- the **scene's**, which starts when the camera lands on a scene: what has been drawn, who
  has arrived;
- the **show's**, which starts at Play and at nothing after: what every looping motion
  runs from, through every scene and every flight (`motion.md` › "Two clocks").

0. **Play opens on its first scene**: the camera is put there, as an export begins. It
   used to fly there from wherever the board had been left, and the first scene's clock
   stood at 0 for that long (0.41 s, measured) at the start of every show.
   **And no scene is shown before it can be shown whole.** The player asks the engine
   about a scene before it goes there (`ready`, the engine's `sceneReady`:
   `docs/reference/rendering.md` › "Pictures, ahead of the scene that shows them"). The
   first scene is waited for with the board as it was; a scene whose successor is not
   ready keeps its last moment on screen, the show's clock running and the next scene's
   not begun. It asks about the scene on screen at every frame as well, which is what
   decodes the next scene's pictures meanwhile — so in the ordinary case nothing is
   waited for, and no picture is a faint box on its scene's first frame.
1. It empties a scene **before** the camera gets there — `show(frame, 0, showMs)` — so
   nothing is drawn on arrival.
2. **During the flight the scene's clock stands at 0 and the show's goes on.** A long
   flight eats none of the drawing, and the loop keeps showing the scene being flown to,
   empty, once a frame — so a cloud of the scene before, which is whole and still on
   screen, keeps drifting under the moving camera and is where it had got to when the
   next scene begins. It has not gone back to where its drift starts.
3. On landing the time up to that frame is the show's, and the scene's clock starts from
   it. It shows the scene at each frame, holds it, and goes on the way the scene says.
   **A cut loses no time**: the frame that notices a scene has run out comes up to a frame
   after it did, and the scene cut to starts its clock that far in — shown from its first
   moment all the same, so a thing that is there at once is never skipped. Without it a
   film of 22 scenes ended 157 ms late, half a frame a cut. Nothing is carried over a
   flight, nor over a wait for a scene that was not ready.
4. **Pause stops both clocks**, during a flight too, and the time paused is in neither.
5. **At the end the last moment stays.** The player shows the scene at exactly the moment
   its hold ran out and stops: an arm an act raised is still up, a cloud is where it had
   got to, nothing ticks. It is still a show — the engine is still playing — until she
   leaves it or plays again: Exit, a step by hand and Stop are what call `clearPlayback`
   and put the board back as it is drawn. (The show used to be cleared at its last frame,
   so every pose dropped and every loop snapped back just as the video ended.)

**A scene is not over before what happens once in it has happened.** How long each scene
takes is the engine's (`scenePlan()`: `drawMs`, then `holdMs`), and its hold is what the
frame says — 1.2 s when it says nothing — or longer: until the last act of any of its
things is done (`docs/reference/rig.md` › "Acts"), each counted from when its own thing
arrived, and 400 ms more to see where it ended (`engine/playback.rs` › `scene_plan`,
`scene/rig.rs` › `acts_done_ms`, `ACTED_HOLD_MS`). A figure told by hand to walk for two
seconds, in a scene told nothing, used to be left by the camera — and by "Play this
scene" — a tenth of the way across, and nothing on the board said why. What a thing does
again and again (`actsEvery`) has no end and makes no scene longer; an act that is done
while the scene is still being drawn, or inside the hold it has, changes nothing. The
"Stays for" row shows the time she typed as she typed it, and with nothing typed the hold
the plan came to; "Lasts" is the plan's either way. The player, the recorder and the
exporter all read the plan, so all three wait. The line under "Lasts" then says it is for
what moves in it, and not for the pause or the typed time that would have been shorter
(`LengthFrom::Acts`).

One loop, never two: only `arm` asks for a frame, and asks for none while one is asked
for — a landing inside `goTo` (a cut, reduced motion, a scene with no place) and the loop
armed for the flight would otherwise be two loops, of which Pause could stop one. A flight
that is **cut short** never says it landed (`camera.ts` › `animateCamera`'s `cancel` calls
nothing), so whoever cuts one short tells the player: a window resized mid-flight puts
the camera on the slide and calls `ScenePlayer.arrive()`.

**▶ Play** is in the panel's Scenes section and on the presentation bar, which also pauses
it. While the film plays the bar is out of the picture, and the scene fills the window on its
tight side (`presentation.md` › "The bar", "How a scene fills the window"). **An arrow, Next or a page key goes to that scene and the film stays what it was**
(`filmStep`, `ScenePlayer.goTo`): playing, it plays on from the scene's start; paused, the
scene waits **as it is once drawn** — empty paper was taken for a drawing that is gone — its
pictures asked for a frame at a time until they are there, and Space then draws it from its
start. Only a slide's number typed takes the show back from the player, and the board is as
it is drawn again.
**Play this scene** is the first row of the Scene section and of the Animate section, on
every screen (`ScenePlayRow.svelte`): it hands the same player the one scene the
selection is, or is in, and plays it where it stands — no presenting and no camera — so a
thing's entrance, motions and acts can be checked from the panel
(`docs/reference/rig.md` › "Play this scene"). Beside it, **a slider over the scene's
length**: the scene at one moment, by `setPlayback(frame, t, t)`, shown only once the
scene's pictures are ready and let go by whatever she does next, but for a write from the
timeline, which steps it aside and shows it again (`docs/reference/band.md`)
(`docs/reference/make-a-video.md` › "Play this scene, and a moment of it").
**Record the video**, in the Video section, plays from the first scene, records, and stops
by itself when the last scene has had its hold. It waits for the first scene's pictures
before it starts the recorder (`scenePlayer.ts` › `untilReady`), so a take does not open
on the board as it is edited. It films the board, so the show's clock in
a take is the player's; nothing in `recording/` knows of either clock.

## Seen before it is kept

**DESIGN, ours** (2026-12-30). A choice in the Animate rows — how it appears, From,
Order, how it moves, either Speed, Amount, and a ready-made one — is **seen on the drawing**: played once, where the thing
stands, with the rest of the board as it is.

| what she does                                | what happens                                                                                      |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| rests the mouse on a choice, 0.3 s           | it plays; nothing is written. The neighbour then plays at once                                    |
| leaves the row                               | the thing is back as it was                                                                       |
| Tab                                          | one stop for each row, on the choice in force                                                     |
| ← → ↑ ↓, Home, End, a first letter           | the focus moves there and it plays; nothing is written                                            |
| clicks it, or Enter, or Space                | it is kept, one step of undo, and plays once. The line says "Pops up: kept." and offers Undo      |
| Escape while one is being tried              | it is tried no longer, and the focus is on the choice in force; a second Escape goes to the board |
| taps it, with a finger or a pen              | it is kept and plays. A finger has nothing to point with                                          |
| presses the board, a key, or plays the scene | the preview is over                                                                               |

**The engine says what it looks like, the page says what time it is.**
`previewAnimation(draft, tMs)` shows the selection as it is `tMs` into its entrance, or into
its motion, as `draft` would have it, and answers how long the whole lasts; without `tMs`,
one still moment; `null` ends it. `draft` is `{ enter?, move?, acts }`: only what is said is
tried, over what the thing has. It goes through the timeline's own code, so a preview and a
show cannot differ. **It writes nothing**: no element, no step of undo, no event. It is
session state, as `setPlayback` and `previewAct` are, and any edit of the board ends it —
a peer's too, after which the next moment is of the board as it now is.

- **An entrance lasts what it lasts; a motion is shown for 4 s** (`PREVIEW_MOVE_MS`) and
  eases to rest at both ends, so it neither jumps in nor out. A blink comes a second in and
  not after its usual wait (`BEFORE_A_BLINK_MS`).
- **What is simply there** — Already there, At once, a group in one piece — has 0.3 s of nothing
  first (`PREVIEW_BLANK_MS`), or there would be nothing to see.
- **A thing on its own, several at once, a group**: what is selected plays, together, and
  nobody else. What is pinned to it is carried along.
- **In no scene** it plays all the same.
- **While its scene plays from the panel**, a way of moving is seen inside that show, as it
  was before this; an entrance stops the show, and plays.

**A still moment, and "Show it".** Somebody who asked for less motion sees one picture: an
entrance half-way in, a motion where it is furthest from rest. So does a board on which the
first picture took more than a tenth of a second (`FIRST_PICTURE_MS`). The line then has
**Show it**, which plays it — asked for, so it does. The picture of a choice that was kept
goes after 4 s: left there it would be taken for the drawing.

**The still moment of a big selection is a sample** (`STILL_POINTS` in
`engine/animate_preview.rs`): past 4,000 points it is looked for on some of the ink and shown
on all of it. When nothing of that sample moves (a boil does nothing to a box) it is looked for
on the next one, until something does or every thing has been looked at once.

**The line** is two lines high whatever it says, so no choice moves under the pointer; on a
phone or a tablet that asks for less motion it is a line of words over a line of buttons, 40
pixels each and side by side, whatever it says there too. One
stands over how a thing enters, one over how it moves. **Undo** there undoes the pick and
can undo nothing else: it is offered only while the board is as the pick left it
(`styleRevision`), and goes with the next edit or another selection. A pick of what the
thing did already wrote nothing: it plays, and offers no Undo.

**Looking moves nothing, the view neither.** A choice pointed at or walked to is shown where
the thing is: a mouse at rest over the panel used to take away the place she had zoomed in
on, with nothing kept. **A choice kept, and "Show it", have to be in sight**: before those
play, what is selected is brought into what the panels leave free of the board, if it is not
wholly there (`showInRoom(null)`), and so is the scene before "Play this scene"
(`showInRoom(frame)`). What is in sight already is not moved. On a phone and a tablet the scene is brought as the sheet opens:
[`mobile.md` › "Animate and Scene"](mobile.md#animate-and-scene). The player waits until
the view has arrived. Played for the recording of a voice, the scene is not brought: that
clock is the voice's (`playSceneHere`, `atOnce`).

Known limits:

- **The selection's frame and handles stay where the thing rests** while it moves.
- **Already there, At once, and Bit by bit of one piece have a still moment that is the
  thing at rest**, and so nearly has Fades in: half-way in, it is nearly all there.
- **Stays still, and Trembles on a shape with no line of its own, have nothing to show.** The line
  says what is tried, and the board does not change.
- **Start, How long it stays, Trails behind and Bends are kept by a click and not tried**: what they
  change is seen in the scene, not in the thing.

## Flipbook

Drawing a movement frame by frame needs nothing new to play, record or export. **A flipbook
frame is a scene like any other; its timing is what makes it one**: what it holds is there
at once and not drawn in, it stays an eighth of a second, and it gives way by cutting. A
flipbook is a run of short scenes.

| what                                                         | where                                            |
| ------------------------------------------------------------ | ------------------------------------------------ |
| the two fields: `instant`, and `after`, the frame it follows | `engine/…/src/scene/playback.rs` › `SceneTiming` |
| the next frame's place, and the ghost's                      | `engine/…/src/engine/flipbook.rs`                |
| the ghost, painted                                           | `engine/…/src/wasm/paint.rs` › `paint_onion`     |
| the buttons                                                  | `DrawInspector.svelte` › Scene                   |

- **Add next frame**, with one frame selected, puts an empty frame of the same size to its
  right, a gap away and past any frame already there, names it on (`Walk`, `Walk 2`), puts
  it right after its own on the path, and selects it — so pressing again goes on from it.
  **Duplicate as next** starts it with a copy of what the frame holds, to be changed. Either
  is one step of undo.
- The frame it follows becomes a flipbook frame too if nobody had timed it, so the first
  drawing flips like the rest.
- **Show the frame before, faintly** (an onion skin): under each flipbook frame, the frame before it is drawn faintly, moved to
  lie where this one is and cut off at its edge. It is a way of looking, like the grid, kept
  per browser and on by default. It is never in a play, a recording or an export: the
  engine knows a scene is being played (`is_playing`), which is not the same as something
  still coming in — a flipbook frame is shown whole and is played all the same.
- **Shows what it holds: In turn / Everything from the start** is the same field by hand, for any scene: a
  title card that should simply be there, or a flipbook frame that should draw itself in.

Eight drawings a second is the default hold (125 ms): "on threes" at twenty-four frames a
second, the rate hand-drawn animation is most often made at. Each frame's hold is its own.

## Export, picture by picture

Record films the board as it plays, so a slow computer makes a slow video. Download does
not film: it **steps**. Every picture of the video is worked out, put on the board, painted
and taken, however long that takes. What the file is, how it gets its sound and what a
browser that cannot make one is told are in `docs/reference/export.md` › "Download". What
matters to a scene's timing is here.

**One clock** (`export/videoExport.ts` › `planFilm`). Picture `n` is the film at `n / rate`.
Where a scene begins is asked of the film's running time and put on the nearest picture;
no scene's length is rounded by itself. It used to be, and the errors added up: the last
cut of a 102 s film came 213 ms late. Now the last is within half a picture, as the first
is, and so is the film's length.

- **Inside a scene the clock is counted from its first picture**, so a scene in steps has
  the same number of pictures in every step wherever its cut fell.
- **The show's clock is the picture's own time**, flights included: what loops goes on
  through a cut and a flight, and the same shots are the same pictures every time.
- **A scene shorter than half a picture may have none.**
- **Before a scene's first picture, its pictures**: `sceneReady` is asked until it says
  yes, and the wait is nobody's time.

## What is never played

A tracing picture ([`tracing.md`](tracing.md)): a child of its scene with no cue, painted at
no moment of a play and in no picture of a film.

## Known limits

- **A GIF is ten pictures a second**, so in a GIF a step of two is one picture and none by
  turns. The four rates of a video each hold a step exactly.
- **A motion and an act are smooth in a stepped scene.** Only entrances and leavings are
  on the beat: a thing that bobs in a scene on twos bobs at every picture.
- **Each part of a group in pieces has the same beat.** The time between two parts cannot
  be said part by part, nor a part held back; Start and Speed are the group's.
- **An uncover has no count of its own.** Four chunks, two when fast and seven when slow:
  the number is Speed's, not a field.
- **Nothing leaves softly.** A thing that leaves is gone at once; nothing fades or slides
  out, and a thing cannot leave and come back but by an act that hides it (`rig.md`).
- **A stay does not lengthen its scene**, and a played scene's length does not count it:
  a thing told to stay longer than its scene lasts is there until the scene ends.
- **A stroke is traced at an even speed.** A freehand element stores its points and not when
  each was drawn, so the tracing is not in her original rhythm.
- **Stepping by hand shows everything.** Presenting without Play is the board as it is:
  frames with their borders, though not their names, later scenes drawn. Only a played scene
  hides them.
- **A picture's order is geometry, not sense.** An outline drawn in one stroke comes before
  what is in it, a head before its eyes; one the plan has in several strokes may still come
  after them. A drawing whose every part touches one line — a ground everything stands on —
  is one thing to it, and is not taken figure by figure. Left to right is the row for that.
- **A dark colour takes the line round it with it.** A fill darker than half way from the
  paper to the ink is read as ink, and the outline of it as its edge: the two sides of a
  dark red pot come in when its colour does, after the lines.
- **On a dark board a drawing on white paper is drawn as white outlines.** The picture is its
  own colours, paper and all: what is uncovered beside a black line is the white sheet it is
  on, the black does not show on the dark board, and the rest of the sheet comes up over the
  last tenth. Nothing of the picture is changed for the theme, as nothing of any picture is.
- **A picture's plan is read for a dark or coloured line on a plain ground.** What it
  makes of scans, phone pictures, light on dark and photographs, picture by picture, is in
  [`vectorize.md` › What it was tried on](vectorize.md#what-it-was-tried-on).
- **A sheet that is not white comes in with the last fade too**: under a scan of a cream or
  a shaded page the board is white until then, and its paper arrives at the end.
- **A picture that is all ground comes in with its last fade.** What a picture is drawn
  on — a dark board, a coloured tile — is no part of its plan, and comes up with the rest
  over the last tenth. Chalk on a board reads well that way, each line with a dark edge
  and the board last; a white mark on a tile has nothing to show until then.
- **A plan travels with every edit of its picture**, up to 48,000 characters
  (`MAX_DRAW_PLAN_LENGTH`; the engine simplifies a plan until it fits). It is a
  top-level text field so that it can ride the path a picture's own bytes do — sent once
  — when that path takes more than `dataUrl`.
- **A traced group is told by what it is made of**: flat colours with no line. A person
  who paints a picture out of closed, filled, lineless shapes and groups them gets the
  scribble too.
- **Pause does not stop a camera already on its way.** The flight is the presentation's
  (`animateCamera`), which can be cancelled and not held: paused mid-flight, both clocks
  stop and nothing on the board moves, and the camera glides on and lands on the empty
  scene, which waits for Play.
- **A played show and its export are not the same length** where the camera flies: how
  long a flight takes comes from how far it goes on the screen, and the window is not the
  film's picture. So a loop is at another point of its cycle at a given scene's start in
  the two. A show of cuts only ends within a frame or two of its plan (36 ms over 21 s,
  measured, `e2e/filmBudget.spec.ts`), and its export within half a picture.
- **A scene that is not ready is waited for, not skipped.** With more pictures than can be
  decoded while the scene before it plays, the film ends that much late.
- **Stays for shows what was typed, to the millisecond** (`inspector.ts` › `holdSeconds`;
  it showed tenths, so a typed 0.12 read back as 0.1). The field's arrows still step by
  half a second.
- **A character acts by a pose at a time.** What happens once — an arm that rises and
  stays — is an act (`docs/reference/rig.md`); a drawing that changes shape from one
  moment to the next is still a flipbook, a frame at a time.
- **Fade between scenes is stored and not offered.** Nothing blends two scenes yet, so it
  plays as a cut, and the panel offers Camera glides and Cut.
- **The scene list shows every flipbook frame as a scene of its own.** A run of them is
  not folded into one row.
- **A phone and a tablet have the Animate and Scene rows in a simpler form**
  (`docs/reference/mobile.md` › "Animate and Scene"): the first motion and an act's turn.
  The rows of a cut-out film — From, How long it stays, Rhythm, a step's pictures,
  "Everything here appears" — are all there.
  The flipbook buttons are the desktop's; Play this scene and its slider are on all three.
- **Play from the panel starts the scene over**, wherever the slider was left.
- **Record the video is the live recorder's**: a slow computer records a slow video. The
  export above is the one that is the same everywhere.
- **A GIF has 256 colours**, the most used of the video's. An antialiased edge can come out
  a shade off; a photograph on the board will band.
- **Keep the tab in front while a video is made.** Nothing waits for the screen any more,
  but a browser slows or stops a page it has put away, and that is not measured here.
- **An arrow with a label shows the gap for its label** before the label has faded in.
- **A line of Arabic or Hebrew that is centred or right-aligned slides while it is written.**

## Tests

- `engine/…/tests/ci_entrances.rs` — a thing cut in not there before its turn and whole
  at it, a group as one; a group in pieces one part a beat and never part-way, a group
  inside it one part, a label on its part, Slow and Fast, a text line by line and a line
  whole or absent; an uncover's one edge from each side, nothing at first and the whole
  box at the end, the top right quarter a quarter of the way round, four beats, a group
  over one box from its first member's side; a step as a count of pictures, every
  picture of a video at four rates on the step it is in, every entrance on a step and
  whole steps long, a line a segment a step from its first, words a few letters a step,
  a drawn group in whole steps, parts and chunks a step each, the engine's picture the
  same all through a step; a scene's entrance for what says nothing and the word kept
  by a thing told to be drawn; a stay counted from arrival, in whole steps, three
  pictures at twenty-five, a group and a label leaving as one, gone from the scenes
  after; each edit one step of undo, every field through a document and none added.
- `e2e/stories/cutOut.spec.ts` — through the panel alone, on a neutral drawing
  (`e2e/stories/cutOut/drawing.ts`): a group of seventeen in pieces and a title of two
  lines in a stepped scene, each part first painted on its own step and no element
  given an act; a card cut in and told to stay 0.12 s, gone that many pictures later; an
  uncover's edge hard from the side it was told and its first quarter going round; a
  scene whose things all cut in storing nothing on them, and one told to be drawn drawn.
- `e2e/drawItIn.spec.ts` — the whole way, by hand and through the interface alone: a line
  drawing brought in, made drawn lines, put in a scene, drawn by a right hand, played, and
  taken away as a video and as an SVG that draws itself; the same for an SVG from its own
  shapes. The canvas and both files begin empty, are seen part drawn with a hand over them,
  and end whole.
- `e2e/playback.spec.ts` — the From, stay, Rhythm, step and "Everything here appears"
  rows write and read back, a step of undo each. `e2e/mobile.spec.ts`,
  `e2e/tablet.spec.ts` — the same by a tap.
- `apps/web/…/inspector.test.ts` — what each row reads and writes, and the engine's rate and the export's are one number.
- `engine/…/tests/ci_script.rs`, `apps/web/src/lib/video/*.test.ts`, `e2e/newVideo.spec.ts`
  — the length rule, the scenes a script makes, Play and the slider: listed in
  `docs/reference/make-a-video.md` › "Tests".
- `e2e/longFilm.spec.ts` — a film of 34 light scenes: the last works out for a picture what
  the first does, and as many times, and a moment of it is told in no more time; one paused,
  panned back over a scene told, and played on is pixel for pixel the one painted afresh,
  and so is one the slider takes a thing out of that a pan had brought in.
- `engine/…/tests/ci_playback.rs` — what a picture works out: one scene's things at the
  thirty-fourth scene; the pictures of a film, its flights, its export and one zoomed out
  over all of it the ones with every scene worked out, and so for three hundred films made
  by dice; a chain of pins, a thing outside its frame, a label reaching out of it, a frame
  in hand, a peer's drag, and a group's; the kept answer dropped for each thing it is kept
  by. Whether a frame is owed: for what a pan, a wider window, an edit or a peer's hold
  brought on screen and the next moment takes off it, and over three hundred films by dice.
  And the timeline, the reveal at a moment, the fields through a scene document, playback writing nothing, the two edits as one step each; the four
  travelling entrances' durations, a built group member by member and never slower than its
  pieces, a group that slides or grows together; a scene's hold stretched to the end of an
  act that outlasts it and 400 ms, counted from the acting thing's own arrival, kept as
  said when it is long enough, and never stretched by acts that start over, by a deleted
  thing, or in a scene where nothing acts — a flipbook's cel is still an eighth of a
  second.
- `engine/…/tests/ci_reveal.rs` — a path cut by length and on the curve, an outline as its
  stroked sets in order, a stroke between its samples, a text never cut inside a letter;
  where a built, dropped, slid or grown thing is at the start, part-way and the end.
- `e2e/motion.spec.ts` — read off the canvas: a built group's first piece in place while its
  last is not there, and a piece on its way up from below.
- `engine/…/tests/ci_flipbook.rs` — the next frame's place, name, timing and path step; a
  copy's children; a frame in the way stepped over; a cel played whole; the ghost's elements
  and offset, and its absence while playing and in an export.
- `apps/web/…/animateWords.test.ts` — every choice of the engine's has a word in English and
  in French; no two rows read aloud alike, no word that means two things, none of the old
  names left. The width of each word is a browser's to say: `e2e/rigPanel.spec.ts` and
  `e2e/tablet.spec.ts` › "in French either".
- `e2e/flipbook.spec.ts` — the buttons; ink where the frame before would be, and none with
  the onion skin off.
- `engine/…/tests/ci_animate_preview.rs` — a preview's reveal is the played scene's for every
  entrance; every motion seen while it lasts and at rest at both ends; its still moment;
  the selection and nobody else; the scene's JSON and the undo stack the same after it; a
  peer's edit taken in. `ci_zoom_fit.rs` — brought into the free part, and not moved when
  there.
- `apps/web/…/choiceRow.test.ts`, `animatePreview.test.ts`, `previewLine.test.ts` — the
  keys and the rest of the mouse; every state of a preview and of its Undo; what the line
  says. `e2e/playback.spec.ts` — a pick seen on the board, pointing and the arrows writing
  nothing, less motion, a press letting go; `e2e/mobile.spec.ts`, `e2e/tablet.spec.ts` —
  the scene above and beside what opens.
- `packages/contract/tests/element.test.ts` — the two fields accepted, refused, never added;
  the three entrances, an uncover's side, a scene's step and entrance and a thing's
  leaving carried through, refused when malformed or out of range, and never added.
- `apps/web/…/scenePlayer.test.ts` — every state of the player with a fake clock, each
  `show` recorded with all three of its arguments: the show's clock from Play through the
  flights and the scene changes and never from 0 again; one loop, landed or flying or
  landed at once; the landing frame's time given to the show; both clocks stopped by a
  pause, in a flight too; the last moment shown at the end, exactly, with nothing cleared
  and nothing armed; `stop` clearing; a flight cut short landed by `arrive`.
- `apps/web/…/export/*.test.ts` — the plan of shots, the loop's order and its cancelling,
  the show's clock of every picture as its place in the video, and a second render of the
  same plan showing the same pictures;
  a GIF read back pixel for pixel through a full code table; a WebM walked as the tree it
  claims to be, its cues pointing at its clusters.
- `e2e/videoExport.spec.ts` — a `<video>` plays the WebM at the length its scenes say and
  seeks to its middle; the browser's `ImageDecoder` counts the GIF's frames; a cancelled
  export keeps nothing.
- `engine/…/tests/ci_scene_ready.rs` — which pictures a scene needs (its own, what is in
  no scene and lies on it, an earlier scene's under an overview and never a later one's),
  which the scene after it will, every picture of the board, and three begun at a time.
- `apps/web/…/scenePlayer.test.ts` — Play cuts to its first scene; nothing of a scene is
  shown before it is whole, the first or a later one; the scene on screen is asked about
  every frame; a pause and a stop while waiting; a cut carrying what the frame overshot
  and a flight and a wait carrying nothing. `export/videoExport.test.ts` — no scene shown
  and no picture taken until it is ready, and cancelling while it waits.
  `export/wakeLock.test.ts` — asked once, again when the tab comes back, let go at the end,
  and nothing where the browser has none or refuses.
- `e2e/filmBudget.spec.ts`, `e2e/flightBudget.spec.ts`, `e2e/exportBudget.spec.ts` — the
  budgets: `docs/reference/browser-tests.md` › "The budgets".
- `e2e/playback.spec.ts` — the rows write and read back; while paused an element that has
  not begun has no ink on the canvas; the drawing is untouched by a play; Record the video
  ends by itself with a take kept. And the clocks, read off the canvas through a real
  flight: a cloud that drifts in the first of two scenes never jumps at the scene change,
  is still moving while the camera flies, stands still while paused, and through the
  second scene is somewhere other than where a clock started again there would have it;
  and at the end of a show an arm an act raised is still up after the hold is over, until
  the show is left.
- `e2e/mobile.spec.ts`, `e2e/tablet.spec.ts` — the Animate and Scene rows on a phone and a
  tablet write the same fields, and a joint is placed by a tap.
- `engine/…/tests/ci_drawn_in.rs` — the marker's sweeps (nothing, growing, all), a
  hatching by length, a coloured freehand loop filled and an open one never, at depth, and
  in the SVG. `ci_playback.rs` — a label written after its shape, the path's order, later
  scenes blank and frames out of the picture.
- `engine/…/tests/ci_playback.rs`, `ci_reveal.rs` — a scratch's 700 ms and its word, a
  group over the same moment; nine passes back and forth, growing and never a block, the
  whole box at the end; the box of a group and its labels. `e2e/motion.spec.ts` — read off
  the canvas: covered before the first pass, whole colour and line where the scribble has
  been and paper where it has not with almost nothing in between, and a group's left piece
  uncovered while its right one is not.
- `engine/…/tests/ci_freehand_corners.rs` — a stroke with no corner drawn exactly as it
  was, against the outline as it stood; what is a corner and what is a curve with few
  samples; a square's corners on its outline and its sides one width from corner to corner,
  at three zooms and at depth; the colour of a cornered loop inside its line, and of a
  loop with none laid as it was.
- `e2e/drawnIn.spec.ts` — read off the canvas: a colour part-way is whole colour and paper
  with almost nothing in between (the same test on a box told to fade fails), a label has
  no ink before its shape is drawn, and a played scene has no frame border, no name and
  nothing of the scene after it.
  And a picture: uncovered along its plan — some of its first line before any of its
  second, paper where the pen has not been — scribbled in when it has no plan, a traced
  group scribbled in as one, the Order row writing `enter.order` and changing which line
  comes first, and a picture told to be drawn only later given its plan then.
- `engine/…/tests/ci_review_show.rs`, `e2e/pictureStates.spec.ts` — a stay, an entrance and
  an act set with only a label selected being its shape's; the panel's length the one a
  scene with an act is played with; a script's scenes after an unplaced one, and a caption
  taller than its scene still in it; a typed 1.2 s kept; a picture a thousandth of a unit
  wide uncovered as a large one; one the browser cannot read, a faint box nothing waits
  for; a half-strength one no darker over the last tenth; three decoding at once whichever
  scenes were asked for.
- `engine/…/tests/ci_draw_plan.rs` — the plan from the tracer's lines and back from its
  text, the same on every machine, held under its length, nothing for what is not one;
  the four orders; what is uncovered at a moment (capsules along the lines so far, each
  colour brushed in between its outline and a band, the rest at the end, where the pen
  is); the scribble; how long a picture takes; which pictures want a plan and when the
  engine takes one; a plan kept through undo, a remote patch and a paste; the Order row's
  facts; and drawn lines ([`vectorize.md` › Drawn lines](vectorize.md#drawn-lines)).
- `apps/web/…/drawPlans.test.ts` — the maker: one picture at a time, a busy board asked
  again and then left, what could not be read left to be scribbled in, `settled()` for
  the export and never left waiting, `stop()` calling off its timer; and `planSize`.
- `e2e/videoExport.spec.ts` — an export started before a picture's plan has been read
  waits for it, so the film draws the picture along its lines.
