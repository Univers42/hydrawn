# The timeline

**DESIGN, ours.** Excalidraw makes no film, so there is no oracle here: every choice on this
page is this project's, and there is nothing of theirs to measure it against.

A strip along the bottom of the board, on a laptop and a tablet, that shows the drawing's
film along time: each scene as a block as wide as it lasts, its voice as a wave under it,
and a mark at the moment looked at. In the code it is the **band**; on the screen it is
**Timeline**, in French **Montage** (`bandWords.ts`).

It is closed until it is asked for, on each visit, and a board that never opens it is the
board it was.

The name in the timeline header chooses the current presentation. Blocks, total duration and reorder all use its scenes. See [Several presentations on one board](videos.md).

## What a person does

- **Opens and closes it** with the button at the end of the zoom bar, with **Alt+B**, or
  from the command palette.
- **Clicks a block**: that scene is selected on the board and brought into sight, and the
  panel shows it. Nothing is written.
- **Drags the mark**, or presses anywhere on the ruler: the board shows the film at that
  moment, as the slider beside "Play this scene" does, with the hand that draws it if the
  film has one ([`hand.md`](hand.md)). Escape lets it go. In another scene
  than the one selected, that scene is brought into sight; back in the selected one, it is
  too, if a look, Alt+Page Up or Down or the board tab had taken the view away — else the
  view of it is left as she has it.
- **Drags a block** past another: the scene changes places. A line says where it will land.
- **Drags a block's end**: the scene lasts longer or shorter. A line says how long is being
  asked for. The scene stops at its drawing, or where the last thing in it stops moving, or
  once the hand that draws it has left, and the head of the timeline says which.
- **Presses the round button between two blocks**: the camera glides from one scene to the
  next, or it cuts.
- **Changes her mind** in the middle of a drag of either: Escape, or letting go well above
  the timeline. The line goes as the pointer leaves, so it is seen before it is done.
- **Goes along the film** with the wheel, whichever way it turns.
- **Zooms** with the three buttons, or with Ctrl/Cmd and the wheel, about the pointer. It
  opens with the whole film in sight if that leaves the blocks a readable size.

The Scenes list in the panel does what it did; the two are two ways to the same scenes.

**On a tablet** the targets are a finger's, 40 px. A tap selects; a swipe over a scene that
is not selected scrolls the film, from its end as from its middle; only the selected scene
is dragged by a finger, or by its end, and only it shows one. **A phone has none yet**: no button, and Alt+B does nothing there.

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

**A scene as short as it can be is not written to** when a shorter one is asked for. The
hold it would type is a step of undo with nothing to see, and a typed hold outranks a voice:
one recorded later would be cut to it.

**A drag of an end is bounded.** The film is pulled along under it until the end it had is
about to leave on the left (`endRoom`), so the scene stays in sight and one drag makes it a
view longer at most. The line that shows what is asked for makes nothing to scroll to: when
it did, a pointer held still at the edge asked for a longer scene at every frame.

**What you touch is what is selected.** `setSceneTiming` writes to the scenes selected, all
of them. So a length or a seam first selects its own scene alone, looks that the engine has
done so — it drops a scene somebody else holds — and otherwise writes nothing. A reorder
goes through `setPresentationPath`, which names its scenes and needs no selection, so it
selects nothing.

**A scene somebody else holds** is neither moved nor given a length or a seam, and the usual
notice says whose it is. Clicked, it is brought into sight and what she had selected stays
selected. But another scene may be moved past it, and that writes its place in the film: the
order is one thing, everybody's, and is written on every scene whose number changes.

**A moment looked at stays up through a write.** The engine writes nothing while a moment is
shown, so it is set aside, the write lands on the board as it is, and the moment is shown
again: the same one, cut to the scene's new length if it is now shorter, and not at all if
the scene is gone. Every other write lets the moment go, as before. A change that arrives
from an undo or from somebody else shows the same moment of what the scene has become — but
an undo that leaves something else selected lets it go, as any other selection does. A moment
put back is not heard again; one asked for again is.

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
scene selected.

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
repeat would be a step of undo. What came of each write is said in the head, which is a
`role="status"`, until the film is no longer as it says; the blocks say their chords
(`aria-keyshortcuts`).

Closed, it hands the keys to what had them as it opened: its button, when that was pressed by
a key. Gone because of Present, zen mode or a window as narrow as a phone's, it hands them to
the board, for its button is gone too.

## Its states

- **No scene**: how to make one, and New presentation.
- **One scene**: no seam.
- **More than fit**: the film scrolls inside the band; the page never does. A drag held near
  an edge pulls the film along.
- **A narrow block** drops its name and length, then its ends and its seam, then its number
  — whole, never the first figure of it. The scene in hand keeps its end and its seam, and
  the pointer resting on any block reads its name and length.
- **A scene too short to be drawn**, of no length at all for one, is a small box over the
  start of the next, and its end stands after the box: inside it, it would lie on the end of
  the scene before, and stretching that one would stretch this.
- **No voice**: nothing under the block. **A voice whose sound is still on its way**: its
  wave, paler. The wave is the loudness stored with the voice (`recording.md`), cut to its
  trim and to the end of the scene, which is what is heard; a voice stored without one has
  no wave.
- **What is drawn in** at a scene's start is tinted and edged below: the part no dragged end
  can cut. It may stop later than that, for an act that is still going on or for the hand
  that is leaving.

## Known limits

- The engine lets a scene with nothing drawn in it last no time at all, and so does the
  timeline: how short a scene may be is the engine's rule (`scene/length.rs`).
- Several scenes of no length in a row lie over one another: the arrow keys reach each.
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
