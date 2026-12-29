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

**This browser** — each row is a question put to the browser itself, never a guess from
its name (`lib/bench/capabilities.ts`):

| row                                               | how it is asked                                                         |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| Video for MP4 (H.264), for WebM (VP9, VP8)        | `VideoEncoder.isConfigSupported` at 1920 by 1080, 30 a second           |
| Sound for MP4 (AAC), for WebM (Opus)              | `AudioEncoder.isConfigSupported`, mono, 48 kHz                          |
| Live recording as MP4, as WebM; voice (Opus, MP4) | `MediaRecorder.isTypeSupported`                                         |
| Keeps the screen on during an export              | `navigator.wakeLock` is there                                           |
| Keeps what is stored here safe from clean-ups     | `navigator.storage.persisted()`; "cannot tell" where it cannot be asked |
| Tells the page when it is idle                    | `requestIdleCallback` is there                                          |
| Screen, processor threads, memory, browser        | what the browser reports                                                |

**This device** — a button, about half a minute, on a 16:9 board as wide as the page
(`lib/bench/run.ts`):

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
- **"Yes" is the browser's word.** `isConfigSupported` has been seen to say yes for a
  configuration that fails on its first frame; only the exported file tells. The export
  it runs is an MP4 where the browser makes one, and a WebM where it does not.
- **It does not test the microphone, the pencil, or a file a phone will accept.** Those
  are a person's to check (`docs/reference/device-checklist.md`).
- **Every word is in `lib/bench/words.ts`**, in English; no translation is built.
- **The results are of this run.** A device that is warm, on battery saver or busy with
  something else prints other numbers; it keeps no history.

## Tests

`apps/web/src/lib/bench/capabilities.test.ts` (each row against a browser handed in),
`measure.test.ts` (frames into a pace), `e2e/bench.spec.ts` (the page opens, asks, runs
every measurement and prints a number for each; on a phone's screen nothing scrolls
sideways and the button is 44 px high).
