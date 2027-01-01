# Smooth camera and focus mode

Two additions, both eased camera moves, both landing exactly where the instant version
would (see `apps/web/src/lib/draw-chrome/camera.test.ts` and
`engine/crates/draw-engine/tests/ci_style.rs`).

## Limits: ten decades each way

`MIN_ZOOM` is `1e-10` and `MAX_ZOOM` is `1e10` (`engine/crates/draw-engine/src/camera.rs`).
**Beyond the oracle, by the owner's decision**: Excalidraw stops at 10% and 3,000%
(`ORACLE_MIN_ZOOM`, `ORACLE_MAX_ZOOM`), a ratio of 300 between the widest view and the
closest. A board that is flown through — a scene inside a detail of a scene
(`docs/reference/presentation.md`) — needs more room. The limits were first widened to 1%
and 10,000%, then to where `f64` stops being exact; `docs/reference/depth.md` is the page
for all of it — the rule, what had to follow, and where it really ends.

- **The rounding.** `normalize_zoom` keeps six decimal places over the oracle's range, as
  the oracle does, eight from 1% to 10%, and one more for each decade under that. The
  rounding is an absolute correction, so at 1% six places bent a wheel notch from 1.1 to
  1.10002 and a notch back no longer undid a notch (`tests/ci_zoom_wheel.rs`).
- **Away from the origin the limit is nearer.** `zoom_to` stops where the point under the
  cursor can still be put back to a thousandth of a pixel (`precise_zoom`).
- **What had to follow.** Every rule written in drawing units:
  `docs/reference/dynamic-size.md` › "Depth", and `docs/reference/depth.md`.
- **Proof.** `tests/ci_depth.rs`, `tests/ci_deep_zoom.rs`; `e2e/zoom.spec.ts` › "the zoom
  stops at its limits", `e2e/deepZoom.spec.ts`, `e2e/depth.spec.ts`.

## Zoom and fit now animate

`Shift+1` (fit all), `Shift+2` (fit selection), zoom in/out/reset (`Ctrl/Cmd +`/`-`/`0`) and
the four zoom-bar buttons used to jump. They now ease over 250ms.

**Where it lives, and why:** the keys are dispatched by the engine submodule itself
(`engine/src/host/keys.ts`), which calls straight into WASM (`engine.zoomIn()`,
`engine.fit()`, …), and the zoom-bar buttons (`DrawZoomBar.svelte`) call the identical
methods. One change at the root — `DrawEngine::zoom_in`/`zoom_out`/`zoom_reset`/`fit`/
`zoom_to_selection` in `engine/crates/draw-engine/src/engine/style.rs` now call the
existing `animate_camera_to` (the eased-camera plumbing `DrawEngine::reveal` already used
for the flowchart's commit/navigate) instead of setting the camera directly — covers the
keyboard and the buttons alike, with no second copy of the easing and no change to
`apps/web`. The oracle's own zoom-to-fit actions do not animate at this pinned commit
(`actionCanvas.tsx@1118751f:378-407` computes `zoomToFitBounds` and applies it in the same
tick); only `revealIfHidden` does (`App.tsx@1118751f:5216-5221`, `duration: 300`,
already what `CAMERA_REVEAL_MS` cites). `CAMERA_ZOOM_MS` (250ms) is this project's own
number for the new cases, picked to read as brisk rather than sluggish.

A relative move (zoom in/out/reset) computed mid-flight from the _visual_ camera would
compound onto wherever the ease had only reached so far, dropping a step under a held key
or a fast double-click. `DrawEngine::camera_target` reads the in-flight animation's own end
instead, so repeated presses always land exactly where the same number of instant presses
would.

**`prefers-reduced-motion`:** WASM cannot read `matchMedia`, so `engine/src/host/
bindCanvas.ts` reads it (and its `change` event) and keeps `DrawEngine::set_reduced_motion`
current. Set, every eased camera move — this one and the flowchart's reveal — lands at
once. Wheel and pinch zoom are untouched: they are a finger or a wheel notch tracking in
real time, not a discrete jump, so they were never the thing this asks to be smoothed.

## The view is kept, in this browser

A drawing is found as it was left: where it was panned to and how close, after a reload, by the
list and back, and in a tab opened days later. Each drawing has its own.
`apps/web/src/lib/draw-chrome/keptView.ts` has all of it; `DrawSurface.svelte` says when the
camera moved and when it is hers.

**The oracle's.** `scrollX`, `scrollY` and `zoom` are kept in the browser, and are neither
exported nor sent (`appState.ts@1118751f:250-251` and `:274`, each `browser: true, export: false,
server: false`). Ported from it:

- **What**: the camera as the engine reports it, `{x, y, scale}`, and nothing else.
- **When it is written**: 300 ms after the last move (`SAVE_TO_LOCAL_STORAGE_TIMEOUT`,
  `excalidraw-app/app_constants.ts@1118751f:2`; the debounce, `data/LocalData.ts@1118751f:118-134`),
  and at once as the page is hidden or goes (`excalidraw-app/App.tsx@1118751f:656-663`). So a pan
  writes nothing while it moves and once when it stops, and a drawing that was only opened writes
  nothing. An eased move is kept as where it is going.
- **When it is given back**: as the engine comes up, before the first frame, through
  `setCameraExact`. What is read is put there as it is.
- **The window has another size**: nothing is done about it. The oracle restores the three numbers
  whatever the size is now: the top left corner is where it was.
- **Nothing is in sight any more**, because the drawing changed elsewhere: the view is given back
  all the same, and "Scroll back to content" is offered, as it is after a pan (the oracle's
  `scrolledOutside`, `components/LayerUI.tsx@1118751f:666-692`).
- **What cannot be read is as if there were none**: another shape, a number that is not finite, a
  zoom outside the engine's limits. The oracle bounds the zoom (`restore.ts@1118751f:1345-1352`)
  and logs what is no JSON; here nothing is said.

**Where**: `localStorage`, `drawnosaurus:view:<slug>`, beside the other keys and apart from the
drawing's record. It is not in the scene document, a file, a request or a frame of the live link:
who opens a link has her own first look. The oracle has one drawing and so one key. Deleting a
drawing in the gallery deletes its view (`Gallery.svelte`). A tab that still has it open writes one
again if she pans there: one line of storage, which nothing reads.

**Not hers, and not kept**: the camera of a presentation or a film while it plays, where following
somebody takes her, the zoom of focus mode, which is taken back when the label is left, and how
close a small card comes to be written on ([`flip.md`](flip.md) › "Coming close to write"), which
is taken back as she is done — what is kept during each is the view she had before. A view she
moved herself meanwhile is hers, and so is the close one once she goes on working there. The
library's small engine has no
`DrawSurface`, and no view. Nor is one kept for a board in somebody else's page (`mountBoard`):
the oracle's package keeps nothing either, its app does. `Board.svelte` › `keepsView` is the switch.

**A drawing never opened in this browser** has the first look it always had: the top left corner at
100%, and a template just opened as a new drawing is whole in sight (`templates/whole.ts`), which is
then what is kept. Here the oracle does otherwise: a link and a file are opened with their content
in the middle, at 100% (`scene.scrollToContent = true`, `excalidraw-app/App.tsx@1118751f:283`;
`data/blob.ts@1118751f:173-176`; `getScrollToContentState`, `viewport.ts@1118751f:426-460`: the
middle of everything, or of what is nearest when everything is larger than the window). **Not
ported**: the engine has fits, and no method that centres what there is without changing the zoom.

**Two tabs on one drawing** keep one view, of whichever moved last. The oracle's tabs also take each
other's when they come to the front (`excalidraw-app/App.tsx@1118751f:597-620`); here each stays where it is.

Proof: `keptView.test.ts`, `e2e/keptView.spec.ts`, `e2e/public/keptView.spec.ts`.

## Focus mode

Pressing **Enter** on a selected shape or text (`prompt/shortkey.md`'s "type in the node")
opens its label and eases the camera so the shape fills the viewport width with an 80%
margin, capped at 2×, and never _below_ the camera's current zoom — entering a shape while
already zoomed in past that must not pull back. Leaving the edit eases back to the camera
from before, and Enter pressed during that ease comes back to the same one:
`CameraAnimation.heading()` is where the page's own ease is going, which the engine's
`cameraTarget` cannot say. A **double-click** does not trigger it: the engine's `onRequestTextEdit`
carries no origin, so `DrawSurface.svelte`'s `onFocusModeKeydown` flags a plain Enter over
the board ahead of the engine's own listener (the same capture-phase technique
`onStyleShortcut` already uses), consumed by the next `onRequestTextEdit` and otherwise
cleared by a `setTimeout(0)` — not a microtask, which the DOM runs after _every_ listener in
one event's dispatch and would clear the flag before the engine's own listener, several
callbacks later in the same chain, ever saw it — so a later double-click is never mistaken
for a keyboard one.

A show begun as a label is written, or on the way back from it, ends the label, keeps what was
typed and gives back the camera from before it (`takeHerView`), as a film does.

The camera maths is pure — `focusCamera` in `camera.ts` — and reuses `animateCamera`/
`setCameraExact`, the same host-driven ease already used for presentation and the
flowchart's in-progress reveal; no engine change.

Switchable from the main menu ("Focus while typing") and the command palette, **on** by
default, persisted per viewer in `localStorage` (`drawnosaurus:focus-mode`) behind
try/catch — `readFocusModePreference`/`persistFocusModePreference` in `camera.ts`.

## `boundsOf` normalises a mirrored element

`boundsOf` (`camera.ts`) is the front's only source of a set of elements' union box, and it
read `x + width` as an element's right edge. A **mirrored** element — `width` or `height`
under zero, which the engine leaves behind the moment a resize drag crosses the anchor
(`selection/transform.rs:175-198`) — therefore came back as a box whose min is past its max,
which every consumer reads as empty or inverted.

It normalises each element through `elementBounds`
(`packages/contract/src/bounds.ts:35-44`) — the sanctioned mirror of the engine's
`normalize_rect` (`scene/geometry.rs:14-21`), which is what gives a rect dragged up and to
the left bounds at all. The front keeps no arithmetic **of its own for the normalisation**:
`presentation.ts` already reaches for the same function. It still accumulates the union with
four `Math.min`/`Math.max`, and it is still on §2's list — see below. On an element that is
**not** mirrored the call is the identity, so no well-behaved rect moves; `camera.test.ts`
pins that on its own, with a fractional width and height among the literals.

**Three call sites, and a fourth consumer one step down.** All three calls are in
`DrawSurface.svelte`, cited by function name rather than by line because a line number here
goes stale the moment a line above it moves — which is this project's most common defect.
`placeShapeSwitch` hands its box to `switchPanelAt`, so four things read it and three call
sites produce it.

| call site                      | what it reads                                                                  | a mirrored element moved it by                     |
| ------------------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------- |
| `updateFlowchartStripPosition` | the cluster's centre-x and its **top**                                         | the strip sat on the node instead of above it      |
| `placeShapeSwitch`             | `switchPanelAt` (`shapeSwitch.ts:48`) — the selection's **bottom-left** corner | the panel hung above the shape instead of under it |
| `enterFocusMode`               | `focusCamera` — the **width** and the centre                                   | the scale, on a selected text element — fixed here |

Each has its own case, and two of the three are pinned in a browser:

- **The strip.** A pending node copies the start node's extents verbatim
  (`flowchart.rs:356-357`), and `create_element` writes them with no normalisation of its own
  (`scene/element.rs:577`), so a start node whose own width and height are negative makes a
  pending node negative too, and `bounds.y` is that node's _bottom_. The strip — which is
  meant to sit above the node being created — sat on it, its foot 42px below the cluster's
  top edge. `flowchart.spec.ts` › "the shape strip sits above a mirrored pending node, not on
  it", and `mirrored-strip.png` in the evidence shows it.
- **The panel.** `switchPanelAt` reads `bounds.y + bounds.height`, the selection's bottom
  edge, which for a negative height is its _top_; the panel hung above the shape instead of
  under it. `shapeSwitch.spec.ts` › "a mirrored shape hangs the switch under its bottom-left
  corner", and `mirrored-panel.png` in the evidence shows it.

**Focus mode is the third.** A _shape_ on Enter is not a case at all: `edit_selected_text`
opens the shape's **label** and selects that (`text.rs:185-186`, `text.rs:338-341`), and a
label's geometry comes from the text layout, which is never negative. A **selected text
element** is, and the same line fixes it: `focusCamera` divides the viewport by
`Math.max(bounds.width, 1)`, so a negative width made the fit come from **1 world pixel** and
the camera always landed on the 2× cap. The text is framed now. The cap still applies to a
text narrower than `viewport.width × marginRatio ÷ maxScale` — 512 world px at the default
1280-wide viewport — because it caps any element that small, so the difference is visible on
a long line rather than a short one. `camera.test.ts` › "frames a selected text element that
has been mirrored, rather than capping the zoom".

**This is not the law-3 line closed.** The finish is an engine method that returns the union
bounds of a _caller-chosen id set_ — `zoom_to_fit_selection` fits the current selection, and
`pendingFlowchartElements` has no method at all — with the front calling it and this host
copy deleted. That is a separate item; until it lands `boundsOf` stays here, and fixing its
normalisation does not move the arithmetic anywhere.

## Where the host's camera formulas come from

Since `1334bcf` the front imports them rather than keeping its own: `worldToScreen`,
`screenToWorld` and `MIN_ZOOM`/`MAX_ZOOM` from `@osionos/draw-engine/cameraMath`, and the
grid default from `DEFAULT_GRID` in `/types`. The host's own
`apps/web/src/lib/draw-chrome/camera.ts` used to export a second `worldToScreen` and its
own zoom pair, and `DrawSurface.svelte` did `screen_to_world` by hand at two call sites.
That read against law 3's "the front must never re-implement an engine formula in
TypeScript", so it is worth being exact about what replaced it.

**The four values are WASM exports of `camera.rs`.** `world_to_screen`,
`screen_to_world` and the zoom limits (`MIN_ZOOM`, `MAX_ZOOM`) are bound in
`engine/crates/draw-engine/src/wasm/camera_api.rs` and reach the host through
`engine/src/cameraMath.ts`, which computes nothing: each function forwards to the glue and
returns what it says. `engine/src/camera.ts` — the hand-kept mirror that stood here until
this commit, and `MIN_ZOOM`/`MAX_ZOOM` as literals (`0.1` and `30`, the limits then) in
`engine/src/types.ts` — are gone, and `DrawEngine.screenToWorld`
(`engine/src/engine.ts:177`) no longer writes the expression out a third time either: it
forwards to the same WASM export now, through `cameraMath.ts`.

**They are free functions, not `DrawEngine` methods,** and that is forced by the callers
rather than chosen: a peer's cursor, the shape-switch panel and a presentation path badge
all hold a `Camera` and have no engine, and a method would mean a `cameraJson` call and a
`JSON.parse` per point on a path that runs per frame. They take the camera as three
numbers and answer with a `Float64Array` of two, so nothing is copied to JS except the
answer.

**`cameraMath.ts` is the wrapper, and the arithmetic must not go back into it.**
`apps/web/src/lib/draw-chrome/cameraParity.test.ts` is what holds that: it reads
`camera.rs` and then goes looking for the expressions in the host's own source — `.ts`
**and `.svelte`**, because every consumer of these four is a Svelte component and p2.2a
took a hand-written `screen_to_world` out of `DrawSurface.svelte` itself. A copy reappearing
under any local names (which is how the old mirror hid itself, returning `{sx, sy}`) fails
with the file and the line, and both commutations of each sum are matched, as is a division
hoisted into a local, so reordering the arithmetic does not get past it either. The two zoom
limits are matched **by name**, with any number after it: that one cannot be done by shape
without flagging every `0.1` and every `100` in the tree, so renaming them escapes it — and
the test says so rather than implying otherwise. (The limits have moved twice: the oracle's
`0.1` and `30`, then `0.01` and `100`, now `1e-10` and `1e10` — `docs/reference/depth.md`.)
The test also pins the four Rust values to the lines cited above, so moving one is a
deliberate edit rather than a silent drift (the lines are in the test, not here: a line
number in prose is a claim about a past state), and it excludes `*.test.ts`
for a measured reason: `apps/web/src/lib/draw-chrome/camera.test.ts:423` asserts the very
shape it hunts. The arithmetic as _behaviour_ is pinned in Rust, in
`engine/crates/draw-engine/tests/ci_camera.rs`.

**Unit tests reach the WASM.** The web's vitest suite runs in node, where the app's
`loadDrawEngine()` cannot work — it is a `fetch` of a sibling `.wasm` — so
`apps/web/test/vitest.setup.ts` instantiates the module from its bytes with `initSync` before
each file. That is why `make test` now depends on `engine/pkg` (as `typecheck` already
did) and why CI's `test` job takes the `engine-pkg` artifact. Without it a test of the
front's camera maths could not call the engine at all.

Where the front must keep the arithmetic out of the loop entirely — a per-frame path that
already holds the camera — prefer the free function over `DrawEngine.screenToWorld`. The
method now forwards to the same WASM export, but it reads the camera through the `camera`
getter (`engine/src/engine.ts:70`), which crosses into Rust for `cameraJson` and parses the
result back in JS; on the peer-cursor path that is a WASM hop and a `JSON.parse` per
frame, which is what the note above that path is about.

## Right-button drag to pan

A right-button press is a pan **only once the pointer travels 5px from the press**; released
before that it is a right-click. One threshold, and a right-drag to pan costs nothing on the
right-click.

- **The threshold, the distance, the latch and the release's verdict are in the engine**,
  in `engine/crates/draw-engine/src/pan.rs`, with the gesture they hang off in
  `engine/crates/draw-engine/src/engine/pan_session.rs`. The host
  (`engine/src/host/pointerInput.ts`) only passes pointer coordinates, the count of pointers
  down, and `contextmenu`/`pointerup` events, and acts on what comes back. The
  `preventDefault` decision is the engine's answer too (`SecondaryPanStart`): whether a press
  may prevent its own default depends on a text being open, and a host that worked that out
  for itself would answer it its own way.
- **The line a port loses:** the move that crosses the threshold starts the pan **at that
  move** and moves nothing (`App.pan.ts@1118751f:146-148`, "the threshold distance is not
  caught up"). Without it the board jumps by up to 5px on the first move after, and a test
  that only checks "the camera moved" cannot see it — `ci_secondary_pan.rs` and
  `e2e/rightDragPan.spec.ts` both assert the exact number.
- **`contextmenu` timing is the platform difference, and it is invisible on the wrong
  machine.** macOS and Linux fire it with the mousedown, before anything can know whether
  the gesture is a click or a drag; Windows fires it after the mouseup. The session
  swallows the event that belongs to it and opens the menu on the release itself
  (`App.pan.ts@1118751f:74-84`, `App.tsx:13225-13246`). Without the swallow, the menu opens
  under the pointer on the press on macOS and Linux and every right-drag is impossible —
  and on Windows nothing is wrong, so a suite that only ever ran there would pass.
  `e2e/rightDragPan.spec.ts` therefore **injects both orderings** with synthetic events, and
  `src/host/pointerInput.test.ts` pins the same two at the unit level.
- **A right press is not a host gesture.** The oracle returns from the pointer down before
  the press becomes one (`App.tsx@1118751f:8698`), so `session.down` stays false and
  `onPointerMove` does not fire for a right-drag — a host cannot read "a drag is happening"
  from a right press, and the eraser trail must not collect points from one. What the moves
  need is the engine's `wantsPointerMoves()`, because `session.down` is the host's own
  notion of a button and a session has none.

## Known limits

- The oracle's `#1383` paste suppression (`App.pan.ts@1118751f:157-197`) is ported for the
  **middle** button only (`pointerInput.ts`), as it was before this work. The oracle's own
  condition is in the shared move handler with no button test, so it covers space+drag and
  the hand tool as well, and — since the secondary session runs the same handler after it
  engages — a right-drag on Linux too. Deliberately not extended here: it would change
  behaviour that already shipped.
- Focus mode frames the shape that was selected when Enter was pressed, not the caret —
  a very tall or wide label can still overflow the margin vertically once typed.
- The 250ms zoom ease and the 80%/2× focus numbers are this project's own picks, not
  ported from the oracle (see the citations above); tune in `style.rs`/`camera.ts` if they
  read wrong in practice.
