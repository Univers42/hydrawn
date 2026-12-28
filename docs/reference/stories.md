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
  bundle: `worldTour.osidraw.json` is a third of a megabyte of freehand points, loaded by
  `import()` on the click. Until then the gallery has its name and its picture
  (`static/stories/<id>.png`).
- **The file is read before the board is made**, so a story that cannot be loaded leaves no
  empty board behind (`open.test.ts`).
- It works in every build through the board store: the public build's is this browser's
  IndexedDB, so nothing leaves the page.

## The story: "Mia & Pip go around the world"

Seven scenes on one sheet, a little under a minute: the scenes are 46 seconds by the
engine's own plan (`scenePlan()`), and the player took 54 with the camera's six flights,
timed in the browser the specs run in. The first scene is the whole sheet — a title and the
route — each country is a scene somewhere on it that the camera flies into, and the last
pulls back to show every stop drawn. Scenes not reached yet are blank paper while it plays,
which is what makes the overview work.

### What the episode does

The story was first cut by guess — full-page decors, sentences typed in bubbles, every
stroke in its turn — and ran two minutes, slow. So one episode of the series
("Comment on fait une carte de géographie ?", 102 s, from the producer's own site) was
taken apart at five frames a second, in a scratch folder and nowhere else, and this is
what it does:

|                         | the episode                                   | the story as first cut      | now                                                      |
| ----------------------- | --------------------------------------------- | --------------------------- | -------------------------------------------------------- |
| a scene                 | about 14, of 4 to 8 s each                    | 7, of 18 to 25 s            | 7: five of 6 to 9 s, between a 3 s opening and a 5 s end |
| building it             | 1 to 2 s                                      | 15 to 20 s                  | 4 to 6 s for those five; 2 s and 1 s for the two ends    |
| holding it              | 3 to 6 s, the voice over it                   | 2.6 s                       | 2.4 s                                                    |
| one drawing arrives in  | 0.2 to 0.5 s, line and colour together        | up to 6 s, stroke by stroke | 0.45 s, as one group                                     |
| a held scene            | alive: something in it moves                  | still                       | alive: what is in it moves, in loops                     |
| the drawing on the page | a vignette a third of the frame, on white     | the whole frame             | two thirds of the page, on white                         |
| what is written         | a keyword in red capitals, a word in a bubble | whole sentences             | a keyword, a word or two                                 |
| between scenes          | a cut to a clean page                         | a flight                    | a flight (the sheet is the point here)                   |

Three things followed in the app, not only in this story: the engine's default pace is
the episode's, a group is one entrance, and a wash is laid in from the first moment
(`docs/reference/playback.md` › "The pace"). The pen (`pen.ts`) has `tag`, the keyword on
a stroke of highlighter, and a vignette scale.

### What moves

In the episode a held scene is alive, and the first cut of this one was a row of stills. So
what is drawn here moves once it is drawn (`docs/reference/motion.md`) — a word on the
element, worked out by the engine:

| who                    | what it does                                                                              |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| Pip                    | bobs as one bird; a wing that is up flaps on the body that bobs; in Brazil it dances      |
| Mia                    | the arm she waves with swings from the shoulder; in Brazil she dances, both arms swinging |
| the sun                | pulses, disc and rays as one                                                              |
| the clouds, the petals | drift, each a little differently; the petals bob as well                                  |
| a palm                 | sways about its foot, and each leaf swings from the top of the trunk                      |
| the flag               | sways, pole and cloth as one                                                              |
| the sea                | its edge and each wave drawn on it are `wave`: a crest travels along the line             |
| the notes of music     | bob                                                                                       |

**And in Egypt the great pyramid is not drawn, it is built**: six courses of stone, the
lowest first and the cap last, each a lit block and the block of the side in shadow, in one
group that enters with Build. Twelve stones rise into place one after another in two
seconds. The smaller pyramid is dropped in, its two faces at the same moment.

What it took in the script:

- **A limb is one stroke, from the joint.** A stroke that swings turns about its first
  point, so an arm is drawn from the shoulder — and its hand is on the same stroke
  (`pen.ts` › `limb`), or the arm would swing and leave the hand in the air.
- **A hand that is waved is drawn over her hair**, and reaches past it. Raised arms used to
  end behind her bunches, which nobody noticed while they were still.
- **A leaf swings; it does not sway.** A sway turns a thing about the bottom of its own box,
  which for a leaf is nowhere near the trunk.
- **A stone is a `block`, not a `shape` with `sharp`.** See "The drawing itself" below.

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

| file       | what                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pen.ts`   | a pen and markers: `line`, `shape` (a closed stroke, coloured in), `block` (one with straight sides), `limb` (an arm and its hand), `wash` (a colour with no edge), `round`, `dot`, `write`, `say` (a speech bubble sized for its words), `route`. A curve through a few places with a seeded wobble, so the same script is the same drawing. `motion` on a stroke is how it moves by itself; on a `together`, how the whole group moves as one |
| `cast.ts`  | Mia and Pip, drawn what-is-behind first, and what each of them does once drawn                                                                                                                                                                                                                                                                                                                                                                  |
| `story.ts` | the sheet, the seven scenes, the words, and what moves in each                                                                                                                                                                                                                                                                                                                                                                                  |

The order things are drawn in the script is the order they are drawn in on screen. The
templates (`docs/reference/templates.md`) are built by a story spec through the toolbar;
three hundred freehand strokes are not something a spec draws with a mouse, so this one
differs, and says so: the script's elements are loaded through the app's own load path,
laid out by the engine, and what the engine exports for that board is the story's file.
`e2e/stories/worldTour.spec.ts` holds what a script cannot be trusted with: the scenes in
order, nothing outside a scene told to move, every coloured stroke a closed loop, a group's
motion the same on every member of it, a held Brazil that is another picture a quarter of a
second later, a pyramid whose first stone is laid before its cap, a played overview with no
stop drawn on it yet, and **the file in the repository being the one the script makes
today**.

Regenerate the file and its picture after changing the script:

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
  from, its scenes numbered on the path, something in it entering its own way, a picture
  under `static/stories/`.
- `stories/open.test.ts` — a new board named after it, no other touched, a fresh copy each
  time, nothing made when it cannot be loaded.
- `e2e/public/stories.spec.ts` — in the public build: a drawing called "hello" is made,
  the story is opened from the collection, it lands on a new drawing with the seven scenes,
  and the gallery then has both with "hello" as empty as it was.
- `e2e/stories/worldTour.spec.ts` — above.

## Not there, against the reference

Compared frame for frame (the sheets are made the same way: eight seconds at five frames
a second), what is still theirs and not ours:

- **No voice.** The series is narrated, and its long holds are the voice's; here the words
  are written. A voice is recorded over a play with the recorder's microphone.
- **It moves, but it does not act.** A held scene is alive now, and every motion in it is a
  loop: the bird bobs the same bob until the camera leaves. In the episode a thing happens
  once and means something — a line of sight sweeps from an eye to a summit, water glints
  where it is being looked at. Nothing here is aimed, and nothing happens only once.
- **A figure moves stiffly.** She hops and leans as one piece with two arms that swing; her
  legs never step and her face never changes. Theirs change pose, which here is a flipbook.
- **The clock starts again in every scene** and stops for the flight between two
  (`docs/reference/motion.md` › "Known limits"). Inside a scene nothing jumps: a thing
  takes its motion up over 400 ms from where it was drawn.
- **Line, then colour.** Theirs arrive together; here a member's line is traced and its
  colour laid in after it, inside the same half second.
- **A scene is built from eleven drawings, theirs from three or four**, so ours still
  takes three times as long to build: four to six seconds against one or two. The pyramid
  alone is two.
- **The drawing itself.** Theirs is an illustrator's; ours is a script's circles and
  polygons with a wobble. A straight side used to be drawn badly — a brick came out a
  cushion with black in its corners — and the engine now keeps a corner where two straight
  runs meet (`docs/reference/playback.md` › "A freehand line keeps its corners"), so the
  house, the suitcase and the gate have theirs. The pyramids and the flag are still
  `block`s, whose sides bow by a hair: that was the way round it, and is no longer needed.
  What is left is the pen's own: a loop is closed by putting its last sample on its
  first, which leaves a small kink one sample before the corner it began at.
- **One story.** The collection is a list of one.
