# The timeline

**DESIGN, ours.** Excalidraw makes no film, so there is no oracle here: every choice on this
page is this project's, and there is nothing of theirs to measure it against.

A strip along the bottom of the board, on a laptop and a tablet, that shows the drawing's
film along time: each scene as a block as wide as it lasts, its voice as a wave under it,
and a mark at the moment looked at. In the code it is the **band**; on the screen it is
**Timeline**, in French **Montage** (`bandWords.ts`).

It is closed until it is asked for, on each visit, and a board that never opens it is the
board it was.

## What a person does

- **Opens and closes it** with the button at the end of the zoom bar, with **Alt+B**, or
  from the command palette.
- **Clicks a block**: that scene is selected on the board and brought into sight, and the
  panel shows it. Nothing is written.
- **Drags the mark**, or presses anywhere on the ruler: the board shows the film at that
  moment, as the slider beside "Play this scene" does. Escape lets it go.
- **Drags a block** past another: the scene changes places. A line says where it will land.
- **Drags a block's end**: the scene lasts longer or shorter. A line says how long is being
  asked for. Dragged into what is drawn in it, the scene stops there, and the head of the
  timeline says so.
- **Presses the round button between two blocks**: the camera glides from one scene to the
  next, or it cuts.
- **Zooms** with the three buttons, or with Ctrl/Cmd and the wheel, about the pointer. It
  opens with the whole film in sight if that leaves the blocks a readable size.

The Scenes list in the panel does what it did; the two are two ways to the same scenes.

**On a tablet** the targets are a finger's, 40 px. A tap selects; a swipe over a scene that
is not selected scrolls the film; only the selected scene is dragged by a finger. A block
under 100 px shows its end only while it is selected: narrower, the end would be all there
is of it. **A phone has none yet**: no button, and Alt+B does nothing there.

## The two boundaries

**Every time is the engine's.** How long a scene is, how long the camera flies, how short a
scene may be: `scenePlan()` and `filmFit()` say, and the band shows it. An end let go asks
for a length (`setSceneTiming`) and then reads the plan back; what is drawn is what the
engine answered, never what was asked.

**What the band works out is its own pixels**: how wide a millisecond is drawn, how far the
strip is scrolled, which block a pointer is over. None of it is stored, and none of it says
anything about the drawing.

The places come from `videoExport.ts` › `filmPlaces`, which is also what the film's length
and the export are added up from: the total beside the mark **is** the Download line's.
`filmFile.ts` › `filmLayout` is the door to it. A glide stands before the scene it flies to,
as an empty stretch: a moment in it is the first moment of that scene, since the board is
shown one scene at a time.

| what                                                            | where                                   |
| --------------------------------------------------------------- | --------------------------------------- |
| blocks, moments, pixels, the zoom, where a drop lands, the keys | `draw-chrome/band.ts`                   |
| what a pointer means from the press to the lift                 | `draw-chrome/bandGesture.ts`            |
| the strip itself: it draws and forwards                         | `draw-chrome/DrawBand.svelte`           |
| what is written, and to which scene                             | `video/bandWrites.ts`                   |
| the moment kept through a write                                 | `video/scrub.ts` › `aside`, `again`     |
| the words                                                       | `draw-chrome/bandWords.ts`              |
| open or closed, and where the chrome stands over it             | `DrawSurface.svelte`, `draw-chrome.css` |

## One drag, one write

The board is written to once, when the pointer lifts. Until then only a line moves. So a
drag is one step of undo and one save, and a drag given up is neither. Escape gives it up,
and is heard on the window ahead of everything else while a drag is on: a pointer takes no
focus here, so the keys may be the board's, a field's, or nobody's on a page just opened.

**What you touch is what is selected.** `setSceneTiming` writes to the scenes selected, all
of them. So a length or a seam first selects its own scene alone, looks that the engine has
done so — it drops a scene somebody else holds — and otherwise writes nothing. A reorder
goes through `setPresentationPath`, which names its scenes and needs no selection, so it
selects nothing. A scene somebody else holds is not written to at all, and the usual notice
says whose it is.

**A moment looked at stays up through a write.** The engine writes nothing while a moment is
shown, so it is set aside, the write lands on the board as it is, and the moment is shown
again: the same one, cut to the scene's new length if it is now shorter, and not at all if
the scene is gone. Every other write lets the moment go, as before. A change that arrives
from an undo or from somebody else shows the same moment of what the scene has become.

## Where it stands

The band is `--band-height` high, on the chrome's root. Whatever stands at the bottom of
the screen — the zoom bar, the profile chip, the GitHub link, the foot of the panel — has
`var(--chrome-bottom, 0px)` in its own rule, and so stands on the band while it is open and
exactly where it always did while it is not. **A new control at the bottom of the board
needs the same term.** It says `data-viewport-ui="bottom"`, so what is brought into sight on
the board is brought above it.

It is out of the way while presenting and in zen mode (`zen.ts`), and back afterwards if it
was open.

## The keys

They are the band's only while the focus is inside it: its root says `data-own-keys`, and
`keyTarget` answers `overlay` there (`shortcuts.md`). Pointers never move the focus into it,
so after a click the board has its keys still. Opened by Alt+B it takes the focus, on the
scene selected; closed, it hands it back.

| on       | key                | does                                                |
| -------- | ------------------ | --------------------------------------------------- |
| the mark | ← →                | a tenth of a second; with Shift, a second           |
|          | Page Up, Page Down | the scene before, the scene after                   |
|          | Home, End          | the start and the end of the film                   |
| a scene  | ← →, Home, End     | another scene                                       |
|          | Enter, Space       | selects it                                          |
|          | Alt+← Alt+→        | moves it along the film                             |
|          | Shift+← Shift+→    | makes it shorter or longer, by the panel's own step |
| anywhere | Escape             | back to the board; the band stays open              |

Tab stops at the mark, at one scene — the last one touched — and at that scene's seam, not
at each of thirty. Alt and Shift with an arrow answer one press at a time: held down, each
repeat would be a step of undo.

## Its states

- **No scene**: how to make one, and New video.
- **One scene**: no seam.
- **More than fit**: the film scrolls inside the band; the page never does. A drag held near
  an edge pulls the film along.
- **A narrow block** drops its name and length, then its ends and its seam, then its number
  — whole, never the first figure of it. The scene in hand keeps its end and its seam.
- **No voice**: nothing under the block. **A voice whose sound is still on its way**: its
  wave, paler. The wave is the loudness stored with the voice (`recording.md`), cut to its
  trim and to the end of the scene, which is what is heard; a voice stored without one has
  no wave.
- **What is drawn in** at a scene's start is tinted and edged below: the part no dragged end
  can cut.

## Known limits

- It plays nothing: the mark is moved by hand. Nothing snaps.
- While an end is dragged the scenes after it stay where they are, until the lift.
- A fade shows as a cut, and the seam button turns it into a glide: the panel's Scene
  section has the third choice.
- A length dragged over a voice's own is a length typed: "Go by its voice again", in the
  panel, takes it back.
- It is not remembered from one visit to the next, and its height is fixed.

## Tests

- `band.test.ts`, `bandGesture.test.ts`, `bandWords.test.ts`, `video/bandWrites.test.ts`,
  `video/scrub.test.ts`, and the places in `export/videoExport.test.ts` and
  `export/filmFile.test.ts`.
- `e2e/band.spec.ts` for all a person does on a laptop, in both themes. The theme there is
  the one **she picked** (`drawnosaurus:theme`): the app is light until she does, whatever
  the system says, so emulating the system's tests the light one twice.
- `e2e/tablet.spec.ts` › the timeline, in both orientations; `e2e/mobile.spec.ts` for the
  phone, which has none.
