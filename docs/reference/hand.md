# The hand that draws

A film can be seen drawn: by a marker, or by a right or a left hand holding one, riding the
tip of whatever is drawn in. **No oracle** — Excalidraw animates nothing — so this is a
fresh design, 2026-12-30, on the timeline of [`playback.md`](playback.md). Every whiteboard
tool that was read has a hand; none of them has it go from one stroke to the next, which is
the part here that is this project's own.

Choosing a hand changes how long scenes last in every presentation on the drawing. See [Several presentations on one board](videos.md).

## The choice

**Drawn with: Nothing, Pen, Right hand, Left hand** — a row of a selected scene, on a
desktop, a phone and a tablet (`SceneRows.svelte`; its words are `ANIMATE_WORDS.scene.pen`).

- **It is the film's and not the scene's.** `engine.setDrawsWith` writes `scene.pen` —
  `"pen"`, `"right"` or `"left"` — on every frame as one step of undo, and it is read off
  all of them (`scene/hand.rs` › `film_draws_with`): the first scene in play order that says
  one. A frame made later takes it with the rate and the paper (`engine/film.rs` ›
  `join_film`), one made by wrapping a selection too, so the row never reads as mixed.
  Nothing writes nothing.
- **A film with none is what it was**, to the last bit of every moment
  (`e2e/stories/worldTour.spec.ts` holds a whole story to that).

## What it draws

| what comes in                                                                         | what is seen                                                |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Drawn: a stroke, a line, a shape, an arrow, a text                                    | the marker on the end of the line, in the line's own colour |
| Drawn: a picture, an SVG, a traced group                                              | the marker along its plan, or its scribble                  |
| Scribbled in, Uncovered                                                               | a board rubber, over the thing or along its edge            |
| Fades in, Pops up, Rises, Falls, Slides in, Grows, At once, Bit by bit, Already there | nothing: it is not drawn                                    |
| A picture to draw over ([`tracing.md`](tracing.md))                                   | nothing: it is in no play                                   |

It is never there while editing, in a pose being set or in a picture of the board: it is
worked out only while a scene is played (`engine/hand.rs`), is on no board and is sent to
nobody. Nor is it in the preview of one thing ([`playback.md`](playback.md)), which goes at
the pace the film has with a hand all the same, so that what is tried is what is played. A recording and a video export copy the canvas and so have it; the SVG that draws
itself carries it as strokes of its own ([`export.md`](export.md)).

## Where it is

A **track** (`scene/hand.rs` › `Track`): where the tip is, from the moment it is put down on
each thing to the moment it is lifted. Asking it for a moment is a function of that moment
and nothing else, so a seek, a pause and an export show the same hand.

- **The way is read off the lines the painter cuts** (`render/hand.rs`): a stroke's points,
  an outline by the length a part of it is taken by, a picture's plan, the letters where
  they are painted. On a line drawn in its own time the tip is on the visible end of it:
  within half a pixel, the scene filling 1920 by 1080, on the largest shapes there are and
  anywhere along a stroke, a curve or a plan (`ci_hand.rs` ›
  `it_is_within_half_a_pixel_of_the_line_on_the_largest_shapes_there_are`). The way is cut
  as finely as each curve bends (`reveal.rs` › `along`), not into so many pieces.
- **A colour, a scribble, a scratch**: at the end of each row, where a row takes 110 ms or
  more. Quicker than that and an arm would shake: it crosses as often as it can be seen to,
  level with the front of what is laid.
- **A text**: along the baseline under the letter being written, up and down over the
  letters. The baseline and the end of every letter are the painter's own
  (`render/lettering.rs` › `text_plan`, `written_lines`), so a title that is spaced,
  squeezed, bold, centred or set to the right has the nib on its letters as a plain one has.
- **A thing uncovered**: with the edge, back and forth along it.
- **Between two things** it lifts and goes across: 60 ms next door, 250 ms for half the
  scene and more. With more than 0.8 s and nothing to draw it leaves and comes back, and it
  goes out to change the marker for the rubber.
- **It comes in over 320 ms and leaves over 350 ms**, along its own arm, from under the
  picture and wholly out of it. A scene's hold is never so short that it is cut off going.
- **Two things told to come in together** have one hand: it stays with what it began and
  joins the other when it is done.
- **A drawing of many short strokes** has it hurry: under 120 ms a stroke, its place is
  evened out over up to 60 ms to each side, so it is among the lines and never in two places
  in two pictures. The nib is then near the end of the line and not on it.
- In a stepped scene it moves a step at a time, with the rest, and is on the end of what
  the step shows: a step's worth is there at its turn, and the hand with it
  (`in_a_stepped_scene_the_tip_is_on_the_end_of_the_line_at_every_step`). A thing that a
  long step has whole at once is seen just drawn, the hand at the end of it.

## The time it takes

A line that draws itself can begin where the last one ended with nothing between. A hand has
to get there, so **a film with a pen is a little slower** (`scene_cues`), and its scenes'
lengths say so in the panel (`LengthFrom` › `"pen"`, when it is the hand's leaving that a
scene waits for):

| what                              | alone           | with a pen                                          |
| --------------------------------- | --------------- | --------------------------------------------------- |
| the first thing it draws          | at once         | 320 ms in, once it is there                         |
| from one drawn thing to the next  | 90 ms           | 60 to 250 ms, and never under the 90                |
| a shape                           | 450 ms          | by its size, 450 to 1,200 ms; a colour, 1.3 times   |
| a group                           | 450 ms at most  | 3,600 ms at most, the way between its strokes in it |
| a picture along its lines         | 600 to 2,400 ms | 1.5 times, the way between its lines in it          |
| a scribble, a scratch, an uncover |                 | 2, 1.6 and 2 times                                  |

**A pause before a piece** ([`pieces.md`](pieces.md)) is counted from when the one before
has arrived, and the hand goes across during it: the next begins at whichever is later, the
end of the pause or the hand's coming there, and never at the two added up.

Speed still does what it says to each. A scene with a typed hold lasts that much longer; one
that goes by its voice or its words holds that much less.

Two things are drawn in another order (`Cue::by_pen`): an outline goes round once and then
again, where rough draws each side twice before the next (`reveal.rs` › `pen_outline`), and
a shape's colour waits for its line to be done (`PEN_FILL_FROM`).

## What it looks like

**Drawn here, in the app's own line** (decision D5): `render/hand_art.rs` is a list of
freehand strokes, painted by the painter every stroke on the board goes through. No
photograph, and nobody else's picture. One right hand is drawn for each of the two things it
holds; a left one is its mirror. The hand is the paper's white with the ink round it, so it
is nobody's in particular; on a dark sheet it is a dark one with light ink.

- **How large** is a share of the scene as it fills the picture (`hand_scale`): the marker
  is a little under a third of the scene's shorter side. So it is the same size at any zoom
  and at any depth, the same share of a phone and of a film, and on a phone held upright it
  is a hand for the strip the scene is and not for the screen. A scene played where it lies
  on the board, smaller than the screen, has a hand for the size it is seen at.
- **How it is turned**: about its tip, so that its arm comes from an elbow that stays where
  it is under the picture (`placed_hand`), up to 17 degrees to either side. The arm
  is drawn long enough to run off the picture from any corner of it.
- It suits the paper the film is on, not the board's theme.
- It is painted over everything, as a hand is over the paper, and over the bars of a film
  whose scene is of another shape (`PaintView::film_bars`): its arm runs to the edge of the
  picture and not of the scene. That moving alone paints none
  of the board again (`reveal_revision` stays put).

## Known limits

- **A right hand covers what is below and to the right of its tip**, and a left one what is
  below and to the left. So a left hand writing hides its last few letters until it moves on,
  as a left hand does.
- **On a busy picture it leaps.** A hundred lines in three seconds are thirty places a
  second, and twenty-five lines already cross half the scene between two of them. Slow, or
  fewer lines, reads better. How long a picture may take with a hand (3.6 s) is the number
  that decides it.
- **Over a picture's colours the marker is black.** A plan holds where the picture's marks
  are and not what colour they are, so the ink on the nib is the plain one; on drawn lines,
  shapes and text it is the thing's own.
- **A letter is not written, it appears**: the pen is under it as it does. Letters with
  strokes of their own are a later thing (roadmap W2-05).
- **A text that runs right to left** is followed as if it ran left to right.
- **A line that has begun to bend while it is still being drawn** is followed where it was
  drawn; one carried by what it is pinned to is followed where it is.
- One hand for the film, one look of it, no skin tones and no second pen.
- In the SVG file the hand's place is written every 20 ms, and between two of those
  wherever a straight line would leave the way by more than half a pixel: a corner is gone
  right into (`scene_svg.rs` › `hand_moments`).

## Tests

- `engine/…/tests/ci_hand.rs` — the tip on a turned stroke, round a shape, along a text and
  inside a colour; coming in, leaving, crossing, a long wait; a group's strokes and a hurried
  drawing without a leap; two things at once; what has no hand; the rubber on an uncover's
  edge and over a group; the size at any zoom, depth and shape of screen; the nib on
  the letters of a title however it is set, in the round end of an even line, on a dot, a
  short dash and a closed loop; a pause and the way across; a film's bars and its paper; the arm off the
  picture from every corner in three shapes of it; wholly out at both ends; the choice as one
  step, read for a scene added later; a picture's lines and the pause between them; the file.
- `e2e/hand.spec.ts` — read off the canvas: the ink's end and the arm under it, nothing at
  rest and nothing after; the same size at 100 times the zoom; the row; the SVG file; a GIF
  exported from the panel, picture by picture.
- `e2e/drawItIn.spec.ts` — the hand over a picture part drawn, on the board, in the SVG file
  and in the WebM, everything pressed and nothing called.
- `e2e/mobile.spec.ts`, `e2e/tablet.spec.ts` — the row by a tap.
- `packages/contract/tests/element.test.ts`, `apps/web/…/inspector.test.ts`,
  `animateWords.test.ts` — the field, the choices, and the words in both languages.
