# Canvas feature matrix — Obsidian Canvas, Excalidraw, and this board

2026-12-16. A survey and a task list, not a decision: nothing here is built. The per-row
sources for the two outside products are in
[`2026-12-16-canvas-survey-sources.md`](2026-12-16-canvas-survey-sources.md).

## How to read this

- **Obsidian Canvas** and **Excalidraw** columns come from their public documentation, the
  JSON Canvas 1.0 specification and Excalidraw's `master` sources, fetched 2026-12-16. Neither
  app was opened. `?` means the pages read do not say.
- **This board** comes from reading this repository at `394457c` (the engine submodule was not
  checked out, so engine-side behaviour is what `docs/reference/*.md` says, not re-verified).
  `yes` has a file behind it; `no` means a search found nothing.
- Caveat: a survey of documentation under-reports. A feature a product has and does not
  document reads `?` or `no` here; treat a `no` in an outside column as "not documented".

## The short version

This board is already an Excalidraw-class **drawing** tool: twelve element types, bound and
elbowed arrows, frames, presentation, Mermaid, vectorize, PNG that carries its scene. What it
does not have is the half that makes Obsidian Canvas useful to someone who keeps notes: **cards
that hold a document**, an **open file format** other tools can write, and the **navigation**
that a large board needs.

So "the best of both" is not a rewrite. It is one new idea — the card — plus an import/export
format, plus a handful of navigation and arranging commands, on the engine that exists.

## Matrix

### Canvas and navigation

| Feature                            | Obsidian Canvas                       | Excalidraw                 | This board                                                      | Task |
| ---------------------------------- | ------------------------------------- | -------------------------- | --------------------------------------------------------------- | ---- |
| Infinite canvas, pan, zoom         | yes                                   | yes                        | yes                                                             | —    |
| Zoom to fit / to selection / reset | yes (Shift+1, Shift+2)                | yes (Shift+1, Shift+2)     | yes, animated (`commandPalette.ts:629-643`)                     | —    |
| Jump to a named region             | yes: "Jump to group" lists groups     | partial: link to an object | no                                                              | N2   |
| Follow a connection to its far end | yes                                   | ?                          | no                                                              | N3   |
| Minimap                            | ?                                     | yes                        | no (`rg -i minimap` = 0 files)                                  | N1   |
| Grid, snap to grid                 | yes                                   | grid yes, snap ?           | yes (`theme.ts` `GridPreference`)                               | —    |
| Snap to objects                    | yes; Space disables it while dragging | yes (Alt+S)                | yes                                                             | —    |
| Read-only view                     | yes                                   | yes (Alt+R)                | partial: `readOnly` never writes, but local edits stay possible | V1   |
| Zen / focus mode                   | ?                                     | yes                        | yes                                                             | —    |
| Find text on the canvas            | partial: vault-wide search            | yes                        | no                                                              | N4   |
| Touch                              | yes                                   | partial                    | yes (`docs/reference/mobile.md`)                                | —    |

### Cards and content

| Feature                     | Obsidian Canvas                               | Excalidraw                     | This board                                 | Task             |
| --------------------------- | --------------------------------------------- | ------------------------------ | ------------------------------------------ | ---------------- |
| Plain text                  | yes                                           | yes                            | yes                                        | —                |
| Markdown in a text card     | yes                                           | no (rich text is on a roadmap) | no                                         | C2               |
| Sticky notes                | ?                                             | yes                            | yes (`stickynote`)                         | —                |
| A note or file as a card    | yes: note cards, narrow to a heading or block | no                             | no                                         | C1               |
| Bulk add from a folder      | yes                                           | ?                              | no                                         | C6               |
| Images                      | yes                                           | yes, with crop                 | yes; no crop                               | I1               |
| Video, audio, PDF cards     | yes                                           | only through a web embed       | no                                         | C7               |
| Web page embed              | yes                                           | yes (allow-list, host hooks)   | yes (`embed`, an iframe)                   | —                |
| Hyperlink on any object     | partial: link cards                           | yes (Ctrl+K)                   | no (no `link` field in the element schema) | C3               |
| A canvas inside a canvas    | yes                                           | ?                              | no                                         | C8               |
| Database view as a card     | yes (Bases)                                   | ?                              | no                                         | C1 (a card kind) |
| Mermaid to editable shapes  | ?                                             | yes                            | yes                                        | —                |
| Charts from pasted data     | ?                                             | yes                            | no                                         | X1               |
| Image to shapes (vectorize) | ?                                             | ?                              | yes                                        | —                |

### Shapes and connectors

| Feature                             | Obsidian Canvas                   | Excalidraw                            | This board                               | Task              |
| ----------------------------------- | --------------------------------- | ------------------------------------- | ---------------------------------------- | ----------------- |
| Shape set                           | none: cards only                  | rectangle, diamond, ellipse, polygon… | rectangle, diamond, ellipse, six figures | —                 |
| Freehand, hand-drawn style, fills   | no                                | yes                                   | yes                                      | —                 |
| Arrows bound to objects             | yes: by card and side             | yes                                   | yes (`docs/reference/binding.md`)        | —                 |
| Attach to a named side              | yes: top, right, bottom, left     | partial                               | partial: a fixed point, not a named side | F1 (mapping only) |
| New object from a dragged connector | yes: drag a line into empty space | partial: Ctrl+Arrow                   | partial: flowchart mode                  | E1                |
| Labels on connectors                | yes                               | yes                                   | yes                                      | —                 |
| Arrowheads                          | none or arrow                     | many, with ER cardinality             | 15, with ER cardinality                  | —                 |
| Routing: sharp, curved, elbow       | curved only                       | yes                                   | yes                                      | —                 |
| Eraser, laser pointer, lasso        | ?                                 | yes                                   | yes                                      | —                 |

### Grouping and arranging

| Feature                                         | Obsidian Canvas                                 | Excalidraw                   | This board                             | Task |
| ----------------------------------------------- | ----------------------------------------------- | ---------------------------- | -------------------------------------- | ---- |
| Groups                                          | yes: a labelled box                             | yes                          | yes (`groupIds`)                       | —    |
| A labelled container                            | yes: group with label, colour, background image | frames (clip their children) | frames; no background image            | G1   |
| Slides from frames                              | ?                                               | paid tier                    | yes (`docs/reference/presentation.md`) | —    |
| Z-order commands                                | partial                                         | yes                          | yes                                    | —    |
| Lock an object                                  | ?                                               | yes                          | yes                                    | —    |
| Align, distribute                               | yes                                             | yes                          | yes                                    | —    |
| Arrange in a row, column or grid; justify sizes | yes                                             | ?                            | no                                     | A1   |

### Styling

| Feature                                                | Obsidian Canvas                        | Excalidraw              | This board                                                                        | Task |
| ------------------------------------------------------ | -------------------------------------- | ----------------------- | --------------------------------------------------------------------------------- | ---- |
| Colour model                                           | six presets **the app themes**, or hex | free picker, eyedropper | literal colour strings on each element                                            | S1   |
| Stroke width and style, fill style, opacity, roundness | no                                     | yes                     | yes                                                                               | —    |
| Fonts                                                  | ?                                      | nine families           | six families (the embedded library ships none)                                    | S2   |
| Copy and paste a style                                 | ?                                      | yes                     | yes                                                                               | —    |
| Light and dark                                         | ?                                      | yes                     | yes                                                                               | —    |
| A host's own theme                                     | —                                      | no (on a roadmap)       | chrome and paper: branch `bunny/host-theme`; stored element colours do not follow | S1   |

### Files and format

| Feature                       | Obsidian Canvas           | Excalidraw           | This board                                                                                                        | Task   |
| ----------------------------- | ------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------- | ------ |
| Native format                 | `.canvas` (JSON Canvas)   | `.excalidraw`        | `.osidraw`                                                                                                        | —      |
| Open, documented spec         | yes: JSON Canvas 1.0, MIT | partial              | the contract package, in this repository                                                                          | —      |
| Read the other formats        | —                         | —                    | neither; the file picker offers `.excalidraw` and the engine refuses it (`conformance/src/registry.ts:2771-2773`) | F1, F2 |
| PNG export                    | yes (desktop)             | yes                  | yes, with the scene embedded                                                                                      | —      |
| SVG export                    | no                        | yes                  | yes                                                                                                               | —      |
| Copy as PNG or SVG            | ?                         | yes                  | yes                                                                                                               | —      |
| PDF export                    | ?                         | paid tier            | no                                                                                                                | X2     |
| Embed the board in a document | yes: `![[x.canvas]]`      | as a React component | yes: `@hydrawn/board`                                                                                             | —      |

### Extending and limits

| Feature                      | Obsidian Canvas                   | Excalidraw                                      | This board                                                                 | Task               |
| ---------------------------- | --------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------- | ------------------ |
| Other tools write the file   | yes: that is the format's purpose | yes                                             | yes for `.osidraw`; nothing else writes it                                 | F1                 |
| Shape or template libraries  | no                                | yes (`.excalidrawlib`, public libraries)        | five templates; no library                                                 | L1                 |
| Host hooks for embeds and UI | ?                                 | yes (`validateEmbeddable`, `renderEmbeddable`…) | `mountBoard` options only                                                  | C1 (the card hook) |
| Stated limits                | none                              | zoom 0.1–30; 4 MiB per file                     | 20 000 elements, 10 000 points, 6 MiB per image (`contract/src/limits.ts`) | —                  |

## Tasks

Sizes are a guess at the change, not a promise: **S** a day, **M** a few days, **L** more, or
work in the engine repository as well. "Engine" names where a task cannot be done from this
repository alone.

### First: the card, and a format other tools can write

| ID  | Task                                                                                                                                                                                                                                                                                                                                       | Closes                                                        | Size             | Needs                                      | Done when                                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- | ---------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | **Host cards.** A `card` element with `cardKind` and an opaque `ref`. The board draws the box, the selection and the bindings; the host draws the inside through a `renderCard(ref, element)` option of `mountBoard`, in the overlay the `embed` element already uses. The host decides what a `ref` is (a page, a database view, a file). | note cards, file cards, base cards                            | L                | contract, engine (a new element type), web | browser spec: a fixture host renders a card, it moves, resizes, takes an arrow, and survives a save and reload; without `renderCard` a card draws its title and nothing else |
| C2  | **Markdown text card.** A `card` of kind `text` the board renders itself: headings, lists, links, code, wrapped to the box. No HTML passes through: the renderer builds DOM nodes from a parsed tree.                                                                                                                                      | Markdown in text                                              | M                | C1                                         | spec: a card with a heading, a list and a link; a `<script>` in the text is shown as text                                                                                    |
| C3  | **A link on any element.** An optional `link` (≤ 4096 chars, the URL limit that exists) on every element, a chord to set it, a small mark on the shape, and `onLinkOpen` for the host to decide where it goes.                                                                                                                             | hyperlinks; in-app links to a page                            | M                | contract, engine (draw the mark), web      | spec: set, follow, remove; `javascript:` and other non-http(s) schemes are refused at the contract                                                                           |
| F1  | **JSON Canvas 1.0 in and out.** `text` ↔ a text card, `file` ↔ a host card, `link` ↔ an embed, `group` ↔ a frame with its label; an edge ↔ a bound arrow, a named side ↔ the fixed point at that side's middle. Export says what it dropped (freehand, shapes, rotation have no JSON Canvas form).                                         | "other tools write the file"; Obsidian users bring a board in | M                | C1, C2                                     | the specification's own sample round-trips byte-for-byte after normalising key order; a board with a freehand stroke exports with a count of what was left out               |
| F2  | **`.excalidraw`: read it, or stop offering it.** The picker lists the extension and the engine refuses the file. Removing it from the picker is a one-line fix today; reading it is a mapping onto elements this board mostly shares.                                                                                                      | a file picker that lies                                       | S now, M to read | —                                          | spec: choosing an `.excalidraw` file either opens it or is not offered                                                                                                       |

### Then: finding your way on a large board

| ID  | Task                                                                                                                                                                                      | Closes                      | Size | Needs                                                | Done when                                                                                               |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ---- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| N1  | **Minimap.** A corner overview drawn from element bounds (boxes, not pixels), the viewport as a rectangle to drag. Drawn only while shown and only when the scene or camera changed.      | minimap                     | M    | web; engine exposes bounds already for thumbnails    | spec: drag the viewport rectangle, the camera follows; frame time with 20 000 elements stays within 3 % |
| N2  | **Go to frame.** A palette command that lists frames by label and flies to the pick.                                                                                                      | jump to group               | S    | —                                                    | spec: three frames, pick the second, it fills the view                                                  |
| N3  | **Follow a connector.** On an arrow's menu: go to its other end.                                                                                                                          | follow connection           | S    | —                                                    | spec                                                                                                    |
| N4  | **Find on the board.** Search the text of text elements, cards, labels and frame names; step through matches.                                                                             | find                        | M    | —                                                    | spec: three matches, Enter cycles, the camera centres each                                              |
| A1  | **Arrange.** Row, column, grid for a selection; make sizes equal to the widest or tallest.                                                                                                | auto-arrange, justify       | S    | engine (one command each) or web over existing moves | unit tests on the geometry; spec for one of each                                                        |
| E1  | **Drag a connector into empty space to make the next shape**, of the kind it left.                                                                                                        | new object from a connector | S    | —                                                    | spec                                                                                                    |
| G1  | **Frame background**: a colour or an image, cover / keep ratio / repeat.                                                                                                                  | group background            | S    | contract, engine                                     | pixel spec                                                                                              |
| V1  | **A view mode that cannot edit.** `readOnly` today means "never writes"; a reader can still move things until reload. Add `mode: "view"`: hand tool, selection for copy only, no handles. | read-only                   | S    | web                                                  | spec: every edit gesture leaves the scene's bytes unchanged                                             |

### Then: colour that belongs to the app

| ID  | Task                                                                                                                                                                                                                                                                                                                                                                          | Closes                                                                    | Size | Needs                                                  | Done when                                                                                   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| S1  | **Theme colours as names, not literals.** Six named slots (the JSON Canvas presets `"1"`–`"6"`, whose shades the specification leaves to the app) plus `ink` and `paper`, storable as `strokeColor` / `backgroundColor` beside literal colours, resolved from the host's tokens at paint time. Existing boards keep their literals; the palette offers the named slots first. | shapes that change with the theme; today a stored colour never follows it | M    | contract (a colour grammar), engine (resolve at paint) | spec: draw with slot 2, switch the host theme, the pixel changes; a literal colour does not |
| S2  | **Fonts on demand.** The embedded library ships no fonts and falls back to the system face. Let the host name a font directory; load a family the first time an element uses it.                                                                                                                                                                                              | hand-drawn text in an embedded board                                      | S    | web                                                    | spec: a Virgil text draws in Virgil; no font request before the first such element          |

### Speed and memory (R0 is measured; the rest are suspects to measure first)

| ID  | Task                                                                                      | Why it is a suspect                                                                                                                                                                                                      | Size         | Done when                                                                 |
| --- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ | ------------------------------------------------------------------------- |
| R0  | Release the canvas and the host's callbacks on `destroy()` (Univers42/draw-engine#9)      | measured 2026-12-16 in `packages/board`'s fixture: ten mount/destroy cycles leave 8 480 DOM nodes, 120 listeners and about 1 MiB of JS heap, every time; the engine's reference table keeps the canvas and the callbacks |
| R1  | Measure, then decide whether the engine module should be freed when the last board closes | `mountBoard` loads the module once and never unloads it (`mountBoard.svelte.ts`)                                                                                                                                         | S to measure | a table of heap and resident memory across 20 open/close cycles in a host |
| R2  | No draft store when the host supplies a store                                             | `mountBoard` passes `browser:false, readOnly:false`, so `Board.svelte:128` opens an IndexedDB draft store beside the host's own: every edit is written twice                                                             | S            | spec: a host-store board opens no IndexedDB database                      |
| R3  | Pause a board the host has hidden                                                         | only a tab-level `visibilitychange` flush exists; a board under `display:none` keeps its listeners and timers                                                                                                            | S            | spec: hidden for 10 s, no timer fires and no frame is drawn               |
| R4  | Settings keys under the host's name                                                       | the embedded board writes `drawnosaurus:*` localStorage keys in the host's origin                                                                                                                                        | S            | a `storagePrefix` option; spec reads the keys                             |

### Later, or not at all

| ID  | Task                                       | Note                                                                           |
| --- | ------------------------------------------ | ------------------------------------------------------------------------------ |
| I1  | Image crop                                 | Excalidraw has it; no contract field here yet                                  |
| C6  | Add every page of a folder as cards        | a host feature once C1 exists                                                  |
| C7  | Video, audio, PDF cards                    | host cards (C1) cover them; the board adds nothing                             |
| C8  | A board inside a board                     | a host card showing the other board's thumbnail; opens it                      |
| L1  | Shape libraries (`.excalidrawlib`)         | depends on F2's mapping                                                        |
| X1  | Charts from pasted data                    | Excalidraw has it                                                              |
| X2  | PDF export                                 | print the SVG                                                                  |
| —   | Live collaboration in the embedded library | the app has it; the library deliberately does not (`packages/board/README.md`) |

## Order, and why

1. **F2 (the one-line half), V1, N2, N3, E1, A1** — small, visible, no contract change.
2. **C3** — the first contract change, and the smallest; it also proves the "host decides where
   a link goes" hook that C1 needs.
3. **C1 → C2 → F1** — the card, then the format that is mostly cards.
4. **S1** — after C1, so cards and shapes share one colour grammar.
5. **N1, N4, G1, S2** as the board grows; **R0** when the engine fix is pinned; **R1–R4** as
   soon as each has a measurement.

Each of C1, C3, F1 and S1 changes a stored format or a public surface and needs its own
decision record before code.

## Not verified

- Engine-side behaviour (resize, rotate, undo depth) is from this repository's reference
  pages, not from running the engine. What `destroy()` frees was measured: see R0.
- The mapping of a JSON Canvas side to a fixed point, and how Obsidian treats unknown fields,
  are not stated by the specification: F1 has to test both against Obsidian itself.
- No number in this page is a measurement.
