# Recording the board

`CLAUDE.md` points here. Recording turns what the board shows into a video file, in the
browser and nowhere else. **No oracle**: Excalidraw records nothing, so this is a fresh
design, like presentation mode.

It is the **live** recorder: it records what the board painted, at the speed it painted it.
Download, which makes the video a picture at a time, is a different mechanism and the one
to use wherever it works: `docs/reference/export.md` › "Download".

A recording or exported video made from a named presentation takes its presentation name in the filename. See [Several presentations on one board](videos.md).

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
- **A take just kept is brought into sight**, once (`recording/session.ts` › `fresh`,
  `PanelVideo.svelte`): the panel is longer than a screen, and its Download was otherwise
  below the fold with nothing on the screen changed. Not a video made by Download, which is
  saved already and said under its button ([`export.md`](export.md)).

## A voice on each scene

**DESIGN, ours** (2026-12-29). No oracle: Excalidraw stores no sound. A scene can be given
a voice — a take recorded from the microphone, or any sound file brought in — and the
voice is the scene's: it travels with the drawing, it is heard whenever the scene is
played, and the scene lasts as long as it (`docs/reference/playback.md` › "How long a
scene lasts"). Reordering scenes, or recording one again, never moves another's sound:
a voice is stored on its scene and not at a time. The timeline (`docs/reference/band.md`)
draws it under its scene, and a scene moved there carries it.

It is not the recorder above, which films the board. This records sound only, a scene at
a time, and stores it in the drawing.

### What a person does

Two presses a scene. In the **Voice** step of the board tab (`PanelVoice.svelte`) every
scene is listed in the order it plays, with its sentence. **Record** asks for the
microphone, starts the take and plays the scene from its start; a bar under the top bar
shows the sentence to read, the take's clock and how loud the microphone hears her
(`VoicePrompter.svelte`). **Stop and keep** writes the take on the scene. **Record again**
replaces it, **Bring in a sound…** takes a file instead, **Listen** plays the scene where
it stands, **Remove the voice** takes it away, and one undo takes any of these back — from the panel
too, where the focus still is (`shortcuts.md` › "Undo, from anywhere"). The
same row is in a selected scene's own rows, under how long it lasts
(`SceneVoiceRow.svelte`, one component for the desktop's Scene section, a phone's sheet
and a tablet's popover).

A scene **someone else in the room holds** takes none of these, as nothing else on it can
be changed: the press says whose it is. When they take it while she records, the take is
kept waiting — the row says so — and goes on the scene once they let go.

**Stop lets the last sound in first** (`VoiceRecorder.stop`). The browser encodes on a thread of
its own and hands the packets to the page's, and Chromium's `MediaRecorder.stop()` drops those
still waiting there: a page busy for half a second as Stop was pressed lost the last half second
said. So the page's thread is given up for one turn before the recorder is stopped.

The bar has a place of its own for the reason the recording pill has: the panel that
started the take can be closed, a phone's sheet covers the board, and that the microphone
is on must never be out of sight.

A tab that learns it is **older than the app** while she records ends the take there
(`VoiceSession.finish`, called by `board/Board.svelte` › `stopEditing`): the microphone is let
go, the take goes on its scene and Reload waits for the save. It does not wait for somebody to
let go of the scene, and begins no other. Where the scene could not be saved, the copy in this
browser holds it and the line above Reload says so (`docs/collaboration.md` › "A tab older
than the app").

### Where a voice is kept

Two things on the frame, apart because one is small and the other is not
(`engine/…/scene/voice.rs`, `packages/contract/src/element.ts`):

| field         | what                                                                                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scene.voice` | which take it is (`id`), how long (`ms`), how loud every 20 ms (`env`, a byte each, base64), the gain that levels it (`gain`, percent), its two ends (`from`, `to`) |
| `sound`       | the bytes, as a `data:audio/…;base64,` URL                                                                                                                          |

Both optional and undefaulted: a frame nobody narrated says nothing of either, and is
written as it always was (`ci_voice.rs`). The engine plays no sound and decodes none. It
keeps the two together, tells the one length rule how long the voice is heard, and tells
whoever plays or exports a scene what to lay at its first moment: the part of the take
between its two ends, at its gain (`engine.scenePlan()` › `voice`, `engine.sceneVoices()` ›
`plan`).

- **The file is kept as it came.** A take is recorded at 32 kbit/s, one channel
  (`sound/voiceRecorder.ts`): Opus in WebM where the browser's recorder writes it, AAC in
  MP4 where it does not (Safari before 18.4). The format is asked for, never assumed, and
  a browser that can record neither says so and still takes a file. A file brought in is
  whatever the browser decodes — MP3, M4A, WAV, Ogg, FLAC — up to 4 MB and ten minutes.
- **Levelling is a number, not a new file.** When a take is kept it is measured once
  (`sound/clip.ts`, `sound/envelope.ts`): its loudness every 20 ms, the gain that brings
  its loudest moment to 0.89 of full scale so every take plays at one level whatever the
  microphone, and where its speech starts and ends — the quiet before the first word and
  after the last is trimmed, but for a tenth of a second.
- **A trim is two numbers.** The row's two sliders move the ends (`engine.trimSceneVoice`);
  the take is not cut, and what is trimmed away is drawn dimmed and can be brought back.
- **A new recording is a new take.** Its `id` is new, which is how every side knows the
  sound it holds is not this one's (below).
- **The loudspeaker is woken inside her press.** A browser gives a page no sound until it
  is touched, and Safari and Firefox only let it be asked for in the handler of that
  touch: asked a frame later, when the first sample is due, the answer is silence. So
  Play, Listen, Record, the slider and the button that opens the file picker each call
  `BoardVoice.wake()` before anything else (`sound/browserVoice.ts`).
- **What went wrong is said on the row she pressed**, over its buttons, and brought into
  view: on a scene's own row as in the list, and never at the top of a list she has
  scrolled past (`VoiceState.about`, `VoiceNotice.svelte`). A refused microphone, a device
  that has none and one another program is using are three sentences: only the first has
  anything to allow.
- **A take outlives its scene.** The scene undone while she is speaking, Stop and keep
  still keeps the take in this browser and says so; brought back, the scene's row offers
  it.
- **A browser that cannot record says so** — "This browser cannot record sound here. Bring
  in a sound file instead." — and shows no Record button: nothing is offered that would
  do nothing.

### Kept safe

- **In the drawing.** A voice is saved with its scene, shared with it, and written in the
  downloaded `.osidraw` file.
- **In this browser as well.** Every take is also kept in a database of its own,
  `hydrawn-voices` (`sound/takeStore.ts`; `idb/slugDb.ts` says why not the drawings'), one
  take a scene. It is the copy for the two ways a voice goes missing without her taking it
  away: **a page that does not know the fields** — an app left open from before a scene
  could have a voice — edits the frame and writes it back without them; and an undo too
  many. Where the frame still names the take and has lost its sound, the sound is put
  back as soon as this page sees it gone — by itself, so it is no step of undo, and not in
  the middle of a drag; where the voice is gone altogether, the scene's
  row offers **Put back the last recording** and does nothing until she says. Removing a
  voice forgets its take; deleting a drawing deletes its takes.
- **The first take asks the browser to keep this site's data** (`navigator.storage.persist`),
  so a take is not the first thing a full disk clears.

### Sent once: big bytes

A sound is megabytes where every other field of a frame is a few characters. It is carried
as an image's picture is, by one list of such fields (`BLOB_FIELDS`,
`packages/contract/src/blobs.ts`) — `docs/reference/architecture.md` › "Big bytes" has the
whole path. In short: the save and the live link leave a sound off every edit of its scene
once the other side has it; the server and a shared drawing's online copy keep each sound
once, beside the scene; and a sound too long for one frame of the live link — more than
about five seconds of voice — goes by the stored copy, and the room is told to read it.

Measured, `e2e/liveSync.spec.ts` and `e2e/public/voice.spec.ts`: a voice of a quarter of
a megabyte reaches a second browser whole while no frame of the relay is over its 64 KiB
and all the frames together are under an eighth of the sound; the scene is then renamed,
resized and reordered and the server is sent the sound once in all. A narrated drawing of
36 scenes, six seconds each, is shared with no refusal and its online copy is 0.6 MB.

### What a shared drawing's size means for sound

The public build's shared drawing holds **10 MB in all**, pictures and voices together,
and at most 200 of them (`packages/store/src/limits.ts`). At 32 kbit/s a second of voice
is 4 kB, so the whole 10 MB would be about forty minutes of voice; a narrated film of
three dozen scenes is under a megabyte. The Voice step says what the voices weigh and
what a shared drawing holds, and where the online copy has refused the drawing for its
size it says so there too: the voices are safe on this device, people with the link do not
get what was added last, and a picture or a voice has to go. A drawing already over it when
she presses **Share live** is not shared: the dialog says what it is over, what its voices
come to and what to do (`sharing/words.ts`), there is no link, and the header says nothing
of an online copy, because there is none. A voice deleted, or its scene, is not sent again
to say so, and takes no more of the 10 MB. The Docker build keeps each
sound in a document of its own beside the board (`apps/api/src/boards/pictures.ts`), so
the board's 16 MB is not spent on them.

### Which module owns what

| what                                                                    | where                                          |
| ----------------------------------------------------------------------- | ---------------------------------------------- |
| which format, 32 kbit/s, one take at a time, the microphone let go      | `sound/voiceRecorder.ts`                       |
| a file into `sound` and `scene.voice`; what is refused and why          | `sound/clip.ts`                                |
| loudness every 20 ms, the levelling gain, where the speech is, the bars | `sound/envelope.ts`                            |
| every decision between Record and the voice on the scene                | `sound/voiceSession.ts`                        |
| the voice following the scene's clock; a moment of it from the slider   | `sound/voicePlayer.ts`                         |
| the takes decoded ahead of the scene that needs them                    | `sound/voiceBank.ts`                           |
| this browser's spare copy of each take, and what it can give back       | `sound/takeStore.ts`                           |
| what the rows are handed, the sizes, the two trim ends                  | `sound/voiceHost.ts`                           |
| every word, in English and in French                                    | `sound/words.ts`                               |
| the browser's globals, named once; the pieces put together              | `sound/browserVoice.ts`, `sound/boardVoice.ts` |

Everything but the last row is handed what it needs from outside, so a refused microphone,
a recorder that dies, a file that is no sound and a clock that stands still are unit
tests.

## Known limits

- **A voice is one sound a scene.** No music under it, no second voice, no sound that runs
  across scenes.
- **A voice longer than its scene is cut with the scene.** That only happens where a time
  is typed in Stays for that is shorter than the voice.
- **"Record the board" has no voices in it**, only the microphone when that is on: nothing
  is being played. "Record the video" has them (below).
- **An older page strips a voice.** A page opened before a scene could have a voice does
  not know the fields, and an edit of the frame there writes it back without them. The
  take is kept in the browser that recorded it and can be put back; nothing yet stops the
  older page from editing.
- **A take is not checked across browsers here.** That a take recorded in Safari plays in
  Chrome and the reverse is on the list a person runs (`device-checklist.md`).
- **In a room, a short voice is saved by each person once.** A sound that rides a frame of
  the live link is saved to the server by whoever receives it too, as a small picture is;
  one that goes by the stored copy is saved once, by whoever made it.
- **A slow computer records a slow video.** The recorder cannot produce a frame the board
  did not paint. That is what the frame-exact export is for.
- **Record the video** plays the board scene by scene and stops by itself
  (`docs/reference/playback.md`). It is the same recorder: it records the play as it runs,
  with the scenes' voices as they are heard — a copy of what the loudspeaker is given
  (`sound/browserVoice.ts` › `tap`), the microphone joined to it when it is on, since a
  recorder writes one sound. **Under them is a silence that never stops**: a recorder that
  writes an MP4 lays one voice straight after another when the stream between them gives
  no samples, and every voice after the first gap came too early — two seconds early for
  two seconds of nothing said, in Chrome's MP4 and not in its WebM. It is what Download
  sends her to where a browser puts no sound in a file made picture by picture (Safari
  before 26, Firefox on Linux), or no video at all.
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
- `sound/*.test.ts` — every module of a scene's voice, each alone.
- `engine/…/tests/ci_review_data.rs` — a sound, or a picture and its plan, that arrives during
  a drag, kept whether the drag is or not; a scene somebody holds refusing its sentence and
  its voice; a sound put back being no step of undo.
- `engine/…/tests/ci_voice.rs` — where a voice is kept, how long it makes its scene, and
  what every side keeps of a sound that arrives without its bytes.
- `e2e/voice.spec.ts` — a voice is recorded in two presses, brought in, trimmed, heard,
  undone and put back, on a desktop, a phone and a tablet. **The microphone is a click
  track** (`e2e/voice.ts`): four tones at known, uneven times. A take is decoded and its
  tones found, so silence or any other sound fails; and what the page plays is read off
  the audio thread against the scene's clock, tone by tone
  (`docs/reference/browser-tests.md` › "A microphone, and an ear").
- `e2e/liveSync.spec.ts` — in a room with the relay's real limit, a voice and a photo
  reach the other screen and are sent to the server once.
- `e2e/public/voice.spec.ts`, `e2e/public/nothingLeaves.spec.ts` — a narrated drawing of
  36 scenes shared whole; a voice on a drawing never shared goes nowhere.
