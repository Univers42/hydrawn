# The tracing picture

A picture to draw over. Faint, under her lines, and **in nothing the board makes**: not
played, not exported, not in a thumbnail, not in a film. Set up in one action, taken away in
one.

**No oracle.** Excalidraw has no tracing layer; its nearest thing is a locked image. A fresh
design, 2026-12-29 (`engine/crates/draw-engine/src/engine/underlay.rs`).

## What it is

An image element with one word on it, `underlay: true`
(`packages/contract/src/element.ts`). Its bytes, its decoding, its frame and its handles are
the image's. The engine also writes `locked: true` and `opacity: 30`, which an app from
before the word reads as a faint, locked picture — and there it **plays and is exported**.

On anything but an image the word is dropped on the way in (`scene/element.rs` ›
`normalize_underlay`). A board with none is read and written byte for byte as it was.

**Its strength is its own.** It is the element's `opacity`, but written by
`setUnderlayStrength` and never by a style, because a style given to a selection is the next
element's too. A picture made faint with the Opacity row used to leave the pen faint. For
the same reason the panel does not count one in hand as selected (`panel_selection`).

## Where it is not

One predicate, `DrawElement::is_underlay`, asked at each door. `ci_underlay.rs` has a test
for every line.

| what                                                             | where it is left out                                                                                                   |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| a click, a right-click, a double click                           | `engine/mod.rs` › `element_at`                                                                                         |
| a marquee, a lasso, Select All, a selection asked for by id      | `selection/marquee.rs`, `lasso.rs`; `set_selection`, the one door of them all                                          |
| the eraser, all three kinds                                      | `engine/peers.rs` › `untouchable`, through `locked_here`                                                               |
| the bucket: a click on it fills as on paper                      | `engine/bucket.rs` › `bucket_fill_at`                                                                                  |
| an arrow's end, an elbow arrow's route, a joint's pin, the snaps | `scene/binding.rs` › `is_target_kind`; `scene/elbow/outline.rs` › `Target::of`; `rig.rs` › `pin_under`; `snap_targets` |
| Unlock all                                                       | `engine/arrange.rs`                                                                                                    |
| a rig: it does nothing, and carries nothing pinned to it         | `scene/rig.rs` › `Cast::of`                                                                                            |
| a scene's timeline, and what is decoded before it is played      | `scene/playback.rs` › `scene_cues_at`; `scene/ready.rs`                                                                |
| every moment of a play, and every picture of a film              | `paints_underlays`, read by `engine/frame.rs` › `paint_view`                                                           |
| a PNG, the clipboard's picture, the gallery's                    | `export/scope.rs` › `exported`, and again at `export_elements`, the last door                                          |
| the box an export is cut to                                      | `export/png.rs` › `root_bounds`; and the scale it is taken at, `for_elements`                                          |
| an SVG, and the SVG that draws itself                            | `export/svg.rs`, `export/scene_svg.rs`                                                                                 |
| the scene carried inside an exported PNG or SVG                  | `export/roundtrip.rs` › `scene_payload`                                                                                |
| a copied or duplicated scene, the next cel, the onion skin       | `edit/clipboard.rs` › `expand_for_copy_among`; `engine/flipbook.rs`                                                    |

**What keeps it** is the board: a save, "Save to disk", a share. People she shares the drawing
with see it, and the hint under the button says so.

**A presentation and a recording** are the page's to know of, not the engine's. While either
is on, or she follows somebody else's presentation, the page says so (`setUnderlaysHushed`), beside her own Show or Hide and not over it. A
recording copies the canvas as it stands, so the board is painted without them **before** a
take's first picture (`recording/session.ts` › `clearBoard`). She cannot trace and record at
once: what she records would have the picture in it.

## Which scene

`insertUnderlay` with no scene given goes to **the drawing scene** (`drawing_scene`): the one
the last element she made landed in, while half of it is on screen or half the screen is on
it; else the one in the middle of the view. Without the second half of that rule she would
finish a scene, go to the next, choose a picture, and have it land in the scene she had left.
Looking at no scene, it is the first of the board; on a board with none, one is made,
1,920 × 1,080, in the same step of undo.

It lies whole and centred in the scene, over the scene's ground — a shape painted over the
whole of it — and under everything else, and stays there: Send to back and the other three
restack the drawing without it (`engine/arrange.rs` › `with_underlays`). Choosing again takes
the place of the first. Its scene keeps it when it is made larger than the scene, and it goes
when the scene is deleted. One that somebody else holds is theirs: the new one lies over it,
and a scene deleted or rubbed out leaves it on the board, in no scene. A scene she was not
looking at is brought into view, clear of the panel (`zoomToFitScene`).

## Move or resize

It is stored locked for good. `adjustUnderlay` takes one in hand: until something else is
selected the pointer, the handles and the arrow keys find it free (`locked_here`), ahead of
the strokes that lie over it.

**Make it an ordinary picture** (`setUnderlay`, off) is the way back: at full strength, unlocked,
in hand, and in the video from then on, which she is told. One step.

## Where its rows are

| where                                                                      | laptop                             | tablet                                | phone                |
| -------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------- | -------------------- |
| a scene selected, none yet: **Trace over a picture…**                      | Scene section                      | Scene popover                         | Scene sheet          |
| a scene selected, with one: Strength, Move, Make it ordinary, Remove, hint | Scene section                      | Scene popover                         | the same, no slider  |
| the pen held, the scene has one: Show / Hide                               | Style section, and **Alt+T**       | a button of the column, and **Alt+T** | a button of the dock |
| the pen held: Strength                                                     | Style section, under the pen's own | Shape properties popover              | —                    |
| the pen held: Move, Make it ordinary, Remove                               | Style section                      | Shape properties popover              | Opacity sheet        |
| on the picture itself: the same three, and Done while it is in hand        | canvas menu                        | canvas menu (long press)              | canvas menu          |
| any on the board: Show / Hide, Remove all                                  | board tab, Scenes                  | board tab                             | board tab            |
| **Trace over a picture…**                                                  | main menu, command palette         | main menu                             | main menu            |
| **Trace over this picture**, on one picture, locked too                    | canvas menu                        | canvas menu (long press)              | canvas menu          |

One component, `TracingRows.svelte`, and `TracingToggle.svelte` for the button. The words are
in `traceWords.ts`, English and French.

**Alt+T**, by the key's place as the other Alt chords are, and only while the board holds a
tracing picture.

## Known limits

- **Memory.** A picture shrunk to 1,440 pixels decodes to about 6 MB. Thirty-six in view at
  once is about 220 MB, which an old iPad may refuse. Hide, and Remove when a scene is done,
  are the answer; not measured on a device.
- **The ground is told by its box** (`is_ground`): a ring round the scene counts as one.
- **An app from before the word** strips it when it edits the picture, and it is then an
  ordinary one, in her video. The reload gate is what stops that.
- A scene can hold several made one by one with "Trace over this picture". Its rows show the
  topmost, and Remove takes that one. The board tab's Remove all takes every one.

## Tests

`ci_underlay.rs`; `e2e/traceOver.spec.ts`, whose files are made by the app's own buttons,
decoded, and searched for the card's colours — and the same search finds the same card when
it is an ordinary picture.
