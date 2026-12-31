# A scene is a card

The drawing is on the front; what is said over it is on the back. A scene is turned over where
it stands on the board, read or written on, and turned back.

**No oracle.** Excalidraw has no scenes and nothing with two sides. A fresh design, 2026-12-31.

## What a person does

| to…                                   | she…                                                                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| turn one scene over, or back          | presses the button beside its name; or **Alt+R**, its menu, "Turn this scene over" in Find a command…, or the button of its Scene rows     |
| turn it back                          | the same again, or **Escape** (`shortcuts.md` › "What Escape does")                                                                        |
| write what is said                    | clicks in the middle of the card, or presses Enter with it selected. Enter keeps the words, Escape keeps them and gives the board its keys |
| turn every scene over, or back        | **Turn all scenes over** in the Scenes section, or the same in Find a command…                                                             |
| move, resize or select a turned scene | takes it by its edge or its name, as ever                                                                                                  |

The back has the scene's number and name, how long it lasts, whether it has a recorded voice,
and its words, as large as they fit. With none yet it asks "What is said here?".

A scene turned one by one stays as she left it when all of them are turned back — unless every
one was turned by itself, when the command would do nothing and so turns them all back.

## Her view, not the drawing

Which scenes are turned is `turned` in `DrawSurface.svelte`: **this page's, for this visit**.
Not on an element, not in storage, not told to the room. So an undo turns nothing, a colleague
turns her own, a scene deleted and brought back is as it was, and a reload shows every front.

Every show has the front (`cardsUp`): the presentation, one she follows, a film being
made, a scene played or looked at, a place being picked on a drawing, a voice being recorded.
The cards are up again when it ends. An export, a thumbnail and the phone remote are the
engine's, which knows of no back.

What is **written** is the drawing's: `scene.note`, through the one door the Script section uses
(`setSceneNote`; `make-a-video.md`), so it is one step of undo, and it waits while somebody
else has the scene (`video/heldNotes.ts`), which the card then says. Writing on a card selects
its scene, which is what tells the room it is taken. The words reach the page as the value of
a text field or as text, never as markup.

## Where a card is

`engine.sceneBoxes()` (`engine/…/src/engine/scene_boxes.rs`) says, for every scene in the
film's order, the box its frame **is painted in now**, in screen pixels, its place in the stack
and how wide its painted name is. It is read once a frame after the engine's own move
(`readView`), with the embeds: on a pan, a zoom, a drag of hers or of a peer's. The page works
no place out; `SceneBacks.svelte` puts a sheet where it is told.

The layer takes no pointer but for the buttons and the field being written in, so the wheel, a
pan and two fingers are the board's. A press on a card is claimed before the engine hears it
(`cardUnder`) — whatever is drawn under it — unless the tool is the hand or the laser, or the
engine offers to resize there.

What fits is decided by the size on the screen (`sceneBacks.ts` › `backLook`):

| at least | the card has                     |
| -------- | -------------------------------- |
| 240×130  | all of it, and can be written on |
| 92×36    | its number and first words       |
| 20       | its number                       |
| less     | paper                            |

Nothing is written under 12 px. A click on one too small to write on goes to the scene, and the
cursor is in its words when it gets there.

The turn takes a quarter of a second about the card's upright. It is a fade for who asks for
less motion, and when more than 24 turn at once.

**What it costs.** 200 scenes in sight, every one turned, a 1920×1080 window in the Playwright
image on an Apple laptop, the shipped build, 2026-12-31: 5 to 9 ms of the page's time a frame in
a pan, against 3 to 6 with the fronts up; a frame every 16.6 ms either way. A development build is two to three times that.

## Limits

- What lies **over** a turned frame on the board is under its card.
- A marquee begun outside a card still catches what is drawn under it. A scene turned over puts
  down what was selected in it, so that Delete takes nothing out of sight.
- The type is sized by **counting** letters and not by measuring them: long words can put the end of
  a sentence past the foot of a card, where writing on it reaches it.
- Two fingers that begin on the field being written in are the field's, not a zoom.
- A frame narrower than 48 px on the screen (72 on a phone or a tablet) has no button; the key, the
  menu and the palette still turn it. Zen mode hides the buttons too.
- A scene made after "Turn all scenes over" shows its front, to be drawn on.
- Escape turns back the scene that is selected or, with nothing selected, the last one turned by
  itself; those turned together go back by the command that turned them.

## Files and proofs

| what                                                        | where                                                           |
| ----------------------------------------------------------- | --------------------------------------------------------------- |
| where every scene is painted                                | `engine/…/src/engine/scene_boxes.rs`; `tests/ci_scene_boxes.rs` |
| which are turned, what fits, whose a press is               | `apps/web/src/lib/draw-chrome/sceneBacks.ts` and its test       |
| the cards and the buttons; the field                        | `SceneBacks.svelte`; `BackWords.svelte`                         |
| the words, English and French                               | `backWords.ts`                                                  |
| the paper's colours, light and dark                         | `apps/web/src/lib/board/board.css` › `--paper…`                 |
| all of it with a mouse, keys and a finger, and with another | `e2e/sceneBack.spec.ts`                                         |
