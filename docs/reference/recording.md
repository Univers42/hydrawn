# Recording the board

`CLAUDE.md` points here. Recording turns what the board shows into a video file, in the
browser and nowhere else. **No oracle**: Excalidraw records nothing, so this is a fresh
design, like presentation mode.

It is the **live** recorder: it records what the board painted, at the speed it painted it.
The frame-exact export, which renders a timeline one frame at a time, is a different
mechanism: `docs/reference/playback.md` › Export.

## Where it is

The **Video** section of the panel's board tab (`PanelVideo.svelte`, inside
`DrawInspector.svelte` — the one panel, `panelTabs.ts`). While a recording runs, a pill
under the top bar says so and stops it (`RecordingPill.svelte`): the panel can be closed and
presenting hides it, and a running recording must never be out of sight. The presentation
bar has a Record button for the same reason.

## Which module owns what

| what                                                                   | where                         |
| ---------------------------------------------------------------------- | ----------------------------- |
| which format, the file's name, the recorder's one-take-at-a-time state | `recording/recorder.ts`       |
| the canvas as a steady stream                                          | `recording/capture.ts`        |
| where takes are kept                                                   | `recording/recordingStore.ts` |
| every decision between the button and the kept file                    | `recording/session.ts`        |
| the browser's globals, named once                                      | `recording/boardRecording.ts` |

`session.ts` is handed everything from outside — the stream, the microphone, the clock, the
store — so a refused microphone, a full disk and a browser that records nothing are unit
tests. `boardRecording.ts` is only the plugs; `e2e/recording.spec.ts` is what runs it.

## The canvas is the picture

The board is one `<canvas>` and every control floats above it in the DOM, so the canvas's
own stream has none of the chrome in it. It does have what the **engine** paints: the
selection's handles, a peer's laser. It does not have what the DOM draws over the board: a
peer's cursor, an embed's page, the text being typed in its editor.

Nothing is drawn onto the canvas to record it. The picture is the engine's.

## Why there is a second canvas

The board's own stream is not enough. A canvas stream carries a frame only when the canvas
is drawn to, and the engine draws only when something changed
(`docs/reference/rendering.md`). A board she talks over without touching records as nothing
at all. **Measured** in Chromium (Playwright 1.63's build), a still 640×360 canvas for 1.5
seconds:

| how the stream was taken                         | bytes recorded       |
| ------------------------------------------------ | -------------------- |
| `captureStream(30)`, nothing redrawn             | 0, in every format   |
| `captureStream(0)` pumped with `requestFrame()`  | 0, in all but one    |
| `captureStream(30)` of a canvas redrawn per tick | 16,000 to 37,000     |
| a **mirror** redrawn per tick from a still board | a playable 2.0 s MP4 |

So the recording is taken from a mirror canvas, onto which the board's pixels are copied
thirty times a second (`capture.ts` › `captureBoard`). Every copy is a draw, so every tick is
a frame. The mirror only copies what the engine painted: it computes nothing about the scene
and draws nothing onto the engine's canvas.

The video keeps the size the board had when the take began. If the window is resized
mid-take, the board is fitted into that size whole, letterboxed, never stretched.

A recorder that was still given no frames hands back a file of no bytes. The session does
not keep it and says so (`session.ts` › `stop`).

## Formats

The container is the browser's choice. `RECORDING_TYPES` lists what is asked for, MP4 first
because every phone and editor opens it, then WebM. The panel offers a format row only when
the browser records more than one. A file's name ends in what the file is.

## Where a take goes

Into a database of its own, `hydrawn-recordings`, not the drawings'
(`autosave/draftDb.ts`). A recording is megabytes where a scene is kilobytes, is never
synced or shared, and must not be able to cost a drawing; and a separate database needs no
upgrade of the one every open board holds.

- Nothing is uploaded. A take leaves the browser as a download (`draw-chrome/download.ts`).
- Deleting a drawing in the gallery deletes its recordings.
- A take the browser has no room for is **not lost**: it stays in memory, named, with a
  Download button and a notice, until it is downloaded or discarded.
- Leaving the board mid-take ends the take and keeps it. So does the tab finding out that it
  is older than the site (`docs/collaboration.md`), because Stop goes out of reach with the
  rest of the board: Reload waits until the take is kept, and one the browser has no room for
  is offered for download beside it. A show is left to end, and its recording with it.

## Known limits

- **A slow computer records a slow video.** The recorder cannot produce a frame the board
  did not paint. That is what the frame-exact export is for.
- **Record the video** plays the board scene by scene and stops by itself
  (`docs/reference/playback.md`). It is the same recorder: it records the play as it runs.
- **A background tab records fewer frames.** The copying runs on a browser timer. The recording
  keeps its real length and gets less smooth.
- **Chromium's WebM has no duration in its header**, so some players cannot seek in it
  until it has played through. Its MP4 does not have that limit.
- **The picture is the canvas's pixel size**, which is the window's size times the screen's
  pixel ratio. There is no size preset yet.
- **A picture from another origin taints the canvas**, and a tainted canvas cannot be
  recorded. The notice says so.

## Tests

- `recording/*.test.ts` — the format choice, the file name, the recorder's states, the
  capture pump, the store, and every path of the session.
- `e2e/recording.spec.ts` — a take is made, survives a reload, downloads as a file whose
  first bytes are a real container, plays in a `<video>` at the canvas's size, and deletes.
