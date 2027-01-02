# Presentation mode

Not a transcription of anything in the oracle — Excalidraw+'s presentation mode is a paid
feature with no source to read, so this is a fresh design against `prompt/shortkey.md`'s
"Presentations" checklist and the laser-pointer lines it references. The pure logic lives
in `apps/web/src/lib/draw-chrome/presentation.ts` (slide selection, key handling, the
counter text) and the camera math it shares with the rest of the chrome, in
`apps/web/src/lib/draw-chrome/camera.ts` (`fitCamera`, `easeInOutCubic`, `animateCamera`).
Both are plain, tested functions with no engine or DOM in them; `DrawSurface.svelte`
wires them to the board.

The current presentation supplies the stops and the counter. Follow looks up a frame by id across the entire board. See [Several presentations on one board](videos.md).

## Slides: the path

The current presentation’s frames, in path order (`slidesOfFilm`):

- Frames the path editor placed come first, by the step it gave each. The step is the
  frame's own `pathStep` field (engine `scene/element.rs`, contract `element.ts`).
- A scene somebody sends says its own place: a frame added with a `pathStep` through "Draw with
  your AI" or a connected AI's `add_scenes` has that step (`engine.insertScenes`). A step that
  is taken is the newcomer's, and the scene that had it moves on by one with those right behind
  it, as when a stop is dropped on another's place. So a scene deleted and added again at its
  step plays where it did, and the others are where they were (`ai-connect.md` › "Where a scene
  plays"). A **paste** is not that: a copied frame starts off the path, and plays last, for a
  copy at its original's step would be two scenes in one place.
- Frames it never placed follow in the order they were made. Z-order is array position
  (see the root `CLAUDE.md` › "Server"), which is also creation order, and the sort is
  stable. So a board nobody ordered presents exactly as it did before the path existed.
- A board with no frames presents as **one slide**, fit to everything on it
  (`sceneBounds`/`elementBounds` from `packages/contract`).
- Frame titles are not drawn while presenting (`theme.ts` › `paintedTheme`), nor renamed by a
  double click where one was. Someone following sees them, as on any board, and a frame's
  border stays unless its scene is played (`playback.md`).

The step lives on each frame, not in a list on the board. Moving one stop writes only the
frames whose step changed, and two people reordering at once merge element by element,
like any other edit.

## The path editor

Prezi's path sidebar, as the **Scenes** section of the panel's board tab
(`PanelScenes.svelte` inside `DrawInspector.svelte`) rather than a sidebar of its own. There
is one settings panel on the board, with two tabs (`panelTabs.ts`): the selection's, which
is the style panel, and the board's. The board tab opens from the top bar's Board panel button,
the main menu, the canvas menu and the palette — all under the one label, `SCENES_LABEL`
in `menu.ts` — and from the tab itself whenever the panel is up.

- It lists every frame of the current presentation as a numbered scene, and each frame on the board wears its number
  on its corner (`pathBadges`).
- A click on a stop flies the camera there, as Present will.
- A drag, Alt+↑/↓, or the ↑/↓ buttons move a stop. The focus stays on the stop that moved.
- The timeline moves scenes too, by dragging a block (`docs/reference/band.md`), through
  the same call.
- Each move is one call to `engine.setPresentationPath(ids)`. That numbers the frames
  0, 1, 2… as one step, so one undo takes a reorder back.
- **Present** at the bottom starts the show from the first stop.
- Escape closes the board tab. It is a non-modal dialog inside the panel, so its keys are
  its own: a letter typed on a scene swaps no tool.
- **Taking a tool that draws, writes or fills shows its look ahead of the board tab**, and
  so does what the tool leaves selected when it ends by itself, until that thing is let go;
  then the board tab is back, rolled where it was, and the board keeps the keys
  (`panelTabs.ts` › `Look`). The eraser, the hand, the lasso and the laser change nothing.
- The tab is sticky: a selection made while it is open does not flip the panel back to
  the style rows. On a tablet and a phone, which style through their own chrome, the
  panel is the board tab alone, on the right.

## Entering and moving around

**Present**, from the main menu, the command palette, or `Ctrl/Cmd + Alt + P`. Track B's
command palette (`docs/reference/palette.md`) took the oracle's own toggle chord,
Ctrl/Cmd+Shift+P (`CommandPalette.tsx@1118751f:145-146`), so Present moved to Ctrl/Cmd+Alt+P —
unused in the oracle's own keymap, not Ctrl+Shift+P (Firefox's private-window chord) or an
Alt+Shift combo (an OS layout switcher on Windows/Linux), and matched on `code` rather than
`key` since Option+P types "π" on a Mac — the same reasoning already applied to the copy/paste
style shortcuts (Ctrl/Cmd+Alt+C/V). Entering:

- flies the camera to the first slide (below; `prefers-reduced-motion` jumps straight to
  it);
- hides the header, toolbar, inspector, zoom bar and every menu;
- dims everything on the board outside the current frame, with four plain CSS bands
  computed from the frame's on-screen rect (`dimBands` in `DrawSurface.svelte`) rather
  than an SVG mask — simpler, and there is only ever one rectangular hole;
- asks the browser for fullscreen, without failing if it is refused (headless browsers,
  and some embedded contexts, never grant it);
- forces the tool to the laser (see below).

| Key                                 | Does               |
| ----------------------------------- | ------------------ |
| `→` `↓` `Space` `Page Down` `Enter` | Next slide         |
| `←` `↑` `Page Up` `Backspace`       | Previous slide     |
| `Home` / `End`                      | First / last slide |
| a number, then `Enter`              | That slide         |
| `B` or `.`                          | Blank black        |
| `W` or `,`                          | Blank white        |
| `Esc`                               | Exit               |

**While the scenes are played as a film, Space is what it is on every player**: it pauses,
and goes on. The other keys go to a scene and the film goes on from there (`filmStep`), or
waits there drawn if it was paused; after the last there is no next. The list of shortcuts
has the two under two names: "Pause the video, and go on" with the video's keys, "Next slide,
when no video is playing" with these. Presented by hand there is nothing to pause, and Space is
Next as before. After the end, Space plays the film again. The bar's button does the same.

A digit is read by what it types or by its place (`digitByPlace`), so a number is typed on a
French keyboard with or without Shift.

These are PowerPoint's keys, which are also what a presentation clicker sends: Page
Up/Down, and `B` or `.` for its blank button. A blanked screen covers everything. The
next key, or a click, brings the slide back as it was, without stepping.

### The flight between stops

On a board of pictures the first steps cut instead, until every picture on it is decoded:
no slide is shown with a picture missing (`rendering.md` › "Presenting by hand").

The camera travels van Wijk & Nuij's path, "Smooth and efficient zooming and panning"
(InfoVis 2003), which is Prezi's transition (`camera.ts` › `flight`).

- Between stops far apart, it zooms out on the way, so the next stop comes into view
  while the camera travels, then zooms back in to land.
- Into a frame nested in the one on screen, it is a zoom about their shared centre. How
  deep that can go is the zoom's range, ten decades each way of 100%
  (`docs/reference/depth.md`): a scene can sit in a detail of a scene, several levels down, and be drawn
  there with the same pen (`docs/reference/dynamic-size.md` › "Depth").
- A flight takes 700ms per unit of its length (ρ = √2, zoom counted in e-folds), held
  between 400 and 1800ms — and, for one that changes zoom by more than the oracle's whole
  range (two and a half decades), half a second more for each further decade, up to six
  seconds in all (`flightMs`, `docs/reference/depth.md`).
- It is eased at both ends, and lands with `setCameraExact`. Follow flies the same way.
- `e2e/presentationPath.spec.ts` walks a 10-frame nested path and checks:
  - each stop lands within 1px of its fit;
  - every frame drawn on the way fits a 60Hz budget (`p95CpuMs`);
  - the flight between two sibling scenes pulls back past both.

A resize refits the current slide instantly (no easing — a resize is not a gesture with a
"before"). Not in the show a video is made in, which nobody watches: the camera there is the
film's (`export.md` › "Download"). Every key but `Tab` is caught before it reaches the engine's own listener, so a
stray letter cannot swap tools or start editing mid-show; `Tab` is left alone so the
presenter bar's own controls stay reachable from the keyboard. (Reached, and only the phone
button is pressed there: Enter and Space on any other button of the bar step the slide.)

### The bar

Prev / "3 / 7" / Next / Play / Record / the phone / Exit (`DrawPresentBar.svelte`).

**While a film plays it leaves the picture** two seconds after the pointer last moved, however
the play was started, and stays away from scene to scene. Until 2027-01-01 it never did: it
faded only when it did not have the focus, and it takes the focus as it opens and at each
press of a button of its own, because the keys are heard there. It is back

- when the pointer moves, and at a touch: the tap that brings it back presses nothing on it,
  the next one does;
- at any key the show answers, which does what it does as well (Space pauses, an arrow steps),
  and at `Tab`, so the control that gets the focus is seen;
- when the film is paused or over, and then it stays up for as long as it has the focus.

Away, it is away for everyone: no press lands on it, a screen reader does not meet it
(`visibility: hidden`), and the focus it had is the board's, whose keys the show hears the
same, until it is back and takes it again. With less motion asked for it goes at once.

**Stepping by hand it stays**, as it did: it has the focus from the start, and fades only when
something else has taken it (a click on the board). It is then over the bottom of the scene.
Once it has faded, the keys that step do not bring it back, as they never did: the pointer
does. That is so again when a film is over and its scenes are stepped through by hand.

A recording never shows it, seen or not: what is filmed is the canvas, and the bar is a part
of the page over it (`recording.md` › "The canvas is the picture").

`e2e/presentBar.spec.ts`.

### How a scene fills the window

A scene meets the window on its tight side with **nothing added round it** (`slideMargin`): one
of 16:9 fills a 16:9 screen, as the video of it does. Where the two shapes differ, what is left
over is the dimmed board, in the one grey it always was (the `dimBands` above). Ours, with no
oracle: Excalidraw's own presentation has no source to read.

There was a margin of 24 pixels on every side until 2027-01-01. All it held in the show was the
frame's own border, half of whose line is outside the frame: stepped through by hand, a border
on the window's edge now shows its inner half. Played, a scene has no border to lose. The margin
is kept where something is over the board or ends at its edge:

- a scene gone to from the Scenes list, and one followed on somebody else's screen, have the
  board's chrome round them (`PRESENT_MARGIN`);
- a drawing with no scenes is one slide that ends where its shapes do, whose lines are half
  outside that box.

Nothing keeps clear of a phone's notch, and nothing did: 24 pixels is less than one.

### Leaving

Exiting — `Esc`, the bar's Exit button, the menu again, or **End** on a phone that is the
remote — restores the camera and the
tool exactly as they were before Present, leaves fullscreen if it was granted, and tells
any peer whose Follow was tracking this show that it ended (`present-end`).
In fullscreen the browser keeps `Esc` for itself and the page never sees it, so leaving
fullscreen — by `Esc` or any other way — ends the show too (`onFullscreenChange`).

Neither way into or out of fullscreen is instant — most of a second each on a Mac — and the
browser answers only when it is done. `showFullscreen.ts` keeps the two apart: a show begun
while the last one's fullscreen is still leaving waits for it to go before asking for its
own (asked at once, the browser says yes to the one that is about to go, and the show used
to end with it), and a fullscreen that comes for a show already over is given back. The
wait can cost that show its fullscreen where the browser wants a fresher press; it then
goes on in the window.

## From a phone

A phone can be the show's remote: Next, Previous, the slide's number, its notes and the time
(`remote.md`). What it asks for is run by the same function as a key
(`presentRun.ts` › `presentRun`), so the two cannot differ. The screen is kept awake while a
show is on, phone or no phone.

## Nothing is editable

The engine has no `view_mode`, so presenting blocks edits by forcing the tool to
`"laser"` — already a pure client-side gesture the engine never turns into an element,
history entry or autosave patch (`engine/crates/draw-engine/src/engine/pointer.rs`, `pointer_end.rs`).
A drag while presenting is the laser pointer: a trail on screen, visible to peers the same
way it already was outside Present (`peerLaser.ts`), and nothing added to the scene. No
engine change was needed for this or for the camera moves above — `panBy` followed by
`zoomAt` anchored at the camera's own post-pan point lands on an arbitrary `{x, y, scale}`
exactly, which is what `setCameraExact` in `camera.ts` composes them into.

## Follow

While someone presents, everyone else on the board sees "_name_ is presenting" with a
**Follow** button (`DrawFollowNotice.svelte`) — once their own show is over, or the video
they are making is. Following tracks their slide with the same
easing, and a fit with 24 pixels to spare, until `Esc` or a pan of the follower's own — either lets go without
fighting the gesture that caused it (`following` is cleared in `onCameraChange` unless the
camera move was the follow's own, tracked by a `followDriving` flag around it).

The wire gained one additive pair, `present` / `present-end`
(`apps/web/src/lib/realtime/realtimeClient.ts`), modelled on the existing `preview` /
`preview-end`: sent on entering Present and again on every slide change, carrying the
frame's id or `null` for a frame-less board's one slide. An old client that has never
heard of the type simply falls through `handleMessage`'s chain and ignores it — the same
way every other addition to this wire has been backward-compatible. A follower resolves
the id against **their own** local scene (`slidesFromScene`, the same pure function
Present itself uses) — the wire never carries bounds, only which frame.
A show already on when its drawing is shared — which the remote's card can do — says its slide
as the link opens.
The slide is also repeated with every `presence` — on each join and heartbeat — so someone
who opens the board mid-show sees the notice at once rather than at the next slide.

## Known limits

- Every frame is a stop, and each is visited once. The path cannot skip a frame or come
  back to one: Prezi can do both.
- A frame drawn or pasted after the path was set goes to the end of it.
- Moved by hand, a scene is numbered with all the others; added with a step, only what is in
  its way is. Two people who each add a scene at one step at the same moment leave two with the
  same step, and the one lower on the board plays first, until the next move numbers them all.
- Following tracks the presenter's _slide_, not a live view of their camera between
  slides — if they pan within one, a follower's camera does not move until the next
  `present`.
- The phone remote moves the slides and no more: no play, no blanking, no pointer.
- In WebKit the laser is not seen past some 390 per cent of zoom, on a board as in a show, so
  not on a scene small enough to be shown that large. Seen 2027-01-01 in Playwright's WebKit;
  the engine's painting, and not mended yet.
- No pointer/telestration beyond the laser: this is the existing laser pointer, not a
  drawing tool for annotating over a presentation.
