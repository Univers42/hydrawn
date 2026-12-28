# Playback: a board played as a video

`CLAUDE.md` points here. A board can be played scene by scene, each element coming in as if
drawn by hand. **No oracle**: Excalidraw animates nothing, so this is a fresh design, built
on the presentation (`docs/reference/presentation.md`) and recorded by the recorder
(`docs/reference/recording.md`).

## The one idea

**A scene is a frame, and a scene's timeline is its children entering one after another in
the order they were drawn.** Array order is creation order and z-order
(`docs/reference/zorder.md`), so a board she drew top to bottom plays top to bottom with
nothing set. The settings are the three ways to depart from that.

| setting                      | where      | what it changes                                                              |
| ---------------------------- | ---------- | ---------------------------------------------------------------------------- |
| Enter: Draw, Fade, Pop, None | an element | how it comes in. Draw traces it; None is there from the scene's first moment |
| Start: After, With           | an element | whether it waits for the one before it, or starts with it                    |
| Speed: Slow, Normal, Fast    | an element | how long its entrance takes                                                  |
| Stays for                    | a frame    | how long the finished scene is held before the next                          |
| Then: Fly, Cut               | a frame    | how the scene gives way: the presentation's flight, or at once               |

An element nobody has animated stores nothing. A board saved before any of this reads
exactly as it did.

## Who owns what

The law holds: **the engine owns the render data**. What a scene looks like at a moment,
how long an element takes, and how long a scene lasts are all Rust. The web app owns the
clock and nothing else, as it does for the presentation's flight.

| what                                                                         | where                                                    |
| ---------------------------------------------------------------------------- | -------------------------------------------------------- |
| the timeline: who enters when, for how long                                  | `engine/crates/draw-engine/src/scene/playback.rs`        |
| drawing part of something: an outline so far, a stroke so far, a text so far | `engine/…/src/render/reveal.rs`                          |
| the moment on screen, and the two edits                                      | `engine/…/src/engine/playback.rs`                        |
| painting an element so far                                                   | `engine/…/src/wasm/paint.rs` › `REVEAL`, `replay_traced` |
| the fields on the wire                                                       | `packages/contract/src/element.ts` › `enter`, `scene`    |
| the clock: play, pause, on to the next scene                                 | `apps/web/src/lib/draw-chrome/scenePlayer.ts`            |
| the rows                                                                     | `DrawInspector.svelte` › Animate, Scene; `inspector.ts`  |

`engine.setPlayback(frameId, tMs)` shows a scene as it looks `tMs` after it began.
**It writes nothing**: no element changes, no step of undo, no event, nothing synced or
saved. It is session state like the eraser's marks, and painted the same way: a revision
the cached layer is keyed on (`render/scroll.rs` › `chrome_digest`). `clearPlayback()` ends
it. What has arrived is not in the reveal map at all and is painted as it always is, so a
scene at its end is the scene, byte for byte.

## How a thing is drawn in

- **A shape**: its outline traced first, as a hand would, and its fill coming in under the
  end of that, so a shape is never a block of colour with no edge.
- **A stroke, a line, an arrow**: along its length. An arrow's head goes on once its line is
  drawn.
- **A text**: letter by letter.
- **A picture, a page, a note, a frame**: nothing to trace, so Draw fades them in.
- **A label**: with its shape, fading in as the shape finishes. Never a step of its own.

A path is cut **by length, not by operation**: a rectangle's side is one curve and its
corner another a tenth as long, and tracing an operation at a time would crawl round the
corners and leap down the sides (`ci_reveal.rs`).

Partial paths are built afresh and cached nowhere. The path cache holds a shape's whole
geometry; a part of it is a different path every frame for the second an entrance lasts.

## Playing

`ScenePlayer` (`scenePlayer.ts`) is the presentation with the next step taken for her:

1. It empties a scene **before** the camera gets there, so nothing is drawn on arrival.
2. The clock does not run during the flight, so a long flight eats none of the drawing.
3. It shows the scene at each frame, holds it, and goes on the way the scene says.
4. At the end the last scene stays, drawn as it is.

**▶ Play** is in the panel's Scenes section and on the presentation bar, which also pauses
it. A step by hand (an arrow key, Next) takes the show back from the player.
**Record the video**, in the Video section, plays from the first scene, records, and stops
by itself when the last scene has had its hold.

## Known limits

- **A stroke is traced at an even speed.** A freehand element stores its points and not when
  each was drawn, so the tracing is not in her original rhythm.
- **Only the scene being played is animated.** A later scene that is already in view, in a
  frame nested inside this one say, is drawn whole.
- **A frame's border and its name are part of the picture**, as they are when presenting.
- **Fade between scenes is stored and not offered.** Nothing blends two scenes yet, so it
  plays as a cut, and the panel offers Fly and Cut.
- **A phone and a tablet have no Animate or Scene rows yet.** Their compact style chrome
  (`docs/reference/mobile.md`) does not carry them; a board animated on a desktop still
  plays there.
- **The recording is the live recorder's**: a slow computer records a slow video. A
  frame-exact export is not here yet.
- **An arrow with a label shows the gap for its label** before the label has faded in.

## Tests

- `engine/…/tests/ci_playback.rs` — the timeline, the reveal at a moment, the fields through
  a scene document, playback writing nothing, the two edits as one step each.
- `engine/…/tests/ci_reveal.rs` — a path cut by length and on the curve, an outline as its
  stroked sets in order, a stroke between its samples, a text never cut inside a letter.
- `packages/contract/tests/element.test.ts` — the two fields accepted, refused, never added.
- `apps/web/…/scenePlayer.test.ts` — every state of the player with a fake clock.
- `e2e/playback.spec.ts` — the rows write and read back; while paused an element that has
  not begun has no ink on the canvas; the drawing is untouched by a play; Record the video
  ends by itself with a take kept.
