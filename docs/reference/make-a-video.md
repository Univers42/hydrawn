# Make a video

`CLAUDE.md`'s index points at one page per area; this is the one for a video made from a
script. **A fresh design, 2026-12-29: no oracle** — Excalidraw has no scenes, no script and
no timing. It is the way in to what `playback.md`, `presentation.md`, `recording.md` and
`export.md` each describe a part of.

On a board with scenes the Name field proposes a new presentation from the first sentence. Add scenes from a script starts with the current name. The new frames are laid below everything on the board. See [Several presentations on one board](videos.md).

## What a person does

1. **Main menu › New presentation…** (also in the command palette, and at the foot of the board
   tab's Script section). She pastes what she is going to say and picks a shape.
2. She gets **one scene for each sentence**, at that shape, each with its sentence written
   in it and its length worked out from its words. The board tab opens on **Script**, with
   every sentence, how long each scene lasts, and the total.
3. The **strip of steps** at the top of the board tab takes her through the rest:
   **Pictures** (open a scene, draw or bring in what it shows), **Download** (a file she can
   post, `export.md` › "Download").
4. On any scene, or anything in one, **Play this scene** and a slider: the scene played
   where it stands, or one moment of it looked at. They are the first row of the Scene
   section, or of Animate for a thing in a scene — which is the top of a phone's sheet and
   of a tablet's popover, and on a desktop comes under Style.
5. On a laptop or a tablet, the **timeline** (Alt+B, or the button at the end of the zoom
   bar) shows the whole film along time: the scenes are put in order there, made longer or
   shorter, and joined by a cut or a glide (`docs/reference/band.md`).

One undo takes away everything step 2 made: the key works straight away, with the focus
still in the panel (`shortcuts.md` › "Undo, from anywhere").

## The dialog

`draw-chrome/DrawVideoModal.svelte`. It makes nothing itself: it cuts the script, shows
what would be made, and hands the sentences and the answers to the surface
(`DrawSurface.svelte` › `makeVideo`), which asks the engine once.

| it asks          | answers                                          | where it goes                |
| ---------------- | ------------------------------------------------ | ---------------------------- |
| Your script      | free text                                        | cut into sentences, below    |
| Shape            | Landscape, Vertical, Square (Landscape proposed) | `engine.addScenes(shape, …)` |
| A scene for each | Sentence, Line (Sentence proposed)               | how the script is cut        |

- **Every scene is shown before it is made**, numbered, with the length its words come to,
  and the count and the total under the list ("7 scenes, about 0:25"). The length of each
  is the engine's (`engine.targetMs(words)`), not worked out in the page.
- **The questions are a list** (`video/newVideo.ts` › `VIDEO_QUESTIONS`), drawn in order.
  **A third question — the look: Drawn by hand, Cut-out, Plain — is one entry there**, its
  words in `video/words.ts` › `newVideo`, and one line in `makeVideo` where its answer is
  used (a call to the engine's `setLook`, once the entrances and the pen it sets exist).
  Nothing in the dialog changes.
- The script being written is kept in this browser as it is typed
  (`drawnosaurus:videoScript`) and let go once the scenes are made; the last answers are
  kept too (`drawnosaurus:videoAnswers`). A slip of the finger loses nothing.
- Ctrl/Cmd+Enter makes the scenes, from the script or from any answer; Escape closes. The
  scenes are fitted beside the panel, which is opened first to be measured.
- On a phone the two halves stack and the dialog scrolls inside the screen.

## Cutting a script

`video/script.ts`, pure, with the segmenter handed in.

- **Where a sentence ends and what a word is are the browser's** (`Intl.Segmenter`, in the
  page's language). The engine has no such rules, so the page counts and the engine does
  the arithmetic.
- **A new line always starts a new scene.** Blank lines and stray spaces make none.
- **A title or an initial does not end a sentence**: "M. Dupont", "Dr. Martin", "J. Verne".
  This is a list (`NOT_AN_END`) and not a rule. An abbreviation that is not on it, before
  a capital, still cuts a sentence in two; and a sentence that really ends on one of them
  runs into the next. **"A scene for each: Line"** is the way round both: she puts each
  scene on a line of its own and the sentences are left alone.
- **A quotation's closing mark stays with its words.** French sets « and » off with a
  space, and to the browser's rules the full stop and the space before » end a sentence:
  "« C'est une honte ! » écrivaient les artistes" was two scenes, the second beginning with
  the mark (`CLOSING`). What follows goes on with it when it starts small or with a comma,
  and is a scene of its own when it does not. Two sentences inside one quotation are two
  scenes. German marks, which are the other way round, are left as they were.
- A browser with no `Intl.Segmenter` falls back to a rule of thumb (a full stop, a
  question or an exclamation mark, then a space; a word is what has a letter or a digit in
  it). It counts "fait-on" as one word where the browser counts two.
- A scene's name is its sentence, cut at a word past 32 characters: her own words, in her
  language.
- At most 200 scenes are made of one script (`MAX_SCRIPT_SCENES`); the dialog says so when
  a script has more.

## What the engine makes

`engine/crates/draw-engine/src/engine/script.rs` › `add_scenes`, one step of undo.

| what                      | how                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------- |
| a frame for each sentence | 1920×1080, 1080×1920 or 1080×1080 units. **A frame's shape is its own proportions: nothing is stored**  |
| where                     | a sheet about as wide as it is tall (`scene/script.rs` › `scene_places`), under whatever is there       |
| in what order             | the script's, after every scene there is: on the path when every frame has a place on it, else unplaced |
| `scene.note`              | the sentence. Not painted: it is what a voice will be read from                                         |
| `scene.target`            | how long it is meant to last, drawing included: `max(2 s, words × 0.4 s)` (150 words a minute)          |
| a text inside it          | the sentence, across the foot of the frame, centred, wrapped: a caption she can reword, move or delete  |
| selected                  | the new frames, which the surface then fits in the view                                                 |

Beside the sentence, the back has **what the scene shows**: what happens, what to draw. It is
for whoever works on the board, and nothing but the back shows it (`flip.md`).

The caption is a text like any other: it is written in when its scene is played, and
rewording it on the board does not touch the note. The note is reworded in the Script
section or **on the back of its scene** (`flip.md`), which are one field to the board: the engine works the scene's length out again and rewords **the caption that still says
the old sentence, word for word**, in the same step of undo
(`engine.setSceneNote(frameId, note, words)`): she is prompted to say what her video shows.
One she has reworded on the board, or locked, is hers and is left; one left at the foot of
its scene stays on its line and grows upwards.

**The scene's name follows its sentence**, in the same step of undo, as long as it is still
the name the sentence gave it (`video/reworded.ts` › `followingName`): one she typed is
hers and stays. A sentence emptied leaves the name, and so does a first sentence written
for a scene that had none.

**What became of the words in the picture is said** in a notice, from the engine's answer
(`CaptionAfter`, `video/words.ts` › `kept`): that they followed; that they are hers and did
not change — reworded by hand, locked, or in someone else's hands; and, for a scene with a
voice, that the voice still says the old sentence. Nothing is said when there are no words
in the picture.

## The Script section

`draw-chrome/PanelScript.svelte`, the first section of the board tab: each scene's
sentence in play order, how long the scene lasts, and the total. A sentence is reworded
where it stands (Enter, or leaving the field, writes it), or on the back of its scene (`flip.md`); its number flies the camera to
its scene. The undo key pressed after Enter is the drawing's: the sentence, the length and
the caption go back together. One typed for a scene someone else in the room has is kept, and written once
they let go of it — unless they changed the sentence themselves (`video/heldNotes.ts`).

**A board of frames nobody wrote a sentence for is not a script.** Its scenes are listed
once, in the Scenes section, and this one is a line and two buttons — **New presentation…** and
**Write what each scene says**, which shows a field for each scene. Once any scene has a
sentence the fields are simply there.

## How long a scene lasts

One rule, in the engine (`scene/length.rs`), and the page shows what it comes to
(`playback.md` › "How long a scene lasts"). A scene from a script has a `target` and no
typed time, so it lasts its target and never less than its drawing; a time typed in
**Stays for** comes first; a voice comes between the two — a scene with one lasts as long
as it is heard and 0.3 s more (`recording.md` › "A voice on each scene").

## The strip of steps

`draw-chrome/PanelSteps.svelte`, `video/steps.ts`. Five steps in the order a video is
made — Script, Look, Pictures, Voice, Download — each of which **opens one section of the
panel and folds the other steps'**. It is not a second panel and not pages: the sections
are all still there under it, and a section she opens by hand is hers (no step is then
marked as the one she is on).

| step     | opens the section | today                                |
| -------- | ----------------- | ------------------------------------ |
| Script   | Script            | offered                              |
| Look     | `look`            | **not offered: no such section yet** |
| Pictures | Scenes            | offered                              |
| Voice    | Voice             | offered (`PanelVoice.svelte`)        |
| Download | Video             | offered where the browser can record |

A step is offered when its section is drawn, and only then. **To fill in Look:**
add the id to `PANEL_SECTIONS` (`panelTabs.ts`), draw its `PanelSection` in the board tab
(`DrawInspector.svelte`), and name it in `stepSections` (`DrawSurface.svelte`). The strip
then shows the step, numbered in its place, with the words that are already in
`video/words.ts`.

The chat is no step's section and is left as she had it.

## Play this scene, and a moment of it

`draw-chrome/ScenePlayRow.svelte`: the first row of the Scene section (a frame selected)
and of the Animate section (something in a scene selected), on a desktop, in a phone's
sheet and in a tablet's popover.

- **Play this scene** plays the scene where it stands, from its start; it reads **Stop**
  while it does, and the slider follows the scene's clock (`rig.md` › "Play this scene").
- **The slider** runs over the scene's length. At rest it stands at the end, which is the
  scene as it is drawn. Dragged back, the board shows the scene at that moment — what has
  not come in yet is not there, no frame has a border — until the next thing she does to
  the board or the panel: Escape, a press on the board, a row of the panel (which is then
  written), another selection, or the slider back at its end.
- The timeline's mark is at the same moment, and looks at one the same way. What is
  written from the timeline does not let the moment go: it is set aside for the write and
  shown again (`docs/reference/band.md` › "One drag, one write").
- A moment is a way of looking, like a play: the engine writes nothing while it lasts.
- **No moment is shown before the scene can be shown whole** (`video/scrub.ts`): the
  engine is asked about the scene's pictures first and again each frame until they are
  ready, and the last moment asked for is the one shown.

Under it, **Lasts 5.6 s** and what that comes from (`SceneLengthRow.svelte`), and where a
typed time hides a sentence's own, **Go by its words again**.

## Words

Every word of this flow is in `video/words.ts`, in English and in French (`VIDEO_WORDS_EN`,
`VIDEO_WORDS_FR`), with one shape both must fill. Components read `VIDEO_WORDS`, which is
the English until the language switch is built (`draw-chrome/wordsFor.ts`, the one place it
has to go; a browser test asks it for the French before the page loads).

## Where each part lives

| part                                          | where                                                              |
| --------------------------------------------- | ------------------------------------------------------------------ |
| the scenes of a script, a note, a hold let go | `engine/…/src/engine/script.rs`                                    |
| shapes, the estimate, the sheet               | `engine/…/src/scene/script.rs`                                     |
| the length rule                               | `engine/…/src/scene/length.rs`                                     |
| the fields on the wire                        | `packages/contract/src/element.ts` › `scene.note`, `scene.target`  |
| cutting a script, the Script section's rows   | `apps/web/src/lib/video/script.ts`                                 |
| what follows a corrected sentence             | `apps/web/src/lib/video/reworded.ts`                               |
| the dialog's questions                        | `apps/web/src/lib/video/newVideo.ts`                               |
| the steps                                     | `apps/web/src/lib/video/steps.ts`                                  |
| a moment of a scene                           | `apps/web/src/lib/video/scrub.ts`                                  |
| the words                                     | `apps/web/src/lib/video/words.ts`                                  |
| the dialog, the strip, the Script section     | `DrawVideoModal.svelte`, `PanelSteps.svelte`, `PanelScript.svelte` |
| Play and the slider; the length               | `ScenePlayRow.svelte`, `SceneLengthRow.svelte`                     |

## Known limits

- **No look yet.** The dialog asks for the script, the shape and how to cut; every scene
  is plain. The look is the third question (above).
- **The caption and the note are two things.** The note rewords a caption that still says
  the same; a caption reworded on the board does not reword the note, and from then on the
  two go their own ways.
- **The Script section's total is the scenes'.** The camera's flights between scenes are
  not in it, and the section says so when any scene gives way by flying. The timeline's
  total and the Download line's have them.
- **Play from the panel starts the scene over.** It does not go on from the moment the
  slider was left at.
- **The slider steps by a hundredth of a second**, and the arrow keys with it.
- **New scenes go under everything**, wherever the view was; the view then goes to them.
- **On a phone the board tab covers half the screen** once the scenes are made, as it
  does whenever it is open; the top bar's Board button closes it, and so do taking a tool
  that draws and going to a scene.

## Tests

- `engine/…/tests/ci_script.rs` — seven French sentences as seven vertical scenes in
  order, each with its note, its target and one text inside it; the three shapes; one undo
  and one redo; the length rule line by line, and a typed hold handed back to the bit; a
  board made before, played and written as it was; a typed hold over the words and let go
  again; a reworded sentence; where new scenes go and in what order; the sheet; the
  estimate's two ends; empty lines, names and the most a script makes; a sentence cut to
  what a text may hold; which captions follow a reworded sentence and which are hers;
  a name changed in the same step as its sentence, and what is answered of the words in
  the picture.
- `packages/contract/tests/element.test.ts` — `note` and `target` accepted, refused out of
  range, never added.
- `apps/web/src/lib/video/*.test.ts` — a script cut by sentence and by line, titles and
  initials, the fallback without a segmenter, names, the clock; the steps on offer, a step
  opened, the step she is on; a moment shown once the scene is ready and let go; the
  dialog's questions, what is remembered, and the two languages having the same words; the
  name that follows its sentence, and the line that says what followed.
- `e2e/newVideo.spec.ts` — through the dialog: the roadmap's proof, the strip, a sentence
  reworded and a typed time let go, a corrected sentence taking the scene's name with it in
  one step and leaving a name that is hers, a centred sentence written in place, Play and the slider at the top of the Scene and the
  Animate rows read off the canvas; then the same on a phone and on a tablet.
- `e2e/stories/worldTour.spec.ts` — the gallery's story lasts, scene by scene, exactly
  what it lasted before a scene's length could come from its words, and is written as it
  was.
