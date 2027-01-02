# Stories

`CLAUDE.md` points here. A story is a board that plays: scenes on a sheet, each drawn in
front of you when Play is pressed (`docs/reference/playback.md`). The gallery has a
**Stories** collection of ready-made ones.

## The collection

Under "Your Boards" in the gallery, a section of its own (`gallery/Gallery.svelte`,
`stories/index.ts`). Each card is a story's picture, name, one line and length.

- **Opening one makes a new drawing of its own**, named after the story, and goes there
  (`stories/open.ts` › `openStory`). Never into a drawing that exists: a story is a few
  hundred elements, and nobody wants to find one in their own board. Opening it again is
  another fresh copy, so playing with one costs nothing.
- **It is fetched when it is opened.** A story is not in `TEMPLATES` and not in the app's
  bundle: `worldTour.osidraw.json` is four tenths of a megabyte, and `lastLight` nine, loaded by
  `import()` on the click. Until then the gallery has its name and its picture
  (`static/stories/<id>.png`). Where the file is gone from the site, in a tab left open
  across a release, that is said beside the stories with a Reload (`lib/host/feature.ts`).
- **The file is read before the board is made**, so a story that cannot be loaded leaves no
  empty board behind (`open.test.ts`).
- It works in every build through the board store: the public build's is this browser's
  IndexedDB, so nothing leaves the page.

## "The last light"

The second story is an anime short: eight shots, 21 seconds, cuts and no flights, every shot
with a clock of its own. It is the example film of the skills library
(`docs/reference/skills.md`), drawn by `examples/lighthouse/film.mjs` there, and the file here
is what that script wrote with its coordinates rounded to a tenth. Change it there, and copy it
over again. It obeys the same rules as the other (`stories/index.test.ts`): nothing in it that
the panel's rows could not have written.

## The story: "Mia & Pip go around the world"

Seven scenes on one sheet, a little under a minute: the scenes are 46.4 seconds by the
engine's own plan (`scenePlan()`), and the camera's six flights come on top — 8.3 more when
the player was timed in the browser the specs run in. The first scene is the whole sheet — a title and the
route — each country is a scene somewhere on it that the camera flies into, and the last
pulls back to show every stop drawn. Scenes not reached yet are blank paper while it plays,
which is what makes the overview work.

### What the episode does

The story was first cut by guess — full-page decors, sentences typed in bubbles, every
stroke in its turn — and ran two minutes, slow. So one episode of the series
("Comment on fait une carte de géographie ?", 102 s, from the producer's own site) was
taken apart at five frames a second, in a scratch folder and nowhere else, and this is
what it does:

|                         | the episode                                   | the story as first cut      | now                                                        |
| ----------------------- | --------------------------------------------- | --------------------------- | ---------------------------------------------------------- |
| a scene                 | about 14, of 4 to 8 s each                    | 7, of 18 to 25 s            | 7: five of 6 to 9 s, between a 3.5 s opening and a 5 s end |
| building it             | 1 to 2 s                                      | 15 to 20 s                  | 4 to 6 s for those five; 2.3 s and 1 s for the two ends    |
| holding it              | 3 to 6 s, the voice over it                   | 2.6 s                       | 2.4 s                                                      |
| one drawing arrives in  | 0.2 to 0.5 s, line and colour together        | up to 6 s, stroke by stroke | 0.45 s, as one group                                       |
| a held scene            | alive: something in it moves                  | still                       | alive: loops, and things that happen once and stay         |
| a figure                | a new drawing for each pose                   | one stiff piece             | jointed: parts pinned to parts, a mouth, eyes that blink   |
| getting somewhere       | a cut: she is there in the next drawing       | nobody goes anywhere        | once, she walks: to her mark in Japan, and stops there     |
| the drawing on the page | a vignette a third of the frame, on white     | the whole frame             | two thirds of the page, on white                           |
| what is written         | a keyword in red capitals, a word in a bubble | whole sentences             | a keyword, a word or two                                   |
| between scenes          | a cut to a clean page                         | a flight                    | a flight (the sheet is the point here)                     |

Three things followed in the app, not only in this story: the engine's default pace is
the episode's, a group is one entrance, and a wash is laid in from the first moment
(`docs/reference/playback.md` › "The pace"). The pen (`pen.ts`) has `tag`, the keyword on
a stroke of highlighter, and a vignette scale.

### What moves

In the episode a held scene is alive, and the first cut of this one was a row of stills. So
what is drawn here moves once it is drawn (`docs/reference/motion.md`) — a word on the
element, worked out by the engine:

| who                    | what it keeps doing                                                                                |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| Pip                    | bobs as one bird; a wing that is up flaps on the body that bobs; in Brazil it dances               |
| Mia                    | at home the hand she has raised waves, from the elbow; in Brazil she dances                        |
| their legs, in Brazil  | step on opposite beats: the same swing, one leg half a cycle on (`offset`), each one stiff piece   |
|                        | from its hip (`stiff`)                                                                             |
| Mia's legs, in Japan   | take big steps while she walks to her mark, and stand when she is there (`going`); she bounces a   |
|                        | little as she goes, and not once she has stopped                                                   |
| their eyes             | blink — hers together, the bird's at another moment                                                |
| their mouths           | talk while their bubble is written and for a while after, then shut                                |
| bunches, tail, tuft    | trail a moment behind the head or the body that carries them                                       |
| the sun                | pulses, disc and rays as one                                                                       |
| the clouds, the petals | drift, each a little differently; the petals bob as well. The clouds of France are still drifting  |
|                        | when "The end" shows the whole sheet: one clock runs the whole show (`docs/reference/playback.md`) |
| a palm                 | sways about its foot, and each leaf swings from the top of the trunk                               |
| the flag               | sways, pole and cloth as one                                                                       |
| the sea                | its edge and each wave drawn on it are `wave`: a crest travels along the line                      |
| the notes of music     | bob                                                                                                |

**And in Egypt the great pyramid is not drawn, it is built**: six courses of stone, the
lowest first and the cap last, each a lit block and the block of the side in shadow, in one
group that enters with Build. Twelve stones rise into place one after another in two
seconds. The smaller pyramid is dropped in, its two faces at the same moment. And in France
the line that says how tall the tower is is **scratched** out from under a scribble.

**The five names over the stops are told off**: "1. Home", "2. France"… are one group that
enters **In pieces**, slowly, so one is simply there every 162 ms in the order of the way
round (`playback.md` › "Cut in, in pieces, uncovered"). They used to pop onto the sheet all
at once, which said nothing about an order. It is the one thing here that is cut in; the
rest is drawn, as the series is.

**No hand draws it, and no scene is in steps.** What draws a film is the film's and not one
scene's (`hand.md` › "The choice"), so it is all seven or none; and a film with a hand is
slower by the hand's way from thing to thing, while what happens here once — the head that
lands on the cap, the bow — is counted in milliseconds from when a thing arrived. A step
would bring everything in a scene onto the beat but not the loops and the acts, which this
story is made of.

### What happens once

A loop is not a story. So the two of them are **rigged** (`docs/reference/rig.md`) — every
part that turns has a joint and is pinned there to the part that carries it — and each
scene has something that happens once, at its moment, and stays:

| where  | what                                                                                                                                    |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Home   | Mia raises her arm to wave as she speaks, and it stays up: an act on her upper arm and one on her forearm                               |
| France | she points at the top of the tower: the two turns are the engine's own "Reach for…" at that place                                       |
| Egypt  | Pip is there first. Its head goes down to the first stone, comes up with the courses, and lands on the cap as the cap does, in a bounce |
| Egypt  | "Wow!": Mia throws both arms up, past where they end                                                                                    |
| Japan  | she **walks** in through the gate to her mark before she speaks — one act on her skirt, and all of her is pinned to it                  |
| Japan  | she bows — one act on her body, and her head, arms, backpack and face go with it, pinned — and comes back                               |
| Brazil | she throws her arms up before she dances                                                                                                |
| all    | a nod of Pip's head for each chirp; a shut mouth, then an open one that talks, then the shut one again                                  |

What it took in the script (`cast.ts`), each learnt by looking at the frames:

- **A figure is parts pinned to parts, and nothing but the panel's own fields.** Mia: her
  skirt carries her legs (at the hips, a shoe on each ankle) and her body (at the waist);
  her body carries her backpack, her upper arms (at the shoulders) and her head (at the
  neck); an upper arm carries its forearm and hand (at the elbow); her head carries her
  bunches, her hair and her face. Pip: its body carries its legs, tail, wing and head; its
  head carries the tuft, the eye and the beak.
- **An arm is two strokes**, the upper arm and the forearm with its hand — what a stroke
  cut at the elbow is. It was one stroke while the only way to move it was to bend it.
- **Her dress is a skirt and a body over it**, so a bow turns her from the waist and her
  legs stay on the ground. One dress pinned to nothing took the legs up with it.
- **An arm is drawn down, and raised by an act.** An act is from as drawn, so a pose that
  is drawn is a pose nobody can come from. Which means the board at rest shows everybody
  with their arms down — so the story's card is a moment of France **played**, and on the
  cover, where nothing moves, the arm that waves is drawn waving.
- **An act is on one thing, and the rest are pinned.** Every stroke of a drawing arrives a
  few milliseconds after the one before and counts its acts from its own arrival: the same
  act on five parts of a head shears the face. (Only a **whole** group given the very
  same acts does them as one — `docs/reference/rig.md` › "A whole group" — and a head is
  five parts of a figure, not a group of its own.)
- **A turn is clockwise, and `facing` mirrors the drawing but not the angle.** Every turn
  is said for a figure facing right and multiplied by which way it faces — and again by
  −1 for the arm on her other side.
- **Pip is drawn before the pyramid**, on the smaller one, which is dropped in first. An
  act cannot happen before the thing has arrived, so a head that follows a pyramid up has
  to be there before the first stone.
- **A mouth is two drawings**, a shut one and an open one over it, each hidden in its turn
  (`seen`). The shut one comes back 60 ms before the open one goes, since the two arrive a
  moment apart. And a beak that opens is **one** stroke: two halves opened one after the
  other, a red flash first.
- **Whoever speaks is followed by their bubble.** The mouth opens 100 ms after its owner
  arrived, which is when the bubble starts — and the spec reads both off the canvas.
- **A group that dances still turns about where it stands.** A joint on every leg used to
  make the whole figure pivot about a hip; a group has a joint only when all of it was
  given the same one.
- **A walk is one act, and she is drawn where she sets off from** (`cast.ts` › `walks`,
  `story.ts` › `STROLL`). The act is on her skirt, which carries the rest of her, and its
  `dx` is what "Move it to…" and a click on her mark write; the spec asks the engine for
  it again. Her legs are the ready-made **Walks** and **Walks, other leg** with Amount at Big,
  and her skirt has a small bob that is "Only while it is going somewhere" too. Nothing
  tells a leg when: it is pinned to the skirt, and it is the skirt that goes
  (`docs/reference/motion.md` › "Only while it is going somewhere").
- **She is drawn early, so that she can walk while the rest arrives.** Under the gate,
  straight after it, before the blossom and the two keywords: those take 1.3 s, which is
  her walk. Drawn last, as she was, her bubble would have started with her first step.
  So her mouth and her bow, which count from when she arrived, are told that much later
  (`STROLL.says`) — read off the canvas, as Egypt's two times are.
- **She sets off when the last of her is drawn, not when her skirt is.** An act counts
  from when its own thing arrived, and her skirt is the sixth of her twenty-one strokes:
  an act at 0 walked a skirt and two legs out from under a head that was still being
  drawn. Hers is at 350 ms.
- **A leg is one stiff stroke, and has no knee.** Decided on sheets at 80 ms. Stiff, a leg
  is a straight line from the hip that scissors with the other, which is how a figure of
  this kind walks and dances. A knee was tried — a thigh and a shin pinned to it,
  trailing a little or a lot, with and without a swing of its own — and reads worse
  twice over: each stroke of the pen thins to a point at both its ends, so a leg of two
  has a nick at the knee even standing still (the engine's own cut does not, but a script
  has no cut: `docs/reference/rig.md` › "A cut does not show"); and what trails bends
  forwards as readily as back, so a dancing knee folds the wrong way half the time.
- **A leaf swings; it does not sway.** A sway turns a thing about the bottom of its own box,
  which for a leaf is nowhere near the trunk.
- **A patch of colour has soft corners** (`pen.ts` › `patch`): a keyword's highlighter and
  the ground are drawn through places close enough together that there is no corner to
  keep. With four corners they had become crisp rectangles when the engine learnt to keep
  a corner. A stone is still a `block`. See "The drawing itself" below.

**The look** is a felt-tip drawing made in front of you, after the French children's series
_1 jour, 1 question_: white paper, a black line that wobbles a little, flat marker colours
laid under the line, simple characters on a ground line, a lot of empty space. The
characters and every drawing are this project's own.

**The cover.** A board opens on its top-left corner at 100%, and a sheet made to be seen
whole is a corner of blank paper there. So the sheet is 3,000 units to the right, and where
the board opens there is a cover in no scene: the title, the two travellers, and how to play
it. The gap is wider than the margin any screen leaves beside a sheet it fits, so the cover
is never in the film. The two on it stand still: only what is in a scene moves, so the pen
writes no motion for what is in none (`pen.ts` › `moves`) — a bob there would be a word
the panel shows and nothing ever plays.

## It is drawn by a script

`e2e/stories/worldTour/`:

| file       | what                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pen.ts`   | a pen and markers: `line`, `shape` (a closed stroke, coloured in), `block` (one with straight sides), `limb` (a forearm and its hand), `wash` (a colour with no edge), `patch` (one with soft corners), `round`, `dot`, `write`, `say` (a speech bubble sized for its words), `route`. A curve through a few places with a seeded wobble, so the same script is the same drawing. `motion` on a stroke is how it moves by itself — `stiff` and `going` are two words of it — and on a `together`, how the whole group moves as one. And what the panel's Animate section writes, no more: `joint(element, at, to, loose)` — a place in the scene, as a click is — and `acts(element, acts, every)` |
| `cast.ts`  | Mia and Pip, drawn what-is-behind first and pinned part to part, and what each can do: `walks`, `waves`, `points`, `cheers`, `bows`, `speaks`, `nods`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `story.ts` | the sheet, the seven scenes, the words, what moves in each, and when each thing happens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

The order things are drawn in the script is the order they are drawn in on screen. Three
hundred freehand strokes are not something a spec draws with a mouse, so, as for the templates
(`docs/reference/templates.md`), no gesture is made: the script's elements are loaded through
the app's own load path, laid out by the engine, and what the engine exports for that board is the story's file.
`e2e/stories/worldTour.spec.ts` holds what a script cannot be trusted with: the scenes in
order, nothing outside a scene told to move or given a joint, every coloured stroke a closed
loop, a group's motion the same on every member of it, a held Brazil that is another picture
a quarter of a second later, a pyramid whose first stone is laid before its cap, the five
names whole one after another and in order, a played
overview with no stop drawn on it yet, and **the file in the repository being the one the
script makes today**.

And of the rig, on the canvas, in a second test:

- **the file has all of it and nothing the contract strips** — every element through
  `drawElementSchema` unchanged, and the joints, pins, acts, mouths, eyes, off-beat legs and
  the one scratch counted;
- **a pinned part follows**: at rest Mia's hand is by her side; played, it is up beside her
  head, and nothing told the hand where the elbow went but the pin;
- **an act is held**: a minute later it is still up, and from the next scene too;
- **a mouth talks while its bubble is written**: shut a quarter of a second before the
  bubble's round begins, open in most of the moments after, opening and shutting, and shut
  by the end of the hold — for Mia at home, and for Pip in Egypt, who speaks four seconds
  after it arrived;
- **eyes blink** on the show's clock;
- **the arm that points, points**: the engine's "Reach for…" at the top of the tower
  answers the two turns the script has, within half a degree;
- **the clouds of France still drift during "The end"**, on the show's clock.

Each was shown red by a script that does it wrong — a forearm pinned to her body, a wave
that starts over, an arm that comes down half a minute on, a mouth that opens late, one
that hardly moves, eyes half a cycle away, two turns that are not the engine's, a beak that
talks a second early, clouds that do not drift — and a pointing that begins after the
scene's hold, which the engine's two numbers cannot see and her hand on the canvas does.

And of the walk, in a third:

- **the file says it as the panel does**: Walks and Walks, other leg with Amount at Big on
  her legs, a small bob that goes only while she does on her skirt, and one act on the
  skirt;
- **that act is the engine's**: "Move it to…" at her mark (`moveActTo`) writes the story's
  `dx` to within the wobble of a skirt drawn by hand, and no `dy`;
- **her feet step while she travels**: the strip of ground her shoes cross, every 40 ms —
  together where she is drawn, apart and together twice or more on the way, one way only,
  for about as long as the act takes;
- **and stop when she does**: from the moment her shoes are on her mark they are as wide
  apart as they were drawn, to the end of the scene;
- **before she speaks**: no line of her bubble as she arrives, and her mouth shut; then
  the bubble, and her mouth open as it begins;
- **she stands as one drawn there stands**: the same story with her drawn on her mark and
  no act, in a second page, at the same three moments — a second after she arrived, a
  quarter of a bob on, and the end of the scene. Of 334,080 pixels none differs, bow and
  blossom included, with the camera landed and with it only just moved.

Shown red by a script whose legs are not `going`, whose bounce is not, whose act misses
her mark by thirty, whose walk takes a second too long, who speaks as she sets off, and
whose legs bend — and, where the script is right and the canvas is not, by an engine
that is always going (she is never seen standing where she sets off from), by one that
asks what is on screen of where a thing was **drawn** (27,151 pixels of her are missing:
her legs, an arm, half her face) and by a painter that does the same while the camera
moves.

**Nothing the panel cannot write.** Every entrance, side, order and speed, a stay, a scene's
step, its entrance and what draws the film are one the rows offer or a number their fields
take (`noRowWrites`). Some values of a rig are picked and not typed: a
motion off the first beat is on the other one (`offset` 0.5); a pinned thing trails not
at all, a little (120 ms) or a lot (260 ms); a line bends along its length or not at all
(`stiff`, said or left out); and a motion runs all the while or only while its thing is
going somewhere (`going`, said or left out). The script uses those — Pip's eyes blink on
the other beat, hair, tails and tufts trail a little, six legs are stiff and Mia's in
Japan are going — and `apps/web/src/lib/stories/index.test.ts` holds every story to the
rows' own constants: neither word is ever a "no", what is told not to bend is a thing's
own swing or flap, and what waits to be going is on a thing an act does take somewhere
— itself, what it is pinned to, or one of its group. Anywhere else the box would be
ticked and nothing would ever move.

Regenerate the file and its picture after changing the script. The picture is France as it
is **played**, 1.2 s into its hold:

```sh
docker run --rm --ipc=host -e CI= -e GENERATE_TEMPLATES=1 -e HOME=/tmp \
  -v "$PWD":/app -w /app mcr.microsoft.com/playwright:v1.63.0-noble \
  node node_modules/@playwright/test/cli.js test e2e/stories/worldTour.spec.ts \
  --trace=off --reporter=line
```

`.prettierignore` excludes `apps/web/src/lib/stories/*.osidraw.json`: it is one line on
purpose.

## Making another

Write `e2e/stories/<name>/story.ts` on the same pen, add a spec like `worldTour.spec.ts`,
and add the story to `STORIES`. Or have an AI draw one: a closed `freedraw` with a
`backgroundColor` is coloured in, and the AI guide says so (`static/ai-guide.md`).

## Tests

- `stories/index.test.ts` — each story is a valid `.osidraw` that the schema strips nothing
  from, its scenes numbered on the path, something in it entering its own way, no value a
  row of the panel cannot write, a picture under `static/stories/`.
- `stories/open.test.ts` — a new board named after it, no other touched, a fresh copy each
  time, nothing made when it cannot be loaded.
- `e2e/public/stories.spec.ts` — in the public build: a drawing called "hello" is made,
  the story is opened from the collection, it lands on a new drawing with the seven scenes,
  and the gallery then has both with "hello" as empty as it was.
- `e2e/stories/worldTour.spec.ts` — above.
- `e2e/stories/cutOut.spec.ts` — not a story of the collection: a neutral drawing of the
  project's own, a house on a hill in seventeen flat pieces and a title of two lines
  (`e2e/stories/cutOut/drawing.ts`), that opens with nothing animated and is made a
  cut-out film through the panel alone (`playback.md` › "Tests"). It is the drawing a
  finished cut-out example can grow from.

## Not there, against the reference

Compared frame for frame (the sheets are made the same way: a scene every 200 ms, and what
happens once every 80), what is still theirs and not ours:

- **No voice.** The series is narrated, and its long holds are the voice's; here the words
  are written. A voice is recorded over a play with the recorder's microphone.
- **Things happen once now, and nothing answers anything.** An arm rises, a head follows a
  pyramid up, she bows. But each is a time counted by hand from when its owner arrived:
  the bird's head lands on the cap because 1,740 ms was read off the timeline, not because
  it is looking at it. In the episode a line of sight sweeps from an eye to a summit and
  water glints where it is being looked at. Only the arm that points is aimed, and that
  once, when the script was written.
- **A figure is jointed, and still drawn from the front.** A bow is a turn of her body, and
  from the front a turn is a lean to one side: it reads as a bow only because she comes
  back. Their figures are redrawn in profile for it. Her dress has a waist now because that
  is where she bends.
- **She walks once, and her feet slide.** A leg is one stiff stroke now, and she walks to
  her mark in Japan and stops. But a step does not know the ground: an act eases in and
  out and her stride is the same all the way, so at her quickest a foot that is down
  slips back, and at her first and last step it reaches further than she has gone.
  Theirs plant a foot and bring the body over it.
- **A leg has no knee.** One stroke from hip to shoe: she walks and dances on stilts
  ("What it took", above).
- **Nobody walks in from off the page.** She is drawn where she sets off from, in front
  of you, and then goes. A figure drawn outside its scene is in no scene.
- **Under the dark theme her walk is a pair of shoes sliding.** The story's line work is
  one ink, `#1e1e1e` (`pen.ts` › `INK`) — the light theme's — and the app shows a board's
  stored colours as they are under either theme, so on the dark paper her legs, Pip's and
  every outline are dark on dark. It was so before she walked; it shows now because her
  walk is told by her legs alone. The engine can draw one ink under both themes (`oneInk`,
  `docs/reference/theme.md`), and that is a choice for every board the app opens, not for
  this one: left to the owner (`rig.md` › "Open questions").
- **A mouth that talks is drawn open and shut by the motion**, so between two bursts of
  syllables it is held wide open, not shut. Shut is another drawing, swapped in when the
  speaking is over. At rest — the board as it opens — both are there, the open one on top,
  and every arm is down: the drawing is the start of the story, not a picture of it.
- **Pip looks where its head is turned and no further.** Its eye does not move in its
  head, and a head cannot turn round: in Egypt it faces the pyramid from the start.
- **Line, then colour.** Theirs arrive together; here a member's line is traced and its
  colour laid in after it, inside the same half second. That is this story's choice now
  and no longer the app's limit: a thing cut in, or brought in in pieces, arrives whole,
  line and colour at once (`docs/reference/playback.md` › "Cut in, bit by bit, uncovered").
  The story is still told drawn in, as the series it is modelled on is.
- **A scene is built from about ten drawings, theirs from three or four**, so ours still
  takes three times as long to build: four to six seconds against one or two. The pyramid
  alone is two.
- **The drawing itself.** Theirs is an illustrator's; ours is a script's circles and
  polygons with a wobble. A straight side used to be drawn badly — a brick came out a
  cushion with black in its corners — and the engine now keeps a corner where two straight
  runs meet (`docs/reference/playback.md` › "A freehand line keeps its corners"), so the
  house, the suitcase and the gate have theirs; what was soft by that accident — a
  keyword's highlighter, the ground — is now drawn soft (`patch`). The pyramids and the
  flag are still `block`s, whose sides bow by a hair: that was the way round it, and is no
  longer needed. What is left is the pen's own: a loop is closed by putting its last
  sample on its first, which leaves a small kink one sample before the corner it began at.
- **One story.** The collection is a list of one.
