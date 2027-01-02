# Templates

Boards worth opening, looked through in a gallery: **Templates…** in the main menu, Find a
command, **Start from a template** on an empty board, or the row of them in the Board panel's
**Library**. This page says how one is made, what is guaranteed about it, how to add one, and
what the window does.

A template with frames added to a board with scenes forms a presentation named after the template. A numeric suffix makes the name free. The insert and the name are one undo step. See [Several presentations on one board](videos.md).

## Where things are

| File                                                     | Holds                                                                      |
| -------------------------------------------------------- | -------------------------------------------------------------------------- |
| `apps/web/src/lib/templates/boards.json`                 | each template's name, category, description and search words               |
| `apps/web/src/lib/templates/index.ts`                    | the categories, and the templates made of that file and of the scenes      |
| `apps/web/src/lib/templates/<id>.osidraw.json`           | its scene, fetched when it is chosen                                       |
| `apps/web/static/templates/<id>.webp`, `<id>-large.webp` | its card and its large picture; `<id>-1.webp`, `-2` … with `steps`         |
| `apps/web/src/lib/templates/find.ts`                     | the search, the categories present, previous and next                      |
| `apps/web/src/lib/templates/open.ts`                     | the two choices: a new drawing, or into this one, its typefaces first      |
| `apps/web/src/lib/draw-chrome/addInSight.ts`             | how it goes into this one, in sight; a diagram's way in too                |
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
- **no arrow goes through words or turns back on itself**, as the board is drawn
  (`boardRules.ts` › `arrowsAstray`);
- **its words can be written over.** Each free word is written twice as long through the engine, and
  each name that lines hold on to with 24 letters and then with 3. After it, no arrow may go
  through a word, turn back, or let go of what it holds; the word may not run over another thing,
  over a line or out of its frame (`boardRules.ts` › `otherWords`, `brokenBy`). The words with a
  width that do go over what is below them are named one by one (`boards.spec.ts` › `GOES_OVER`, and
  the limits here): another is refused, and so is one of these that no longer does;
- at most 250 elements and 200 kB. `storyboard-six` is at both edges (249, and 199 kB): a pen
  stroke leaves a place every six units, so what is large and flat is a closed line instead.

Of `storyboard-six` it also holds that its six scenes play in order, and that each lasts as
long as is written above it: that is the time the engine takes to draw the scene, which no script
knows, and the scene's `hold`.

Each rule, and each value the panel is asked about, is shown a board that breaks it, in the
same file. `index.test.ts` holds the index,
the scripts, the scenes and the pictures to be one and the same set.

**What writing over does not see**: the words in a box, which the box grows for; a number with no
letter in it (`3`, `0..*`), which is written over with another number; and what was wrong before a
word was written over, such as a line on purpose through the time that is crossed out: it says what
writing over breaks. It writes one word at a time, and repeats the board's own words, so a name of
24 very wide letters may be longer than any it tried.

**What nothing sees**: an arrow that crosses a box, an uneven gap, a sum that is wrong.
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

## Words that can be written over

Whoever opens a template writes over it, so a script says for each word what a longer one does:

- **`w`**: it goes on below, in the same column. For anything with a neighbour at its side: the key
  of a diagram, a cell of a table, a label beside a drawing. Leave a line's room under it.
- **`grows`**: it stays on one line and grows away from the side it is set to. Give it an `align`
  away from the line that comes in, and nothing to run into. A line that holds on to it is anchored
  on its edge, so that the engine leaves the same six units at any width: the anchor is kept as a
  share of the width, and one a little outside went further off as the word got longer.
- **neither**: as wide as its words, to the right. For a title with nothing beside it.

**The names of `mindmap-trip` hold 24 letters** on one line. What decides it is the one place each
twig goes through between its two ends: the engine moves only the end that is held when a word
grows, as the oracle does (`updateBoundElements`, `binding.ts@1118751f:1321-1428`: the end at
`:1403`, and the places between only when both ends are on one thing, `:1415-1419`). A name that
reaches past that place has twigs that curl back, so the place is past the longest name. That is
why the twigs are long, and the board is wider than it is for the words it has. Past 24 they curl,
and it is the width that counts: about 544 units, which is 24 letters as they are mostly written and
about 22 in capitals ("WHERE WE ALL GO TOGETHER", 576 wide, is crossed by its own twigs).

**A word is in a group only with the drawing it is part of.** A double press on a thing in a group
opens the group first, and the word only at the next one: that is the oracle
(`App.tsx@1118751f:7178-7395`, the group at `:7313-7338`). So these stay, each because moving the
one must move the other: the keys of the diagrams, the cards of `arch-services`, the classes of
`uml-class`, the rider of `sequence-bicycle` and the
heads beside it, the stations of `wireframe-tablet`'s line, its
crossed-out time, the poster and the map of `wireframe-phone`, the flag of `gantt-fair`, the
"one month" of `flow-found` with its clock, the table of `maths-triangle`, the coin's 10. The minutes, the times and the remarks of the two
screens, and the four heads of `flow-lanes`, are in none, and open at the first double press.

**Small words are drawn after the lines beside them.** A press reaches some pixels round a line, and
the topmost of what it reaches is taken. On a board seen whole that is the word's own middle: the
heads of `flow-lanes` under the feet of their people, the mind map's names where their twigs begin,
the numbers under the balls of `maths-triangle`. `templateWords.spec.ts` presses each word that is
in no group, on every board seen whole, with the word brought clear of the style panel first (the
limits here say why, and which words a board **added** to a drawing still keeps). `kit.ts` › `front` is for a name that has to be there
before its arrows.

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
  - **Its typefaces are there first**, or three seconds have gone by (`open.ts` › `addTo`). Its
    words are laid out as it goes in and its arrows run to them, and a face that comes later lays
    out the words again and not the arrows: twigs began inside a name, and a drag of the whole
    bent each of them further at every move, through the words. An empty board's own words bring
    the hand's face, so only a drawing that held something showed it.
  - **It is moved, or written over, as it landed**, with no click beside it first: a press in the
    box round a selection is on the selection ([`selection.md`](selection.md)), so a drag from a
    word or from a gap carries all of it, and a double press on a word in no group opens the word,
    but for a few on a large board shown small (the limits here).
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
- **Some words written twice as long go on over what is under them** (`boards.spec.ts` › `GOES_OVER`
  has them all): the titles of `deck-idea`'s first three slides, of `lesson-water` and of both halves
  of `maths-triangle`; in `deck-idea`, the heads of the three steps and "300 euros", already when
  they are longer by half, and the dates of the plan; the question on two screens of
  `wireframe-phone` and the words of its poster; "We are here" and "The fair" in `gantt-fair`; a
  station's name; "Evaporation". The four explanations of `lesson-water` and the sentence under the
  triangle go out of their frame. Room for a second line would part each from what it belongs to.
- **A typeface that never answers holds back the others that are loading with it**: the words wait
  in the stand-in's width until it comes or fails (`fonts.ts` › `watchFonts` waits for all that is
  loading, as Chromium's own `loadingdone` does). Waiting for each alone would lay every text out
  again once a file, and a typeface is several files.
- **A drawing opened where its words are of another width bends its bent arrows when all of it is
  dragged**: in WebKit, whose letters are not as wide as those the files were written with, and with
  any typeface that came after the arrows were laid. The engine lays the words out again and leaves
  the arrows (`fonts_loaded`, `engine/text.rs`), and a drag of an arrow with what it holds on to puts
  its first point back at each move but not the places between (`move_selection`,
  `engine/pointer_move.rs`), so they go further off with every move. A template **added** is laid out
  anew and has none of it, unless its typeface took more than the three seconds it waits for. A name opened and left puts its own lines back. It is the engine's to put
  right.
- **On a board seen whole, a word at the left edge is under the style panel once it is chosen.** The
  first press chooses it, the panel opens over it, and the second lands on the panel: nothing opens,
  and a control there may take it and change the word. At 1280 by 800, each board opened as a new
  drawing and nothing moved, that is 32 of the 197 words in no group: 8 of `mindmap-trip`, 7 of
  `deck-idea`, 6 of `gantt-fair`, 4 of `storyboard-six`, 2 of `lesson-water` and of `maths-triangle`,
  one of `arch-services`, `retro-board` and `wireframe-phone`. Moved clear of the panel, each opens.
  It is so for anything drawn there, and not the templates' to put right.
- **Added to a drawing, a large board is shown smaller than when it is opened alone**, and a press
  reaches as many pixels as before, so some small words give way to a neighbour at the first double
  press: on a desktop, the heads of the three steps of `deck-idea`; at 768 by 1024 also the week
  numbers of `gantt-fair` and "Weeks to go", the four heads of `sequence-bicycle`, the clock on the
  screens of `wireframe-phone`, "How far, in metres" of `maths-triangle`, and in Chromium the
  numbers of five pictures of `storyboard-six`. Zoomed in, they open.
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
- `e2e/templateWords.spec.ts`: words written over as a person does it: the mind map's names at 3, 12
  and 24 letters and after a reload, what hangs on them at 40, the words of the bus stop's screen;
  each word in no group, on every board, opened at the first double press with the word clear of the
  style panel; the names by two taps on a tablet. Run it with `-b webkit,chromium`: how far a press reaches differs by a hair.
- `e2e/templateAdded.spec.ts`: each board added to a drawing that holds shapes, and its word opened
  as it landed; the mind map dragged by a word and by a gap; two taps on a tablet, and with a second
  finger at rest. With `-b webkit,chromium` as well.
- `e2e/emptyBoard.spec.ts`: nothing of an empty board is read through a menu or a panel over it.
- `e2e/templates.spec.ts`: the window: requests watched, both choices, a guest, a missing file,
  the deck and the storyboard presented, the keyboard, five sizes of screen in both themes, the
  notice under the dark one.
- `e2e/templatesChat.spec.ts`: the window and the room's chat together: whose `Alt+C` is, a message
  that arrives while she looks, the notice beside the chat, a new drawing that leaves the room
  behind, a template added in front of somebody else.
- `e2e/libraryTemplates.spec.ts`: the row in the Library: fourteen by their names beside a list
  that is hers alone, a press that opens the window on that one and makes, keeps and fetches
  nothing, pictures asked for when they come on screen, a finger's size on a phone, a row that
  reaches the panel's edges and makes neither the panel nor the board tab wider, and on a phone
  the panel ending over the tool bar.
- `e2e/boardSwitch.spec.ts`: a drawing left for a template's is still saved into itself.
- `e2e/public/templates.spec.ts` and `packages/board/e2e/templates.spec.ts`: the public build,
  and somebody else's page.
