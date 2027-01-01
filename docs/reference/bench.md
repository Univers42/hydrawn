# `/bench`: what this device can do

`CLAUDE.md` points to `docs/reference/<area>.md`; this is the page for `/bench`. A fresh
design, 2026-12-29: Excalidraw has no such page.

## Why it exists

The budgets (`docs/reference/browser-tests.md` › "The budgets") say what a developer's
machine and CI's runner do, both in a headless browser painting in software. They say
nothing about the tablet or the phone a person actually holds, and nothing about which
encoders its browser has — which decides whether Download can give her an MP4 at all.
`/bench` is the same boards and the same questions, asked on that device, written as
sentences she can copy into a message.

It is a route of the app in every build (`apps/web/src/routes/bench/+page.svelte`), so the
public site has it at `/bench`. Nothing is saved and nothing leaves the page.

## What it prints

**A video made here** — first, and in sentences: the file Download makes on this browser of
a drawing with a voice on it, and whether that voice can be recorded here. It is the panel's
own decision (`export/filmChoice.ts` › `filmOffer`) and not a second one
(`lib/bench/answers.ts` › `deviceAnswers`).

**This browser** — each row is a question put to the browser itself, never a guess from
its name (`lib/bench/capabilities.ts`). **The encoders are tried and not asked**, by the
same trial Download goes by (`export/encoders.ts` › `filmCan`): Firefox 155 on Linux
says yes to VP9 and refuses the first picture, and this page said yes where Download said
no.

| row                                               | how it is asked                                                         |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| Video for MP4 (H.264), for WebM (VP9 or VP8)      | a dozen pictures of 640 by 360 go through it                            |
| Sound for MP4 (AAC), for WebM (Opus)              | a third of a second of sound goes through it                            |
| Live recording as MP4, as WebM; voice (Opus, MP4) | `MediaRecorder.isTypeSupported`                                         |
| Keeps the screen on during an export              | `navigator.wakeLock` is there                                           |
| Keeps what is stored here safe from clean-ups     | `navigator.storage.persisted()`; "cannot tell" where it cannot be asked |
| Tells the page when it is idle                    | `requestIdleCallback` is there                                          |
| Screen, processor threads, memory, browser        | what the browser reports                                                |

**This device** — a button, about half a minute, on a 16:9 board as wide as the page
(`lib/bench/run.ts`). Each says what its figures mean first — good, fair or poor, in a
sentence and by the bar beside it — and the figures after, for whoever is asked for help:

| measurement                              | what is run                                                                                        | what is printed                                                                  |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 5,000 shapes on screen, moved and zoomed | 120 frames of panning and 120 of zooming, everything on screen                                     | frames a second, the longest wait for a frame, the engine's own cost a frame     |
| 84 pictures made ready                   | a film of 6 scenes of 14 vector pictures (13.7 MB), decoded a few a frame (`engine.picturesReady`) | how long, how long each, the longest wait for a frame meanwhile                  |
| The gallery's small picture              | `engine.thumbnailStep`, 8 ms a step                                                                | how many steps, the longest                                                      |
| Six scenes of pictures played            | each scene waited for (`engine.sceneReady`) and shown for its 0.96 s on the page's clock           | frames a second, how late it ended and how much of that was waiting, empty boxes |
| Three seconds of video exported          | the real exporter (`export/boardExport.ts`), at 720 on the short side                              | how long it took, and what a minute would take                                   |

## What it does not do

- **It is smaller than the budgets' boards**, so that a phone gets through it: 84 pictures
  and not 308, three seconds of video and not sixty, at the page's width and not 1920 by 1080. It says how fast a device is, not whether a film of any size will play on it.
- **An encoder is tried small**, 640 by 360: Download tries again at the film's own size
  before it begins. For the recorder's formats "yes" is the browser's word. The export it
  runs is an MP4 where the browser makes one, and a WebM where it does not.
- **Where good becomes fair is a choice** (`answers.ts`): 50 frames a second, 100 ms without
  one, a minute to make a minute. They are not the budgets.
- **It does not test the microphone, the pencil, or a file a phone will accept.** Those
  are a person's to check (`docs/reference/device-checklist.md`).
- **Every word is in `lib/bench/words.ts`**: the sentences in English and in French, the
  names of the rows and the figures still in English only.
- **The results are of this run.** A device that is warm, on battery saver or busy with
  something else prints other numbers; it keeps no history.

## The heavy board

`/bench` is not where a heavy board is measured: a phone would not get through one. That board
is `perf/scene-heavy.ts` › `buildHeavyScene()`, 15,740 shapes and about 456,000 points on sheets
of 1920 by 1080, made up from a seed and stored nowhere (it is 15 MB as a file). Nearly six
in ten of its shapes have no outline. Give it 20,000 / 15,740 for the most a board may hold.

`e2e/heavyBoard.spec.ts` holds the counts on it ("The ruler" in [`rendering.md`](rendering.md)).
For times, a browser with a graphics card is needed, so not the Playwright image:

1. Serve the app, open the board, press Shift+1, and put the gallery's picture off
   (`requestIdleCallback`), which is idle work on paths of its own in the middle of what is timed.
2. `engine.resetDebugCounters()`, 150 wheel events with Ctrl down, one an animation frame, then
   wait until `debugSnapshot().rendering.dirty` is false.
3. Read `debugSnapshot().rendering`. Zoom in, out, in and out: the first way out makes paths,
   the second should make none.
4. Before and after **in turns**, three times, with the machine's load beside each figure. One
   run of each says little: the same engine gave 140 and 219 ms for its longest frame, within
   ten minutes, at two loads.

On 2026-12-31, in Chrome and in WebKit on a developer's Mac, 1440 by 900 at two pixels a pixel,
the middle of three turns (the second row is of the second zoom out, and counts a shape once
however many paths it has, `pathCacheMisses`):

|                                        | before (Chrome, WebKit) | now (Chrome, WebKit) |
| -------------------------------------- | ----------------------- | -------------------- |
| strokes in no colour, in one repaint   | 9,086                   | 0                    |
| shapes whose paths it makes again      | 23,847 and 23,871       | 0                    |
| whole repaints in the second zoom out  | 19 and 26               | 15                   |
| longest frame of the second zoom out   | 158 and 166 ms          | 58 and 64 ms         |
| one repaint of the whole board         | 69 and 108 ms           | 48 and 56 ms         |
| the tab after two zooms out, in Chrome | 636 MB                  | 570 MB               |

## Tests

`apps/web/src/lib/bench/capabilities.test.ts` (each row against a browser handed in),
`answers.test.ts` (what Download gives in five kinds of browser, and each figure's grade),
`measure.test.ts` (frames into a pace), `e2e/bench.spec.ts` (the page opens, asks, runs
every measurement and prints a number for each; on a phone's screen nothing scrolls
sideways and the button is 44 px high).
