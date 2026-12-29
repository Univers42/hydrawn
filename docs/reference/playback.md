# Playback: a board played as a video

`CLAUDE.md` points here. A board can be played scene by scene, each element coming in as if
drawn by hand. **No oracle**: Excalidraw animates nothing, so this is a fresh design, built
on the presentation (`docs/reference/presentation.md`) and recorded by the recorder
(`docs/reference/recording.md`). What a thing does once it has arrived — a cloud that
drifts, a wing that flaps — is `docs/reference/motion.md`.

## The one idea

**A scene is a frame, and a scene's timeline is its children entering one after another in
the order they were drawn.** Array order is creation order and z-order
(`docs/reference/zorder.md`), so a board she drew top to bottom plays top to bottom with
nothing set. The settings are the three ways to depart from that.

| setting                         | where      | what it changes                                                                                        |
| ------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------ |
| Enter: Draw, Fade, Pop, None    | an element | how it comes in. Draw traces it; None is there from the scene's first moment                           |
| Enter: Build, Drop, Slide, Grow | an element | it arrives whole, and moves into its place (below)                                                     |
| Enter: Scratch                  | an element | it is there whole and covered, and a scribble uncovers it (below)                                      |
| Start: After, With              | an element | whether it waits for the one before it, or starts with it                                              |
| Speed: Slow, Normal, Fast       | an element | how long its entrance takes                                                                            |
| Stays for                       | a frame    | how long the finished scene is held before the next, and never less than what happens once in it takes |
| Then: Fly, Cut                  | a frame    | how the scene gives way: the presentation's flight, or at once                                         |

An element nobody has animated stores nothing. A board saved before any of this reads
exactly as it did.

## Who owns what

The law holds: **the engine owns the render data**. What a scene looks like at a moment,
how long an element takes, and how long a scene lasts are all Rust. The web app owns the
clock and nothing else, as it does for the presentation's flight.

| what                                                                         | where                                                              |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| the timeline: who enters when, for how long                                  | `engine/crates/draw-engine/src/scene/playback.rs`                  |
| drawing part of something: an outline so far, a stroke so far, a text so far | `engine/…/src/render/reveal.rs`                                    |
| where a thing that is built, dropped, slid or grown is at a moment           | `engine/…/src/render/reveal.rs` › `arrival`, `placed`              |
| what a scribble has uncovered of a thing, and whose box it crosses           | `engine/…/src/render/reveal.rs` › `scratch_marks`, `scratch_boxes` |
| the moment on screen, and the two edits                                      | `engine/…/src/engine/playback.rs`                                  |
| painting an element so far                                                   | `engine/…/src/wasm/paint.rs` › `REVEAL`, `replay_traced`           |
| the fields on the wire                                                       | `packages/contract/src/element.ts` › `enter`, `scene`              |
| the two clocks: play, pause, on to the next scene                            | `apps/web/src/lib/draw-chrome/scenePlayer.ts`                      |
| the rows                                                                     | `AnimateRows.svelte`, `SceneRows.svelte`; `inspector.ts`           |
| the rows on a phone and a tablet                                             | the same two, through `ShapeActionRows.svelte` (`mobile.md`)       |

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
the one thing a hand cannot do. Everything Draw can trace or lay down, it does at full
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
- **A text**: letter by letter.
- **A label**: written letter by letter **once its shape is drawn** — a speech bubble, then
  what is said in it — and what comes next waits for its last letter. Under a shape that
  fades or pops in, it does as its shape does.
- **A picture, a page, a note**: nothing to trace, so Draw fades them in.

### Arriving without being drawn

Drawing a line little by little is one way to bring a thing in. Four entrances bring it in
**whole and opaque, and move it into its place** — as Fade and Pop are entrances of a
finished thing, not tracings of one.

| Enter | what                                                                                                                                                                    | how long |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Build | rises into place from below, by its own height and 24 units more, easing out. Over the first quarter it goes from clear to opaque, so it does not show under the ground | 420 ms   |
| Drop  | falls into place from 260 units above and bounces once                                                                                                                  | 520 ms   |
| Slide | comes in from 320 units to the left, easing out                                                                                                                         | 420 ms   |
| Grow  | grows from the middle of the bottom of its box as it stands, turned or not, to 6% over its size and back                                                                | 420 ms   |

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

**Scratch** is neither a tracing nor a journey. The whole thing — its line, its colour, its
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
| between one entrance and the next | 90 ms                                             |
| Slow, Fast                        | 1.8 times, half                                   |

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

### A freehand loop with a colour is filled

Ported from the oracle, which this project had left out: a `freedraw` whose last point is
on its first and that has a `backgroundColor` is filled, under its ink
(`packages/element/src/shape.ts@1118751f:245-251, 978-989` — a rough curve through the
points simplified to 0.75, with `stroke: "none"`). It is what puts a flat colour under a
hand-drawn outline: a face, a dress, a wash of sky. `render/shape.rs` › `unit_drawable`;
the SVG export writes the same points as a `<polygon>` under the `<polyline>`.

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

## Playing

`ScenePlayer` (`scenePlayer.ts`) is the presentation with the next step taken for her. It
keeps **two clocks** and reads both in one loop, a frame at a time:

- the **scene's**, which starts when the camera lands on a scene: what has been drawn, who
  has arrived;
- the **show's**, which starts at Play and at nothing after: what every looping motion
  runs from, through every scene and every flight (`motion.md` › "Two clocks").

1. It empties a scene **before** the camera gets there — `show(frame, 0, showMs)` — so
   nothing is drawn on arrival.
2. **During the flight the scene's clock stands at 0 and the show's goes on.** A long
   flight eats none of the drawing, and the loop keeps showing the scene being flown to,
   empty, once a frame — so a cloud of the scene before, which is whole and still on
   screen, keeps drifting under the moving camera and is where it had got to when the
   next scene begins. It has not gone back to where its drift starts.
3. On landing the time up to that frame is the show's, and the scene's clock starts from
   it. It shows the scene at each frame, holds it, and goes on the way the scene says.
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
"Stays for" row shows what the frame says, not what the plan made of it. The player, the
recorder and the exporter all read the plan, so all three wait.

One loop, never two: only `arm` asks for a frame, and asks for none while one is asked
for — a landing inside `goTo` (a cut, reduced motion, a scene with no place) and the loop
armed for the flight would otherwise be two loops, of which Pause could stop one. A flight
that is **cut short** never says it landed (`camera.ts` › `animateCamera`'s `cancel` calls
nothing), so whoever cuts one short tells the player: a window resized mid-flight puts
the camera on the slide and calls `ScenePlayer.arrive()`.

**▶ Play** is in the panel's Scenes section and on the presentation bar, which also pauses
it. A step by hand (an arrow key, Next, a slide's number typed) takes the show back from
the player, and the board is as it is drawn again.
**Play this scene**, at the foot of the Animate section, hands the same player the one
scene the selection is in and plays it where it stands — no presenting and no camera — so
a thing's entrance, motions and acts can be checked from the panel
(`docs/reference/rig.md` › "Play this scene").
**Record the video**, in the Video section, plays from the first scene, records, and stops
by itself when the last scene has had its hold. It films the board, so the show's clock in
a take is the player's; nothing in `recording/` knows of either clock.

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
- **Onion skin**: under each flipbook frame, the frame before it is drawn faintly, moved to
  lie where this one is and cut off at its edge. It is a way of looking, like the grid, kept
  per browser and on by default. It is never in a play, a recording or an export: the
  engine knows a scene is being played (`is_playing`), which is not the same as something
  still coming in — a flipbook frame is shown whole and is played all the same.
- **Shows what it holds: Drawn in / At once** is the same field by hand, for any scene: a
  title card that should simply be there, or a flipbook frame that should draw itself in.

Eight drawings a second is the default hold (125 ms): "on threes" at twenty-four frames a
second, the rate hand-drawn animation is most often made at. Each frame's hold is its own.

## Export, frame by frame

The recorder films the board as it plays, so a slow computer makes a slow video. The export
does not film: it **steps**. `planShots` (`export/videoExport.ts`) lists every picture of the
video — a moment of a scene, or a point on the camera's flight between two — and
`renderVideo` puts each on the board, waits for it to be painted, and takes it, however long
that takes. Every frame is exactly `1/fps` apart, and the file is the same on every machine.

**The show's clock in an export is the frame's own time in the video**: `n / fps` for the
nth picture, a flight's pictures included (`renderVideo`, `taken * step`). It is read off
the count and off no clock, so what loops goes on through a scene change and a flight as
it does when played, and the same shots are the same pictures every time they are rendered.

| what                                                                | where                   |
| ------------------------------------------------------------------- | ----------------------- |
| every picture of the video, and the loop that takes them            | `export/videoExport.ts` |
| frames to a `.webm`: EBML, clusters, cues                           | `export/webm.ts`        |
| frames to a `.gif`: a palette, LZW                                  | `export/gif.ts`         |
| the browser's side: a mirror canvas, `VideoEncoder`, `getImageData` | `export/boardExport.ts` |

- **WebM** is encoded by the browser (`VideoEncoder`, VP9 or VP8) at the board's own size and
  30 frames a second, and put in its container here. Every length in the file is known when
  it is written and it has a `Duration` and cues, so any player can seek in it — which the
  live recorder's WebM cannot promise (`docs/reference/recording.md`).
- **GIF** is 10 frames a second and at most 480 wide. It is rendered twice — once to count the
  colours, once to write the frames with them — so a long video is never held in memory as
  pixels. The two passes are the same pictures because nothing is carried from one to the
  next: each picture is told its scene, its moment and its place in the video, all three
  from the plan (`videoExport.test.ts` › "shows the same pictures the second time through").
- **After the camera moves, a shot waits.** The engine paints a moving camera quickly and
  comes back for the full picture once it is still (`docs/reference/rendering.md`), so a
  shot after a move waits for that second paint.
- The file is kept with the takes, under the drawing's name, and downloads like one.

The two encoders are this project's own, not packages: the repo holds every dependency for
seven days and a new one needs the owner's word, and a GIF and a video-only WebM are small,
old and fully specified. Each is tested against a reader written from its format, and against
the browser's own decoder (`e2e/videoExport.spec.ts`), which is the one that matters.

## Known limits

- **A stroke is traced at an even speed.** A freehand element stores its points and not when
  each was drawn, so the tracing is not in her original rhythm.
- **Stepping by hand shows everything.** Presenting without Play is the board as it is:
  frames with their borders, later scenes drawn. Only a played scene hides them.
- **No pen and no hand.** Nothing follows the tip of the line being drawn.
- **Pause does not stop a camera already on its way.** The flight is the presentation's
  (`animateCamera`), which can be cancelled and not held: paused mid-flight, both clocks
  stop and nothing on the board moves, and the camera glides on and lands on the empty
  scene, which waits for Play.
- **A played show and its export are not the same length.** The clocks are handed to the
  engine the same way, but the timelines differ: an export has no flight into its first
  scene and its flights are a whole number of frames, where a played flight takes the time
  it takes. So a loop is at another point of its cycle at a given scene's start in the two
  — it never starts again in either.
- **A character acts by a pose at a time.** What happens once — an arm that rises and
  stays — is an act (`docs/reference/rig.md`); a drawing that changes shape from one
  moment to the next is still a flipbook, a frame at a time.
- **No sound.** A voice is recorded over a play with the recorder's microphone
  (`docs/reference/recording.md`), not stored with the scenes.
- **Fade between scenes is stored and not offered.** Nothing blends two scenes yet, so it
  plays as a cut, and the panel offers Fly and Cut.
- **The scene list shows every flipbook frame as a scene of its own.** A run of them is
  not folded into one row.
- **A phone and a tablet have the Animate and Scene rows in a simpler form**
  (`docs/reference/mobile.md` › "Animate and Scene"): the first motion and an act's turn.
  The flipbook buttons and "Play this scene" are the desktop's.
- **Record the video is the live recorder's**: a slow computer records a slow video. The
  export above is the one that is the same everywhere.
- **No MP4 from the export.** A browser's `VideoEncoder` gives H.264 frames, but an MP4's
  container is not written here. MP4 comes from the live recorder, where the browser
  records it.
- **A GIF has 256 colours**, the most used of the video's. An antialiased edge can come out
  a shade off; a photograph on the board will band.
- **An export needs the tab in front.** A tab in the background is given no frames to draw,
  and the export waits.
- **An arrow with a label shows the gap for its label** before the label has faded in.

## Tests

- `engine/…/tests/ci_playback.rs` — the timeline, the reveal at a moment, the fields through
  a scene document, playback writing nothing, the two edits as one step each; the four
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
- `e2e/flipbook.spec.ts` — the buttons; ink where the frame before would be, and none with
  the onion skin off.
- `packages/contract/tests/element.test.ts` — the two fields accepted, refused, never added.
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
