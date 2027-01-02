# Browser tests

`CLAUDE.md` points here. Playwright, and the config exists to enforce one rule: **a browser
test is reproducible or it is worthless.** Every number below is in `playwright.config.ts`
unless it says otherwise.

The threeFamilies helper in e2e/videos.ts opens 21 frames in three interleaved presentations. e2e/videos.spec.ts exercises membership, undo and scoped playback. See [Several presentations on one board](videos.md).

## The config is the contract

**No retries, one worker, fixed 1280×800 viewport.** A flaky spec is a bug to fix, never to
retry. Kept out of `make quality` on purpose — the browser suite is not part of the gate.

**The first test of a run opens a Vite that has compiled nothing**: it answers its address at
once and compiles a module when a page first asks for it, some 450 of them before there is a
canvas. So `openBoard`, and `openApp` and `drawingReady` of the public run, wait for the
engine before they expect anything of the page: an `expect` ahead of that gave the compiling
five seconds, which is what it takes on GitHub's runner. A spec that opens the app by itself
does the same, and on a page with no engine waits for what it is about (`locator.waitFor()`).

## The rules a spec has to follow

- **No spec may need the API or Mongo.** Every spec stubs `/v1/**` and the websocket through
  `e2e/board.ts`.
- **Gestures start inside `OPEN_CANVAS`.** The chrome floats _over_ the canvas, so a gesture
  that starts under the toolbar, the inspector or the zoom bar is swallowed silently. Start
  inside it.
- **`focusBoard()` before pressing keys.** The key listener is on the editor, not the
  window. Then `clickElement()` to select — never remembered coordinates.
- **A transparent-background shape is hit on its outline only.**
- **A spec about where the camera lands** uses
  `page.emulateMedia({ reducedMotion: "reduce" })`, or `waitForCameraStable` /
  `waitForCameraLanded`. Without it the spec measures the animation, not the result.
- **Enter on a shape moves the camera**, and so does the Escape that ends its label (focus
  mode, 400 ms each way): wait for the camera before the next point on the board. Never
  judge it at rest by two reads from the test — inside one frame they always agree.
- **Compare places read in one go.** Two `boundingBox()` are two moments, and a panel may move
  between them: a tablet's popover is moved to its real height as its first frame is laid out,
  before it is painted. Read both in one `evaluate` (`boxesOf` in `e2e/newVideo.spec.ts`).
- **A take is shorter than its clock** — the sound comes in packets of 60 ms, and the last one or
  two are not in it. Compare its length with `leastTakeMs(seconds)` (`e2e/voice.ts`), never with
  the seconds the clock showed.
- **CI's fonts differ from the Docker image's** (`monospace` is wider on CI), so never assert
  on font-metric pixel values.

## The budgets

Six specs hold a cost, not a behaviour, and fail the build when it grows.
**`make test-budgets`** runs them alone in the pinned Playwright image; `pnpm test:e2e`
(CI) runs them with everything else.

| spec                    | what is held                                                                                                                                                                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cameraBudget.spec.ts`  | 2,000 and 5,000 elements, all on screen, panned and zoomed: the ordinary frame (our CPU, the medians) inside one 60 Hz frame, at most one wheel step in five repainted in full, and a ceiling on what a full repaint costs (more room on CI)                                          |
| `motionBudget.spec.ts`  | 2,000 elements held in a scene with one moving: one element painted a frame, inside one frame on every machine                                                                                                                                                                        |
| `filmBudget.spec.ts`    | a 50 MB board of 308 vector pictures: left alone, no gap over 100 ms between frames and a whole gallery picture; played, no faint box, every scene's first picture whole in its first frame, the film on its plan to 100 ms; presented by hand straight after it opened, no faint box |
| `flightBudget.spec.ts`  | ten seconds of the camera flying through twelve nested scenes in a show: no gap over 100 ms, our CPU a frame inside one frame (three on CI)                                                                                                                                           |
| `exportBudget.spec.ts`  | a 60 s film of 840 pictures downloaded at 1920 by 1080: a picture in at most three times what the browser's encoder takes for one by itself, sixty seconds to a picture, no faint box, the pictures in the pictures                                                                   |
| `thumbnailStep.spec.ts` | the gallery's picture made a step at a time is the one made in one call, to 8 levels of 255                                                                                                                                                                                           |

Four rules they follow:

- **A count has no headroom; a time has.** What the engine counts — elements painted, kept
  layers repainted, faint boxes painted in place of pictures (`picturePlaceholders`) — is
  the same on every machine and is held exactly. A time is this machine's: GitHub's
  runner is three to four times slower than a developer's and a headless browser paints
  in software, so a spec that holds a time says what `process.env.CI` multiplies it by,
  and why. The defects these were written against were twenty times the local budget.
- **Better, a time is held against the machine's own.** `exportBudget.spec.ts` first times
  the browser's encoder with nothing of the app round it, and holds the export to three times
  that a picture. Held to a number of seconds wide enough for GitHub's runner, a busy wait of
  20 ms a picture — five times slower — passed.
- **Gaps between frames are read on the page's own clock**, under the page's
  `requestAnimationFrame` (`e2e/filmProbe.ts` › `watchFrames`), from before it loads. A
  frame's first picture is read the moment the engine has painted it, not a frame later
  when a picture that was missing has arrived.
- **They say nothing about a phone or a tablet.** That is `/bench`
  (`docs/reference/bench.md`) and a person with the device
  (`docs/reference/device-checklist.md`).

**The board they open is generated** (`apps/web/src/lib/bench/pictureFilm.ts`, opened by
`e2e/pictureFilm.ts`): scenes of vector pictures at the weight of a board somebody made,
from a seed, with nothing of anybody's in it. It is served by a real HTTP server beside
the test — Playwright hands a stubbed body to the browser as one message, which the
browser refuses past 100 MB and is slow at long before.

**Run one alone before believing it.** On a machine that is doing something else a time
fails for that reason.

## WebKit

The config has one browser, Chromium, and CI installs only that. The pinned Playwright
image carries WebKit too, and `E2E_BROWSER=webkit` runs a spec in it with the phone or the
tablet it names:

```sh
docker run --rm --ipc=host -e CI= -e HOME=/tmp -e E2E_BROWSER=webkit -v "$PWD:/app" -w /app \
  mcr.microsoft.com/playwright:v1.63.0-noble node node_modules/@playwright/test/cli.js test \
  e2e/mobile.spec.ts e2e/tablet.spec.ts e2e/bench.spec.ts --trace=off
```

`E2E_BROWSER=firefox` does the same in the image's Firefox. It has no phone emulation
(`isMobile`), so a spec that asks for a phone fails there by the rig.

It is not a gate: six of the phone tests send touches through Chromium's devtools session
and cannot run there (37 passed and those 6 failed, 2026-12-29). What that run found, and
what it cannot tell — it is not Safari on an iPad — is in
`docs/reference/device-checklist.md`.

**On a Mac, Playwright's WebKit encodes with Apple's own encoders**, which the image's does
not, and that is where a Mac Safari's faults show: `e2e/filmFiles.spec.ts` was green in the
image while the same engine on a Mac made no MP4, and then a mute one (`export.md` › "What
each browser makes"). Run it there after any change to `apps/web/src/lib/export/`, against a
Vite on the Mac itself (`E2E_BASE_URL`). The tree's `node_modules` are the container's, so
rollup and esbuild need their `darwin-arm64` packages from somewhere outside it, on
`NODE_PATH`; and Playwright's browsers, `playwright install webkit firefox`. Some Chromium
specs fail on a Mac by the rig: they press Ctrl where a Mac's chord is ⌘, or hold a text to
Linux's faces.

**One run at a time on one tree.** Two Vites rewrite one `apps/web/.svelte-kit`, and a page
of either may reload in the middle of a test ("Execution context was destroyed").

## Two supporting pieces

`e2e/fixtures.ts` **fails any spec where the page threw.** That matters more than it looks: a
`todo!()` in the engine aborts the WASM module, and every later call fails with
`already mutably borrowed`, twenty lines from the actual cause. **That error message means
"an earlier call panicked the module", not "a borrow is wrong here".** One line is let go: what
WebKit writes of a request it drops because the page is being left
(`scripts/webkit-refusal.mjs`).

The specs read the engine through `window.__drawEngine`, set by `DrawSurface` only under
`import.meta.env.DEV`. It is a debugging affordance, not an API — and it is why the config
runs `vite dev` rather than a preview build.

## A microphone, and an ear

`e2e/voice.ts`. A spec that records a voice and asserts only that "a sound was stored"
passes on silence, so what is fed in is a **click track** — four short tones at uneven,
known times in a two-second loop — and what comes back is measured.

**How a browser test stands in for a microphone**, both ways:

- **Chromium takes a file as its microphone**: `--use-fake-device-for-media-stream` with
  `--use-file-for-fake-audio-capture=<wav>`, and `--use-fake-ui-for-media-stream` answers
  the permission prompt (`fakeMicrophoneArgs()`, through `test.use({ launchOptions })` at
  the top of the spec). This is the real capture path: `getUserMedia`, its constraints and
  the browser's own audio processing.
- **Any browser can be handed a stream made in the page** (`fakeMicrophone(page)`):
  `getUserMedia` is replaced before the page opens by one that plays the same track
  through a `MediaStreamAudioDestinationNode` — or by one that refuses, for the spec about
  a microphone she said no to. No permission, no device, no processing. This is what a
  WebKit run uses, and the one spec of the public build that must launch no differently
  from the rest (`nothingLeaves.spec.ts`).

**Listening is measurement.** A take is decoded in the page and its tones found
(`tonesOfSound`): their gaps must be the track's. What the page plays is read on the audio
thread — an `AudioWorklet` on the voices' output (`window.__voiceOut`, development builds)
stamps each block of 128 samples with the time it is for — against the scene's clock at
every frame the engine is shown, and the two clocks are tied by watching both
(`startListening`, `heardTones`). A `ScriptProcessorNode` was tried first and was 92 ms
out by its own buffering: do not measure with one.

**A video with a voice in it is checked in the WebKit run too**: `e2e/filmFiles.spec.ts` with
`E2E_BROWSER=webkit` is the only place an MP4 with sound is made in the image (Chromium on
Linux has no AAC encoder). Its two skipped tests are about Chromium's lack of one. In the
image's Firefox every test of it is skipped, by name.

What the other two engines of the image can and cannot say, run on 2026-12-29 over
`e2e/voice.spec.ts` (`E2E_BROWSER=webkit`, `E2E_BROWSER=firefox`):

- **WebKit: 4 passed, 5 skipped.** It has no `MediaRecorder`, so the five tests that
  record are skipped by name; a sound brought in, its rows, the tablet's popover and the
  "cannot record" sentence pass.
- **Firefox: 5 passed, 4 failed**, all four for one reason that is most likely the rig's:
  its `AudioContext` never starts there (`state` stays `suspended`, `currentTime` 0 —
  measured), so the microphone made in the page is silent and nothing played can be
  heard. A container has no sound device, and Chromium falls back to none where Firefox
  does not; that cause is inferred, not confirmed. A sound brought in is decoded and
  stored there all the same.

Neither says a voice is heard in Safari or Firefox on a real machine: that is on the list a
person runs (`docs/reference/device-checklist.md` › "A voice").

## Input is real, with one exception

Input goes through CDP everywhere except `dispatchWheelAt`, which synthesises a `WheelEvent`
because `deltaMode` is set by the platform before the page sees it, and Chromium only ever
reports pixels. **Reach for a dispatched event only when the browser genuinely cannot produce
the input, and say why in situ.**

## Running it

`make test-e2e` runs Playwright **on the host** and runs `playwright install chromium` first.
It picks its browser cache as `$(or $(PLAYWRIGHT_BROWSERS_PATH),$(HOME)/.cache/ms-playwright)`,
and only redirects to `/sgoinfre/students/$USER/.cache/ms-playwright` when that directory
exists — which on this computer it does not, so here the cache is `$HOME/.cache/ms-playwright`.

The pinned Playwright image carries its own browsers at `/ms-playwright`, and running the
suite there is what the gate does. **The ways the host can break the suite — trace `ENOENT`
on this network filesystem, the 4.7G `$HOME` quota on the lab machines, and
`chromium-headless-shell` not being `chromium` — are all in `docs/reference/e2e-host.md`.
Read it before you believe a host failure found anything.**

The suite's own Vite takes port **5473** (`E2E_PORT`, `playwright.config.ts`), deliberately
not 4373, so it and `make dev` can run at once.

## The public build's run

`e2e/public/` holds the specs of the public build — boards in the browser's IndexedDB, no
API, no relay. **`make test-e2e-public`** runs them, and only them, in the pinned Playwright
image: `E2E_MODE=public` (`playwright.config.ts`) starts a Vite of their own on **5474** with
`VITE_HYDRAWN_MODE=browser`. The default run leaves `e2e/public/` out. Pass a memory cap
through, as `make test-e2e-public E2E_DOCKER_FLAGS="--memory 3g --memory-swap 3g"`.

- **One run at a time.** Both runs write `apps/web/.svelte-kit`, so the two never go at once.
- **Nothing is stubbed there.** The rule above is that a spec needs no server; the public
  build has none to stub. `e2e/public/drawing.ts` opens the app as a person does, and
  `nothingLeaves.spec.ts` holds that an unshared drawing makes no request outside the app's
  own files and opens no websocket. Vite's hot-reload socket is the one it lets through: it
  is the dev server's, and the build that ships has none.
- **Each test starts empty.** A browser context of its own, so its IndexedDB and
  localStorage hold nothing from another test.

## The board library's run

`packages/board/e2e/` drives the built library (`dist/`), not the app: a fixture page mounts
it into a shadow root under a strict CSP (`packages/board/e2e/serve.mjs`), with an in-memory
store. **`pnpm --filter @hydrawn/board test:browser`** builds and runs it, on port **5476**,
with the same rules — no retries, one worker.

## In CI

`.github/workflows/ci.yml` runs all three, each test once, in two jobs side by side:

- **`e2e` is `pnpm test:e2e`, split over several machines** (`--shard`). Each has one worker,
  as here: a shard is another machine, not another browser on the same CPU. The matrix's
  `part` list is the only place their number is written. Playwright deals whole files, by
  the number of tests in them and not by their length, and a new file can move others to
  another shard: a test may count on no other file's.
- **`e2e-public` is the public build's suite, then the board library's**, on one machine. A
  red public suite does not stop the library's from running.
