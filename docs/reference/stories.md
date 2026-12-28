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

Seven scenes on one sheet, about two minutes. The first scene is the whole sheet — a title
and the route — each country is a scene somewhere on it that the camera flies into, and the
last pulls back to show every stop drawn. Scenes not reached yet are blank paper while it
plays, which is what makes the overview work.

**The look** is a felt-tip drawing made in front of you, after the French children's series
_1 jour, 1 question_: white paper, a black line that wobbles a little, flat marker colours
laid under the line, simple characters on a ground line, a lot of empty space. The
characters and every drawing are this project's own.

**The cover.** A board opens on its top-left corner at 100%, and a sheet made to be seen
whole is a corner of blank paper there. So the sheet is 3,000 units to the right, and where
the board opens there is a cover in no scene: the title, the two travellers, and how to play
it. The gap is wider than the margin any screen leaves beside a sheet it fits, so the cover
is never in the film.

## It is drawn by a script

`e2e/stories/worldTour/`:

| file       | what                                                                                                                                                                                                                                                                        |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pen.ts`   | a pen and markers: `line`, `shape` (a closed stroke, coloured in), `wash` (a colour with no edge), `round`, `dot`, `write`, `say` (a speech bubble sized for its words), `route`. A curve through a few places with a seeded wobble, so the same script is the same drawing |
| `cast.ts`  | Mia and Pip, drawn what-is-behind first. Part by part the first time they are met, all at once afterwards                                                                                                                                                                   |
| `story.ts` | the sheet, the seven scenes, the words                                                                                                                                                                                                                                      |

The order things are drawn in the script is the order they are drawn in on screen. The
templates (`docs/reference/templates.md`) are built by a story spec through the toolbar;
three hundred freehand strokes are not something a spec draws with a mouse, so this one
differs, and says so: the script's elements are loaded through the app's own load path,
laid out by the engine, and what the engine exports for that board is the story's file.
`e2e/stories/worldTour.spec.ts` holds what a script cannot be trusted with: the scenes in
order, every coloured stroke a closed loop, a played overview with no stop drawn on it yet,
and **the file in the repository being the one the script makes today**.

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

- **No voice.** The series is narrated; here the words are written in bubbles. A voice is
  recorded over a play with the recorder's microphone.
- **Nothing moves once drawn**, and no hand holds the pen.
- **One story.** The collection is a list of one.
