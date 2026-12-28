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
  pixels.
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
- **Only the scene being played is animated.** A later scene that is already in view, in a
  frame nested inside this one say, is drawn whole.
- **A frame's border and its name are part of the picture**, as they are when presenting.
- **Fade between scenes is stored and not offered.** Nothing blends two scenes yet, so it
  plays as a cut, and the panel offers Fly and Cut.
- **The scene list shows every flipbook frame as a scene of its own.** A run of them is
  not folded into one row.
- **A phone and a tablet have no Animate or Scene rows yet.** Their compact style chrome
  (`docs/reference/mobile.md`) does not carry them; a board animated on a desktop still
  plays there.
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
  a scene document, playback writing nothing, the two edits as one step each.
- `engine/…/tests/ci_reveal.rs` — a path cut by length and on the curve, an outline as its
  stroked sets in order, a stroke between its samples, a text never cut inside a letter.
- `engine/…/tests/ci_flipbook.rs` — the next frame's place, name, timing and path step; a
  copy's children; a frame in the way stepped over; a cel played whole; the ghost's elements
  and offset, and its absence while playing and in an export.
- `e2e/flipbook.spec.ts` — the buttons; ink where the frame before would be, and none with
  the onion skin off.
- `packages/contract/tests/element.test.ts` — the two fields accepted, refused, never added.
- `apps/web/…/scenePlayer.test.ts` — every state of the player with a fake clock.
- `apps/web/…/export/*.test.ts` — the plan of shots, the loop's order and its cancelling;
  a GIF read back pixel for pixel through a full code table; a WebM walked as the tree it
  claims to be, its cues pointing at its clusters.
- `e2e/videoExport.spec.ts` — a `<video>` plays the WebM at the length its scenes say and
  seeks to its middle; the browser's `ImageDecoder` counts the GIF's frames; a cancelled
  export keeps nothing.
- `e2e/playback.spec.ts` — the rows write and read back; while paused an element that has
  not begun has no ink on the canvas; the drawing is untouched by a play; Record the video
  ends by itself with a take kept.
