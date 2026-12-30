# Images

Confidence markers: **OBSERVED** (seen in the running app), **VERIFIED** (read in the
pinned source _and_ observed), **INFERRED**, **IMPLEMENTATION DETAIL**, **UNKNOWN**.

Oracle pinned at `scripts/oracle-sha.txt`; line numbers are
`packages/excalidraw/components/App.tsx` unless stated. Measurements taken 2026-09-23
through `editor-inspector` and `e2e/image.spec.ts`.

## What was wrong

Reported as "the image cannot be dragged, moved or dropped". Four independent causes; each
is now pinned by a test that was run red against the old code before it went green.

| cause                                                                                                                                                                                                                                                   | pinned by                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| The picture was painted at **twice** the element's offset: `with_element_transform` translates to the element, and `paint_image` then drew at `element.x, element.y` again. An element at 540 painted at 1080, so grabbing the picture grabbed nothing. | `image.spec.ts` › painted inside its own element; › picked up by its picture |
| After a drop or paste the tool could stay on Image, under which the engine ignores presses (`engine/pointer.rs:50`).                                                                                                                                    | › dismissing the picker gives the board back                                 |
| Drops were handled on the canvas only. The toolbar, inspector and zoom bar float over it, and a file drop nobody cancels is opened by the browser **in place of the board**.                                                                            | › a drop on a floating panel; › a dropped file that is not an image          |
| A pasted image fell through to the engine's paste handler, which reads text only and then pastes its internal clipboard.                                                                                                                                | › pasting an image places it                                                 |

And one that made every image fail silently later: `packages/contract` did not list
`dataUrl`, zod strips unknown keys, so **every image saved as an empty frame** and came
back after a reload as the grey placeholder (`apps/api/tests/integration/images.test.ts`).

## Insertion

**VERIFIED** — Excalidraw's order is type → shrink → size (`12649-12668`): the file is
brought down to `maxWidthOrHeight` first and only then held to `maxFileSizeBytes`. Checking
size first refuses most phone photos outright. We match: `IMAGE_MAX_SIDE = 1440`, the type
is kept, SVG is exempt (it has no pixels to shrink), and a file that cannot be shrunk goes
through unchanged (`imageFile.ts` › `downscaleImageFile`).

**VERIFIED** — every insertion ends in `actionFinalize` (`13002-13005`): what was placed is
selected and the tool returns to the selection tool. A dismissed picker takes the same
path through its `AbortError` branch (`12773-12789`). We return to Select unless the tool
is locked.

**VERIFIED** — images are inserted with `roundness: null` (`10084`). Ours inherited the
default style's Round, and the panel described a corner the bitmap does not have.

**VERIFIED** — the drop handler is on the editor **container**, not the canvas (`2451`),
and `dragover`/`drop` are cancelled on it unconditionally (`4224-4235`). Ours now lives on
`.draw-chrome`, and cancels any file drop, image or not.

**Divergence, deliberate** — Excalidraw ignores a paste unless the element under the
pointer is the canvas (`4771-4782`). Ours takes a paste anywhere in the editor except a
field or a dialog; refusing a paste because the pointer happened to rest on the toolbar
reads as broken.

## Storage

**IMPLEMENTATION DETAIL** — the picture rides on the element as a `data:` URL. Excalidraw
keeps a `fileId` on the element and the bytes in a separate `BinaryFiles` store; that is the
better end state. Ours makes save, load, undo, copy/paste, export and realtime work with
no new plumbing, at the cost of scene size.

On the wire, that is. **Stored, each picture is its own document** (`apps/api/src/boards/
pictures.ts`): a board is one MongoDB document with a 16MB ceiling, which inline pictures
reached at two or three photos. The element keeps only a key — the board's id and the
SHA-256 of the `data:` URL — and the picture is put back on the way out, so neither the
client nor the wire changed (`images.test.ts` › keeps every one of them). One element may
carry at most `MAX_IMAGE_DATA_URL_LENGTH` (6MB, a little over the 4MB file limit once base64
is paid).

**A picture is sent once per image.** It never changes once an image has one, so the
autosave and the live link leave off a picture the other side is known to have
(`PictureLedger`, `autosave/pictures.ts`), and every side keeps the picture it has for an
edit that arrives without one — the server (`keepPictures`), the engine
(`inherit_picture`, `ci_live_sync.rs`) and the page (`fillPictures`). Moving a photo used
to send the photo, to the server and to everyone in the room, who each saved it again. A
peer's drag is streamed without it too; the painter draws the picture it already decoded
for that element.

What else keeps that workable, each found by review and each pinned by a test:

- **Deleted pictures give their room back.** A tombstone used to keep its `dataUrl`, so a
  board that had once held three photos refused the next one while showing none. The
  engine's tombstone, the host's synthesised one and the server's stored copy all drop it
  now (`ci_version_stamps.rs`, `sceneDiff.test.ts`, `images.test.ts` › gives its room back).
  Undo does not need it: each history step keeps its own copy of the element.
- **A picture travels alone.** The autosave splits a patch so every element carrying a
  picture is its own request, after everything else (`split.ts`). One the server refuses
  refuses only itself; the edits beside it have already been merged. Two new photos no
  longer exceed the 8MB body limit together.
- **A refusal is an answer, not a retry.** A 413 — the board's shapes and text over 16MB,
  measured as BSON before the write — used to be retried every thirty seconds forever. It now stops, and the
  header reads "Not saved — board over 16 MB" until the next change (`autosaver.test.ts`).
- **The local draft cannot stop the autosave.** `localStorage` holds about five million
  characters; a board with a few photos is past that, and the draft's `setItem` threw
  before the autosave was told about the change — silently, with the header reading
  "Saved". The draft now lives in IndexedDB, written a change at a time off the frame
  that made it, and a failed write is dropped rather than thrown (`draftStore.test.ts`).

- **A picture too big for a frame of the live link goes by the stored copy.** The relay
  drops a publish over 65,536 bytes without a word, and a picture of 58,582 characters is a
  frame of 78,738: it never arrived, and the next move of the image reached everyone as an
  image with no picture. A picture over 30,000 characters is now held back from the room,
  saved, and the room told to read it (`docs/reference/architecture.md` › "Big bytes";
  `e2e/liveSync.spec.ts` › a photo too big for a frame).

A scene's voice is carried the same way, from the same list (`BLOB_FIELDS`,
`packages/contract/src/blobs.ts`): `docs/reference/recording.md` › "A voice on each scene".

The wire still carries the picture on the element rather than a file id, and nothing
removes a picture no element names any more. Recorded as a gap in the conformance registry
("Image IDs", "Image file store").

## The way a picture is drawn in

**DESIGN, ours** — a picture a scene draws in carries the plan it is drawn along:
`drawPlan`, an opaque text (`p1:` and base64, at most `MAX_DRAW_PLAN_LENGTH` = 48,000
characters; `packages/contract/src/element.ts`). It is read off the picture's pixels once,
by whichever machine first needs it (`drawPlans.ts` › `PlanMaker`), and kept on the
element so that every machine draws the picture in the same order: a board saved, opened
elsewhere or sent to a peer plays the same.

- **It is the picture's, not an edit.** `DrawEngine.setDrawPlan` takes no step of undo,
  and undo of an older step does not take it away: it is inherited wherever the picture's
  bytes are — a remote patch, a replayed step (`stamp.rs` › `replay_step`), a paste
  (`clipboard.rs` › `inherit_picture`). It is stamped, because the stamp is what gets it
  saved and sent.
- **Only pictures that need one have one**: those in a scene whose timeline draws them in
  (`picturesWantingPlan`). A board of photographs costs nothing.
- **A text that is not a plan reads as none** (`scene/draw_plan.rs` › `stored`): an older
  build, a hand-written file or a newer format never refuses the picture, which is then
  scribbled in.
- **Never written by an AI or by hand**: it is derived, and the engine derives it again.
- **An SVG's is made from its own shapes**, not from its pixels (`setDrawPlanOfShapes`;
  "An SVG's own shapes", below) — the same plan, kept and drawn along the same way. The
  engine refuses it (`"not-drawn-by-its-shapes"`) when they are no way to draw it, and the
  maker then has it traced like any other.

What it holds and how it is read: [`vectorize.md` › The line plan](vectorize.md#the-line-plan).
How it is played: [`playback.md` › A picture is drawn in](playback.md#a-picture-is-drawn-in).

## An SVG's own shapes

**A fresh design, 2026-12-29; no oracle** — Excalidraw brings an SVG in as a picture and
nothing more. A picture made of pixels has to be read for its lines; an SVG has them. So
two things that trace any other picture take an SVG's paths as they are: **Draw** on it
([`playback.md` › A picture is drawn in](playback.md#a-picture-is-drawn-in)) and Vectorize ›
**Use its own shapes** ([`vectorize.md` › Its own shapes](vectorize.md#its-own-shapes)).

| part                                                                      | where                                                                               |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| what the document says: each shape's path, matrix, colours, width, dashes | `apps/web/src/lib/draw-chrome/svgShapes.ts` › `readSvgShapes`, asked of the browser |
| path data as lines and curves, and those as points                        | `engine/…/scene/svg_path.rs`                                                        |
| what lies over what, the pen's way through it, what it is on the board    | `engine/…/scene/svg_shapes.rs` › `SvgShapes::{lines, pieces}`                       |

- **No dependency.** The browser already parses an SVG, applies its styles and works out
  its transforms; it is asked for each shape's own numbers, `getScreenCTM`, and the
  computed `fill`, `stroke`, `stroke-width`, `stroke-dasharray`, opacities and rules, its
  `pathLength`, and the engine is handed them untouched (`SvgShapes`). The crate that would do it,
  `usvg`, is 600 KB of WASM (`ROADMAP` W3-12).
- **The document is somebody else's, so it is opened where it can do nothing**: in a
  sandboxed frame that runs no script (`sandbox="allow-same-origin"`), under a policy that
  loads nothing (`default-src 'none'`), off the page, and gone once it is read. An `<img>`
  makes an SVG the same two promises. The frame is of this origin, or nothing in it could
  be read, so it must never be let run a script: `host/sinks.test.ts` holds the exact
  words of its sandbox, and `e2e/svgPicture.spec.ts` › "reading an SVG runs nothing in it
  and loads nothing for it" leaves the frame standing and tries: a script, three event
  handlers, an `@import`, a remote picture and a frame.
- **What is read**: `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`;
  groups, nested `<svg>`s, `<use>` and `<symbol>` (put in their place first, eight deep at
  most); a style from an attribute, a `style` or the file's own `<style>`; percentages and
  units, as the browser resolves them; `display`, `visibility` and every opacity. A share in
  a `stroke-width`, a dash or a dash's offset is one a browser's computed style leaves as it
  was written, so it is asked for as the radius of a circle (`svgShapes.ts` › `long`).
- **What is not**, and what becomes of it. Each kind is counted (`Unread`) and the dialog
  says how many:

  | not understood                                 | what becomes of it                                                                                                                     |
  | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
  | a gradient                                     | one flat colour, the mean of its stops, each counting for its strength                                                                 |
  | a pattern                                      | no colour                                                                                                                              |
  | a clip or a mask                               | the thing is taken whole. A clip that is one rectangle round the whole picture cuts nothing, and is not counted                        |
  | what a nested `<svg>` or a `<symbol>` cuts off | taken whole, and counted with the clips: only when something in it does stick out, and it is not told to show it (`overflow: visible`) |
  | a filter — a blur, a shadow                    | left out                                                                                                                               |
  | writing                                        | left out of the shapes; its box is laid in at its turn when the picture is drawn                                                       |
  | a picture inside it, a foreign object          | the same                                                                                                                               |
  | a marker on a line's end                       | left out                                                                                                                               |

  Also not read, and not counted: `mix-blend-mode`, `paint-order`,
  `vector-effect`, a path written in CSS (`d: path(…)`), and the picture's own animations,
  which are read where they begin.

- **A colour in another colour space** — `oklch()`, `color()` — is painted on one pixel by
  the page and read back as `rgb()`. The engine reads hexadecimal and `rgb()` only, and
  refuses any other (`"malformed"`) rather than take it for black.
- **More than 5,000 shapes** and it is a picture, not a drawing: it is not read this way.
- **What reading one may cost is limited**, because a few lines of SVG can ask for a billion
  of anything. The page stops at a hundred million copies of one shape long before they are
  made (`svgShapes.ts` › `Cost`: copies, letters of paths, colours of blends; groups five
  hundred deep). The engine stops at 300,000 points, a million places looked at and two
  hundred million edges gone past (`svg_shapes.rs` › `MOST_POINTS`, `MOST_PLACES`,
  `MOST_WORK`); a crowd of four hundred blobs that lie on one another costs a twentieth of
  that. Every dash that is cut counts as four edges. What lies past the picture's edge is
  neither looked at nor cut into dashes. Past a
  limit the SVG is traced as any picture is, and _Use its own shapes_ is not offered.
  **Not covered: showing it.** An SVG of that kind stops the browser's own `<img>`.

## A picture to draw over

One word on an image, `underlay`, makes it a tracing picture: faint, never picked, and in no
play and no export. All of it is in [`tracing.md`](tracing.md).

## Rendering

**IMPLEMENTATION DETAIL** — decoded `<img>`s are cached by element id in `wasm/paint.rs`,
with the URL's length to notice a change. Keyed by the URL itself, every frame that painted
an image hashed megabytes of it.
The first paint finds the image still decoding and draws the placeholder frame; `onload`
must then **invalidate the static layer**, not only request a frame — the layer plan would
otherwise reuse the cached bitmap with the placeholder in it until something else moved.

**IMPLEMENTATION DETAIL** — a picture's first paint is no longer the only thing that
starts its decode. A scene about to be played or exported, and the gallery's small
picture, name the pictures they need and the engine decodes them a few at a time ahead of
painting (`sceneReady`, `picturesReady`); those are kept past the cache's 32 while they
are wanted, and one that arrives without its placeholder ever having been painted
repaints nothing. `docs/reference/rendering.md` › "Pictures, ahead of the scene that
shows them".

**VERIFIED** — SVG export writes an `<image href>` with `preserveAspectRatio="none"`, and
nothing at all for an image with no picture yet, rather than a broken reference
(`ci_image.rs`).

## Flip

**VERIFIED** — a flipped image mirrors its pixels, as Excalidraw's does. The oracle keeps
width and height positive and multiplies a `scale: [sx, sy]` field by -1 on the flipped
axis (`element/src/resizeElements.ts@1118751f:1484-1489`); its painter translates to the element's
centre, rotates, then scales by it (`element/src/renderElement.ts@1118751f:816-833` at 1118751f).
Ours stores the same fact as a **negative width or height**: `element_matrix` in
`wasm/paint.rs` applies it as a scale of -1 in the same order — centre, rotation, mirror —
and the SVG export writes the same `translate · rotate · scale` (`export/svg.rs` ›
`image_transform`). One transform, stored two ways: a turned picture flipped turns the
other way and mirrors about its own centre, and flipped twice is exactly as it was.

A `scale` field was deliberately not added to `packages/contract`: it would be a wire
change with nothing to gain, and a negative extent already round-trips through the server
(`finite` allows it). Every other box kind is reflected without changing the sign of its
extent: a positive one stays positive, as the oracle's always is (`resize.md` › Flip).

Pinned by `ci_flip.rs` › `an_image_mirrors_its_pixels_and_an_embed_does_not`, `ci_image.rs`
› `a_flipped_image_exports_flipped` and `e2e/flip.spec.ts` › an image's pixels swap sides.
An embed is the opposite case: moved and turned, its page never mirrored.

## Unknown

- **UNKNOWN** — behaviour at the 16MB edge for boards created before the size check,
  if any already sit near it. None were observed.
- Shrinking re-encodes in the file's own type where the browser can, and otherwise tries
  WebP; it never keeps a result larger than the original, and leaves GIFs alone rather
  than flattening an animation to one frame (`imageFile.test.ts`).
- **UNKNOWN** — per-format decode. We accept what the browser decodes; WebP/AVIF/HEIC are
  not asserted per format (recorded gap, "WebP").
