# Templates

Boards worth opening, looked through in a gallery: **Templates…** in the main menu, Find a
command, **Start from a template** on an empty board, or the row of them in the Board panel's
**Library**. This page says how one is made, what is guaranteed about it, how to add one, and
what the window does.

## Where things are

| File                                                     | Holds                                                                      |
| -------------------------------------------------------- | -------------------------------------------------------------------------- |
| `apps/web/src/lib/templates/boards.json`                 | each template's name, category, description and search words               |
| `apps/web/src/lib/templates/index.ts`                    | the categories, and the templates made of that file and of the scenes      |
| `apps/web/src/lib/templates/<id>.osidraw.json`           | its scene, fetched when it is chosen                                       |
| `apps/web/static/templates/<id>.webp`, `<id>-large.webp` | its card and its large picture; `<id>-1.webp`, `-2` … with `steps`         |
| `apps/web/src/lib/templates/find.ts`                     | the search, the categories present, previous and next                      |
| `apps/web/src/lib/templates/open.ts`                     | the first choice: a new drawing                                            |
| `apps/web/src/lib/draw-chrome/addInSight.ts`             | the second: into this one, in sight; a diagram's way in too                |
| `apps/web/src/lib/templates/whole.ts`                    | a new drawing seen whole when it opens                                     |
| `apps/web/src/lib/templates/darkSheet.ts`                | whether she is told that its ink is hard to read on this sheet             |
| `draw-chrome/TemplateGallery.svelte`                     | search, cards, large view. It knows no window                              |
| `draw-chrome/DrawTemplatesModal.svelte`                  | the window round it, and what the two choices do here                      |
| `draw-chrome/WelcomeTemplates.svelte`                    | the button on an empty board, shown by the hints' rule (`welcomeHints.ts`) |
| `draw-chrome/PanelLibrary.svelte`                        | the row of them in the Library, each a door to the window on that one      |
| `apps/web/src/lib/templates/first.ts`                    | which one the window opens on, when it was pressed there                   |
| `e2e/stories/boards/<id>.ts`                             | the script a template is drawn by                                          |
| `e2e/stories/boards/kit.ts`                              | what a script draws with                                                   |
| `e2e/stories/boardRules.ts`, `boards.spec.ts`            | what every board is held to, and what writes the files                     |

## How one is made

A template is **the engine's own export**, never a file written by hand. A script says what is
on the board and where, as a hand would. The engine lays it out on an empty board
(`insertPlaced`): it measures and wraps the words, routes the elbow arrows, ties the arrows
to their shapes. `boards.spec.ts` keeps what it exports. The script is test-side code and is
never shipped.

Four things are put right between the export and the file, in `boardRules.ts` › `asKept`
and `boards.spec.ts` › `laidOut`:

- **The script's own ids** go back in place of those the engine minted, so two runs give one file.
- **The slides' order** is said again, because `insertPlaced` drops it. The frames also stand
  in the file in that order: "Add to this drawing" drops the steps once more, and then the
  order in the file is all there is.
- **A note has no `created` key.** Not `null`: the export drops a `null`, and the file would
  never equal itself (`docs/reference/sticky.md`).
- **The stamps** (`version`, `versionNonce`, `updated`) are fixed.

## What is guaranteed

`boards.spec.ts` finds every script and holds each to this, all faults said at once:

- the file kept is what its script gives today, apart from the place and size of texts, which
  a browser's font rendering moves by a hair;
- the file's schema strips nothing, and the app opens it unchanged;
- every value is one the style panel offers, read from the panel's own lists. Text is 16, 20,
  28 or 36, and 64, 40 or 120 for slides and film;
- **every text is the size its script gave.** The engine makes a label that does not fit
  smaller, a point at a time down to 12, and leaves the box as it was: a check on the box
  alone would see nothing;
- no box grew to hold its words, no two texts lie on one another, every arrow holds at both
  ends unless its script says `loose`, and what is in a frame is inside it;
- at most 250 elements and 200 kB. `storyboard-six` is at both edges (249, and 199 kB): a pen
  stroke leaves a place every six units, so what is large and flat is a closed line instead.

Of `storyboard-six` it also holds that its six scenes play in order, and that each lasts as
long as is written above it: that is the time the engine takes to draw the scene, which no script
knows, and the scene's `hold`.

Each rule, and each value the panel is asked about, is shown a board that breaks it, in the
same file. `index.test.ts` holds the index,
the scripts, the scenes and the pictures to be one and the same set.

**What it does not see**: an arrow that crosses a box, an uneven gap, a sum that is wrong.
Somebody has to look at the picture. Nor does anything see that **a picture is still of its
scene**: `index.test.ts` asks only that the files are there. Draw the scene and its pictures in
one run, as below, and commit them together.

### What was given up

Until this gallery, each template was what a browser story had built through the toolbar, the
shortcuts and the palette, so it was proof that a person could make it by hand. A script does
not prove that. It was given up because it kept the boards small: every shape cost a gesture
in a test. What is left of the guarantee is that every value is one the panel offers and that
the engine opens the file unchanged. The five stories stay, as tests of the interface.

Every template has a script now, and no story writes one.

## Adding one

1. Write `e2e/stories/boards/<id>.ts`; `flow-found.ts` is the pattern, and `kit.ts` says what
   there is to draw with.
2. Draw it. With `GENERATE_TEMPLATES` set to its id, or to `1` for all of them, the spec writes
   the scene and, from that file, its pictures. A board with faults is written too, so that it
   can be looked at, and the run is red:

   ```sh
   docker run --rm --ipc=host -e CI= -e GENERATE_TEMPLATES=<id> --user "$(id -u):$(id -g)" \
     -e HOME=/tmp -v "$PWD":/app -w /app mcr.microsoft.com/playwright:v1.63.0-noble \
     node node_modules/@playwright/test/cli.js test e2e/stories/boards.spec.ts \
     --trace=off --reporter=line
   ```

3. **Open the pictures.** The card must say what kind of board it is, and every word of the
   large one must be readable. Read the description beside it: all it names is there.
4. Add its entry to `boards.json`, with the French words for what it is and what it is for, and
   those words to the table in `find.test.ts`, which refuses a board no French word finds. A word
   is found in part: write the plural, and the singular finds it too. Commit the script, the
   scene and the pictures together. Add `steps` for a board looked through frame by frame.
   `index.test.ts` has the order of the gallery written out: add it there too. A category that is
   not one of `GROUPS`, or an entry with no scene, stops the app at once and every test of the
   templates; a scene with no entry only fails `index.test.ts`, so the app opens while a board is
   being drawn.

A new category also needs its name in both languages (`draw-chrome/templateWords.ts`).

**The pictures** are webp on white: the card 640 px wide, the large one a pixel for a unit up
to 2,400 px, a frame 1,280 px wide. The run prints what each weighs, and says so when one is
over 60, 350 or 120 kB. While they are made, a point nobody sees stands above the topmost
frame: the engine frames an export by what is drawn, does not count a frame's name, and
would cut it in half (`roomForNames`).

## Using one

**The button on an empty board** comes and goes with the grey hints: away while a tool is in
hand, and for good once something is drawn or added. It is under the words in the middle, below
where a drawing is begun, and only it takes the pointer. On a board lower than 560 px
(630 on one narrower than 360) it is not there. That is the board's own box and not the window:
somebody else's page may give it a low one.

**The row in the Library** (`library.md` › "The templates in it") is a fourth door, and the
only one that opens the window on a template: the one pressed is large at once, with the keys on
it, and Escape goes to the cards before it shuts the window. "See all 14" beside it opens on
the cards. A press there adds nothing and fetches no scene, and a template never becomes an
item of the library. Opened any other way the window is on its cards, whatever was pressed
there before (`templates/first.ts`).

**Looking makes nothing.** No drawing is created and no scene is fetched until one of the two
buttons is pressed, and a large picture is asked for when its card is opened.

- **Open as a new drawing**: the file is read before the drawing is made, so one that cannot
  be fetched leaves no empty drawing behind. The new drawing has the template's name, and is
  **seen whole** the first time it opens, clear of the bars (`templates/whole.ts`): any other
  drawing opens on its top left corner at 100%. The next time it opens where it was left, as
  every drawing does (`camera.md` › "The view is kept, in this browser"). Going back
  or shutting the window while it is being made leaves it among the person's drawings, and them
  where they are.
- **Add to this drawing**: in the middle of the view, over whatever is there, as the oracle adds
  a library item (`App.tsx@1118751f:2794-2800`, `:4832-4843`); zoomed out if it is larger, one
  step of undo. What is added is selected and the style panel opens for it, so the room is
  measured once the panel is there, and clear of the zoom bar: `draw-chrome/addInSight.ts`, which
  a Mermaid diagram and a drawing by the AI go through too. It goes through `insertJson` and not
  `pasteJson`, which would put the template in place of what the person had copied.
- **Somebody who may not make a drawing** (a guest of the Docker build, whose `POST` the
  gateway answers with 403) has it added to the open one, and is told so.
- **The slides of a board made of frames** come after those the drawing has, in their own order,
  presented as well as played.
- **A scene that is gone from the site**, in a tab left open across a release, is said with a
  Reload, and the window stays (`lib/host/feature.ts`).

**The day on a note.** In a new drawing the file is loaded as it is, and its notes show no
date. Added to a drawing, they are dated today, as anything put there is. Both are meant.

**In somebody else's page** (`packages/board`) there is no `/templates/` to ask:
`templatePicturesHref` is unset, so the gallery is words alone and no picture is requested.
There is no other drawing to open either, so "Add to this drawing" is the only choice.

The keys of the window are in `docs/reference/shortcuts.md` › "The templates' window".

## Limits

- The boards are in English. Only the window's own words and the search words are in French too.
- **Under the dark theme a template's ink stays black, on a dark sheet.** The pictures are on
  white in both themes, and the boards are drawn in the light theme's ink. The app shows stored
  colours as they are, as it does for any drawing made in light and opened in dark, so titles,
  arrows and any word with no fill behind it can hardly be read. The engine's `oneInk` answers it
  (`docs/reference/theme.md`); it is a choice for every drawing the app opens, and the owner's.
  - Until then there is **a notice, not a cure**: a template opened as a new drawing or added
    under the dark theme says so over the board, for twelve seconds, with one button that switches
    to the light theme (`darkSheet.ts`). It goes at once when the sheet is no longer dark, however
    that came about, and when she begins to write on the back of a scene ([`flip.md`](flip.md)),
    but stays its time when the template is undone. While the panel is open it
    stands beside it, never over it (`draw-chrome.css` › `.image-notice.beside`): over it, its
    button took the presses meant for the chat's box. Nothing is said under the light theme, on a
    canvas colour she chose (they are all light), or where the host has one ink. The drawing
    opened again later says nothing.
  - `ownGround` in `boards.json` is for a template whose every word and line stands on a light fill;
    it brings no notice. **None of the fourteen has it.** `lesson-water` and `wireframe-tablet` look
    as if they did, but the four words explained, and the title and the three remarks, are on the
    bare sheet. `index.test.ts` works it out from each scene, by boxes, and holds the field to it.
- An arrow has one label, so the numbers at the two ends of a line in the class diagram are
  free texts, and stay behind when a class is moved.
- An arrow cannot hold on to a line or a stroke: those of the lesson's drawing are `loose`, and the
  messages of the sequence diagram hold on to the narrow bars that stand on its lifelines.
- The kit turns nothing: the notes of `retro-board` stand straight.
- **The window over an open chat does not stop it being read**, as no window does: a message that
  arrives then is not counted, and its sender is told it was seen (`PanelChat.svelte` asks whether
  the box is on screen, not whether something lies on it). With the chat shut it is counted.
- Nobody can save a template of their own. What a person draws and wants to use again goes in the
  library (`docs/reference/library.md`).

## Tests

- `templates/index.test.ts`, `find.test.ts`, `open.test.ts`, `whole.test.ts`, `darkSheet.test.ts`,
  `first.test.ts`: the set, the search, the two choices, the first look at a new drawing, when
  black ink is said, which one the window opens on.
- `e2e/stories/boards.spec.ts`: the boards, the rules, and the storyboard's scenes and lengths.
- `e2e/templates.spec.ts`: the window: requests watched, both choices, a guest, a missing file,
  the deck and the storyboard presented, the keyboard, five sizes of screen in both themes, the
  notice under the dark one.
- `e2e/templatesChat.spec.ts`: the window and the room's chat together: whose `Alt+C` is, a message
  that arrives while she looks, the notice beside the chat, a new drawing that leaves the room
  behind, a template added in front of somebody else.
- `e2e/libraryTemplates.spec.ts`: the row in the Library: fourteen by their names beside a list
  that is hers alone, a press that opens the window on that one and makes, keeps and fetches
  nothing, pictures asked for when they come on screen, a finger's size on a phone.
- `e2e/boardSwitch.spec.ts`: a drawing left for a template's is still saved into itself.
- `e2e/public/templates.spec.ts` and `packages/board/e2e/templates.spec.ts`: the public build,
  and somebody else's page.
