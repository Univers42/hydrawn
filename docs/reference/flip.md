# A scene is a card

The drawing is on the front; what is said over it, and what it shows, are on the back. A scene is turned over where
it stands on the board, read or written on, and turned back.

**No oracle.** Excalidraw has no scenes and nothing with two sides. A fresh design, 2026-12-31.

## What a person does

| to…                                   | she…                                                                                                                                           |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| turn one scene over, or back          | presses the button beside its name; or **Alt+R**, or **Show the back of this scene** in its menu, its Scene rows and Find a command…           |
| turn it back                          | the same again, or **Escape** (`shortcuts.md` › "What Escape does")                                                                            |
| write what is said                    | clicks in the upper part of the card, or presses Enter with it selected. Enter keeps the words, Escape keeps them and gives the board its keys |
| write what it shows                   | clicks in the lower part, or Tab from what is said. Enter is a new line there; Escape and leaving the field keep the words                     |
| turn every scene over, or back        | **Show the back of all scenes** in the Scenes section, or the same in Find a command…                                                          |
| move, resize or select a turned scene | takes it by its edge or its name, as ever                                                                                                      |

**One name everywhere** (`backWords.ts`): "Show the back of this scene", "Show the front of this
scene"; in French "Voir le dos", "Voir le devant". By the side it shows, and no word of turning
or flipping on any button: "Flip horizontal" (« Retourner ») is what is done to a shape. "Turn over" and "flip the
card" still find it in Find a command….

The back has the scene's number and name, how long it lasts, whether it has a recorded voice,
and two parts. **What is said** is as large as it fits; with nothing yet it asks "What is said
here?". **What it shows** is hers for the scene's context: what happens, what to draw. Beside it
is a small picture of the front. The card has the corners of its frame, round or square.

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
else has the scene (`video/heldNotes.ts`), which the card then says. If they delete the scene
meanwhile, she is told, with her words and a button that copies them. Writing on a card selects
its scene, which is what tells the room it is taken. The words reach the page as the value of
a text field or as text, never as markup.

**What it shows is the frame's `text`** (`engine.setSceneAbout`), and not a key under `scene`
beside the note. A key there would be new: the contract and every engine before it drop what
they do not know (run 2026-12-31: `scene: {note, about}` came out of both as `{note}`), so an
older tab would delete it from each scene it saved, and `FORMAT` would have to become 5
(`architecture.md` › "Two builds of the app"). `text` is on every element since the first
board: an older build carries it through each edit of the frame, and none paints a frame's
(`tests/ci_scene_about.rs`, which was run on the engine before this one).

## Where a card is

`engine.sceneBoxes()` (`engine/…/src/engine/scene_boxes.rs`) says, for every scene in the
film's order, the box its frame **is painted in now**, in screen pixels, its place in the stack,
how wide its painted name is, how round its corners are, and the scene it lies in. It is read once a frame after the engine's own move
(`readView`), with the embeds: on a pan, a zoom, a drag of hers or of a peer's. The page works
no place out; `SceneBacks.svelte` puts a sheet where it is told.

**Its edge is where its front's is** (`engine.turnedSceneAt`): a press on the line, or up to
10 px in or out of it, takes the scene, as on the front, and `pressScene` tells the engine that
it is the scene that is taken and not a drawing that reaches there under the card. Never
further in than a quarter of the card's shorter side, so the middle of the smallest still
writes. A scene that is locked, or that somebody else has, has no edge to take: its card has
the press. Nor has it one for another tool than Select.

**Where the words go is the engine's too** (`sheet`): the whole of a card that fits in the
room the chrome leaves; of a larger one, as much as that room holds, kept in sight for as long
as the card reaches there. So a scene gone close to has its words in front of her. A click on a
card whose sheet is not all in that room (`clear`) goes to it ("Coming close to write").

**The button gives way to the drawing.** A line that crosses the place beside a scene's name was
there before the button, and a press on it is for it. So a scene has no button where something
is drawn (`engine.scenesDrawnBeside`), unless that is locked, cut off by the scene's own edge or
a sheet the whole scene lies on; one turned over keeps its button. That is a look at every
element, taken when the drawing changes and when the camera has come to rest, never in a pan.

A scene inside a turned one is under its card with all it holds (`underCards`): no button, no
card of its own, nothing in it left selected.

The small picture is the engine's (`paintScenePicture`): what is drawn in the scene, in a scene
in it, and over it in no scene; and nothing of another scene that lies over it, as an item of
the library does when it lands. It is painted a tenth of a second after the cards stand still,
one scene a frame, and again only when what is drawn in **that** scene has changed
(`scene_picture_stamp`), or a typeface has arrived: a word written on a card paints none. It is a
picture of the board and not a file's: lines in no colour are left out, and it is painted from the
paths the board keeps ([`rendering.md`](rendering.md) › "What is not stroked", "How many paths are
kept"). In the same moment the cards are asked whether their words are longer than they are; the last line of those fades.

The layer takes no pointer but for the buttons and the field being written in, so the wheel, a
pan and two fingers are the board's. A press on a card is claimed before the engine hears it
(`cardUnder`: the page says which are turned, and the engine which of them is there) — whatever is drawn under it — unless the tool is the hand or the laser, or the
engine offers to resize there.

What fits is decided by the size on the screen (`sceneBacks.ts` › `backLook`):

| at least | the card has                     |
| -------- | -------------------------------- |
| 240×170  | all of it, and can be written on |
| 92×36    | its number and first words       |
| 20       | its number                       |
| less     | paper                            |

Nothing is written under 12 px.

## Coming close to write

A click on a card with less room than 240×170, or not all in sight, brings the view to it with
the cursor in its words (`engine.zoomToWriteOn`).

- **How close.** The scene whole, as any visit shows it; and nearer when that is less than
  **320×240** px (`sceneBacks.ts` › `WRITING`), the same on a desktop, a tablet and a phone. The
  place to write is then at least 280 by 90 px: five lines. In a window with less room than
  that, as much as there is.
- **Beside the style panel.** Writing selects the scene, which opens the panel; it is open before
  how near to come is asked, so the card lands clear of it, and the next key moves nothing.
- **A scene larger than the window**, or long and thin, goes past it. Its words are in the part
  that is seen.
- **A double click** is the card's whole: its second press comes when the card has left from under
  the pointer, and would have ended the writing and opened a text on the board there
  (`sceneBacks.ts` › `isSecondPress`).
- **Zoomed out, or moved half away, while she writes**, the view is hers and the field keeps the
  keys. The next letter brings it close again, as a text editor goes back to its cursor.
- **Tab**, from what is said to what it shows or back, is still writing: the view stays.
- **The notice of a template's black ink** ([`templates.md`](templates.md)) goes when she begins to
  write on a card, which it would lie over on a phone held sideways. The light theme is in the menu.
- **Done** — Escape, or a click somewhere else — the view goes back to where it was, as it does
  after a label written from the keyboard; from the last of several cards, to where it was
  before the first (`writingView.ts`). Done before it has come all the way, it goes back from
  there. It stays when she has moved it herself, and when she goes on with a drag on the
  board, with another tool or with a right-click, whose menu is of that place.
- **Reloaded, or left, as she writes**, the drawing is found as it was before she wrote: a card
  being written on is not where she left the board, as a label is not
  ([`camera.md`](camera.md) › "The view is kept, in this browser").
- **A show begun meanwhile**, hers or one she follows, has the view at once, and hers gives back
  the one from before she wrote (`takeHerView`). That holds on the way there and on the way
  back. A flight to a scene is another matter and is as it was: cut short by a show, it is over
  where it is ([`export.md`](export.md), `e2e/filmCamera.spec.ts`).

A card that has the room is written on where it is, and nothing moves.

The turn takes a quarter of a second about the card's upright. It is a fade for who asks for
less motion, and when more than 24 turn at once.

**What it costs.** Measured 2026-12-31 against the app before this feature, one after the other:
200 scenes, a 1920×1080 window, a pan of 150 frames three times, the development build in the
Playwright image on an Apple laptop with other work on it. The page's time a frame was 2.8 to
3.2 ms before, 10 to 20 with the fronts up (each scene in sight has a button to move) and 11 to
15 with 160 turned; the middle frame came every 16.5 to 20.5 ms. With 6 scenes among 15,740
shapes it was 4.7 to 8.2 ms before and 7.6 to 11 after, the first pan of each run left out, and
a frame every 16.7 ms on both. The shipped build was not measured against the one before.

An edit holds the page for as long as the board takes to paint, which grows with what is drawn
and not with the cards: about 60 ms with 25 cards in sight on a board of 600 elements, and 0.5 s
with six scenes of 2,600 shapes, the same as before the pictures were the engine's (2027-01-01,
same machine). An edit in a scene of thousands of shapes also paints that scene's small picture.

## Limits

- What lies **over** a turned frame on the board is under its card.
- A marquee begun outside a card still catches what is drawn under it. A scene turned over puts
  down what was selected in it, so that Delete takes nothing out of sight.
- The type is sized by **counting** letters and not by measuring them: long words can put the end of
  a sentence past the foot of a card. It fades there, and writing on it reaches it.
- A card with room enough to be written on is not come close to, so its place to write can be
  lower than 90 px: on a scene of 320×200 it is 79, about two lines, and on a phone held
  sideways 70 to 100.
- On a phone upright, the button with her name lies over the top right corner of the place to
  write, when the scene is tall. The room the chrome leaves is measured without it, for every
  visit to a scene.
- The small picture has none of the scene's frame, and of an image the browser had not decoded yet
  its faint box, until something in the scene changes.
- In Playwright's WebKit (26.6) the small picture keeps the stand-in letters when a typeface
  arrives, until something in the scene changes, as a text on the board keeps their width: that
  browser never sends `loadingdone`, which is all `fonts.ts` › `watchFonts` listens to. Safari
  itself was not tried. `e2e/sceneBackEdges.spec.ts` fails there for it.
- What it shows is on the back only, for everyone on the board: the Script section, an export and the AI's tools have
  none of it.
- What it shows is a frame's `text`, so a program that reads the file and shows the text of any
  element would show it.
- The room for writing is what the app's own bars leave. A phone's on-screen keyboard is not
  counted unless the browser makes the page smaller for it; not tried on a real one.
- Two fingers that begin on the field being written in are the field's, not a zoom.
- A frame narrower than 48 px on the screen (72 on a phone or a tablet), or with something
  drawn beside its name, has no button; the key, the
  menu and the palette still turn it. Zen mode hides the buttons too.
- A scene made after "Show the back of all scenes" shows its front, to be drawn on.
- Escape turns back the scene that is selected or, with nothing selected, the last one turned by
  itself; those turned together go back by the command that turned them.

## Files and proofs

| what                                                           | where                                                                           |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| where every scene is painted                                   | `engine/…/src/engine/scene_boxes.rs`; `tests/ci_scene_boxes.rs`                 |
| what a press on a card is on; how close to come; its picture   | the same two files; `style.rs` › `zoom_to_write_on`                             |
| which are turned, what fits                                    | `apps/web/src/lib/draw-chrome/sceneBacks.ts` and its test                       |
| the cards and the buttons; the field                           | `SceneBacks.svelte`; `BackWords.svelte`                                         |
| the words, English and French                                  | `backWords.ts` and its test                                                     |
| which view to go back to                                       | `writingView.ts` and its test                                                   |
| the paper's colours, light and dark                            | `apps/web/src/lib/board/board.css` › `--paper…`                                 |
| what a scene shows, written and kept                           | `engine/…/src/engine/script.rs` › `set_scene_about`; `tests/ci_scene_about.rs`  |
| all of it with a mouse, keys and a finger, and with another    | `e2e/sceneBack.spec.ts`                                                         |
| its edge; small cards; its one name                            | `e2e/sceneBackGrab.spec.ts`, `sceneBackSmall.spec.ts`, `sceneBackNames.spec.ts` |
| two fingers, close to, a scene in a scene, words with no scene | `e2e/sceneBackEdges.spec.ts`                                                    |
| every show has the front                                       | `e2e/sceneBackShows.spec.ts`                                                    |
