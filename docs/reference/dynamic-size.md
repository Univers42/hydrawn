# Dynamic size

What is drawn zoomed out looks, on screen, as it would at 100%. A user found drawing at 10%
unusable: a stroke's width is in drawing units, so a freehand line there was 0.2 px wide.
Excalidraw behaves the same way (`getCurrentItemStrokeWidth` ignores the zoom,
`packages/excalidraw/components/App.tsx@1118751f:10432-10437`). **This goes beyond the
oracle, by the owner's decision (2026-10-21):**

- **A "Dynamic size" switch in the main menu, on by default.** Turning it off gives
  Excalidraw's behaviour exactly, outside a scene (below, "Inside a scene").
- **Thickness and text scale.** Freehand, lines, arrows, shape outlines and new text.

## The invariant

With the setting on, an element made at zoom `z` is, on screen, the element the same gesture
makes at 100% with the setting off: the same thickness, arrowheads, sloppiness, corners,
dashes and text size. In drawing units it is that element `1/z` times over.
`engine/crates/draw-engine/tests/ci_dynamic_size.rs` checks exactly that, kind by kind: the
canvas's rough sketch and the SVG export of the 10% element must be the 100% one's with every
length multiplied by ten.

## `sizeScale`

One optional element field, `sizeScale` (`size_scale` in Rust).

- It is `1/zoom` at creation, at any zoom, and absent at 100%. With the setting off it
  is absent anywhere the oracle goes (10% to 3000%) outside a scene, and past that it is the scale that
  makes the element look as it would at the oracle's limit (`docs/reference/depth.md`).
  It was clamped to `[0.1, 10]` until the contract's own limits on a width and a font
  size were lifted (`packages/contract/src/element.ts`, which declares the field so the
  schema does not strip it): the clamp broke the invariant above past 1000% and under 10%.
- `strokeWidth` and `fontSize` are stored **already multiplied**. A reader that ignores
  `sizeScale`, Excalidraw included, still draws the right thickness and text size.
- **An element with no `sizeScale` draws exactly as before.** Every existing drawing keeps
  parity.

## Inside a scene

**What is begun inside a scene takes the scene's scale, not the camera's**, whether the
setting is on or off. The owner's decision of 2026-12-30; it narrows the one above inside
frames only. A width, a font size or a corner chosen there is that many pixels of the video,
and zooming in to draw a detail does not thin its line in the film.

- One pixel of the video is the scene's **short side over 1,080** (`scene/frame.rs` ›
  `scene_pixel`): 1 in a scene the script makes. It is not the frame's own `sizeScale`, which
  is the zoom the frame was drawn at. A film made at another quality multiplies every pixel,
  and a scene of another shape than the film's is smaller in it than this says.
- Where the gesture **begins** decides (`engine/mod.rs` › `size_scale_at`): freehand, shapes,
  lines, arrows, notes, text by a click, a drag, a double click or a paste, and a palette
  insert. A frame is in no scene and keeps the camera's.
- Whether a press was a click is judged at the camera's scale, as the hand made it
  (`pointer_end.rs` › `end_draft`, `end_text`), and so is an arrow's reach.
- **A name is three times the board's number there** (`scene/frame.rs` › `SCENE_KEY`, the one
  place it is written). S, M and L are 3, 6 and 12 px of the video, and the text's S, M, L and
  XL 48, 60, 84 and 108; with nothing chosen a line is 6 and a text 60. At the board's own 2
  and 20 a line was half a pixel of a scene a quarter of the screen high, and a title could
  not be read. A label in a shape or a note, and a note, are counted the same way.
- **What was picked goes by name, what was typed goes as a number.** M picked on the board is M
  in a scene; 8 typed is 8 in both. A name is kept as the board's number until it is drawn
  with (`StylePatch.strokeWidthKey`, `fontSizeKey`; `engine/selection_style.rs` ›
  `next_width_in`), and a button is pressed when the size is that name's where the thing is: M, for a
  stroke that is 6 in the video. A preset's width and size, and a pasted style's, go by name.
- **What was in a scene before is said in pixels of the video too** and is not moved: a stroke
  of a board from before shows 8, or 5.3, and none of the three may be pressed. Its stored
  width is as it was.
- **What the Width and Font size rows' words say.** For the next thing, by the **drawing scene**
  (`counting_scene`): the scene the last thing she made landed in; before she has made
  anything, the one that holds the middle of the view. For a selection, "px in the video"
  only for what is at the scale of the scene it is in: something dragged in from the board
  is not.

## How the look follows it

Not one constant at a time: **the element is drawn as the element it stands for at 100%, and
the result scaled.**

- `render::shape::element_drawable` sketches the unit element (every length divided by the
  scale), then multiplies the ops. rough's jitter, bowing, length gain and hachure, and the
  adaptive corners, follow by construction, and the seed is the element's own.
- A note's outline, shadow and lifted corner (`sticky_path_commands`), its edge shading and
  date footer, and its corner cap do the same.
- The arrowheads' size, both dash patterns (canvas and SVG export) and the adaptive corner
  rule used for hit testing are multiplied by the scale.
- Both shape caches key on the scale.

## Who gets one

- An element a person makes with a tool while the setting is on, or inside a scene: freehand, line, arrow,
  rectangle, diamond, ellipse, figure, text, sticky note, frame, and a palette insert.
- **Not pictures or embeds.** Both are already fitted to the view they are placed in
  (`fit_image`), so they look the same on screen at any zoom, and neither has an outline.
  A scale on top made them `1/z` times too big, off the point they were placed at.
- **A label** typed into a shape takes its shape's scale, not the camera's.
- **Flowchart** nodes and their arrows take their source node's.
- **Pasted, duplicated, imported, template and Mermaid** elements keep the scale they came
  with (absent means 1).

## The style panel speaks in keys

Outside a scene, the width buttons (thin, bold, extra bold) and the font sizes (S, M, L, XL)
show and set the key relative to each element's scale: a selected element with `sizeScale` 10 and
`strokeWidth` 20 shows **bold** (20 / 10), and picking extra bold sets 40. Copy-styles carries
keys between scales. This is the engine's work (`selection_style.rs`); the panels need none.
In a scene the same names stand for three times that, in pixels of the video (above).

## The setting

- **The engine** (`setDynamicSize`, `dynamicSize`) is **off** until its host turns it on, so
  an engine nobody configures makes Excalidraw's elements.
- **The app** keeps the preference per browser in `localStorage`
  (`drawnosaurus:dynamic-size`, `readDynamicSizePreference` in `draw-chrome/theme.ts`),
  **on** unless the word `"false"` is stored, and hands it to the engine when it is ready and
  whenever the switch changes.

## Not covered

- ~~A note's label padding and fit are in drawing units.~~ They are in the note's own
  units since the depth work: a note is laid out as the note it is at 100% and scaled
  (`sticky_layout`), and so are a label's padding, the gap an arrow keeps and an elbow
  arrow's route (`docs/reference/depth.md`, "What had to learn the scale").
- The canvas sketches an arrow's head (`paint_arrowhead_primitive`) with rough options
  that are not scaled. Its size and place follow the scale; its wobble does not, so a head
  drawn at 10% is a little cleaner than at 100%. The SVG export draws heads without rough,
  and matches.

## Tests

- **Engine:** `tests/ci_dynamic_size.rs`, red first (`4c8f282`), then green (`325651b`);
  pictures and embeds red (`e1e30b8`), then green (`812a03c`).
- **In a scene:** `tests/ci_scene_sizes.rs`, `e2e/penWidth.spec.ts`, `e2e/sceneText.spec.ts`.
- **Unit:** `theme.test.ts` (the preference), `packages/contract/tests/element.test.ts` (the
  field's range).
- **Browser:** `e2e/dynamicSize.spec.ts` — a stroke at 10% is ten times its key, the switch
  turns it off at once, and a reload keeps the choice.
