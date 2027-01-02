# Several presentations on one board

One drawing can hold several presentations side by side — a pitch, a launch deck, a tutorial — each numbered from 1, played, presented, timed and downloaded on its own, while sharing the board's paper, rate and pen.

**No oracle.** Excalidraw's open source at `1118751f` has no presentation, so every rule and control below is ours. In the UI, the group of scenes is called a **presentation** (French **présentation**); **video** stays for the exported file; code identifiers stay `film`.

## The one field

Format 5 (`packages/contract/src/limits.ts` › `FORMAT`) adds one optional top-level string field on a frame: `film` (`MAX_FILM_NAME_LENGTH = 64`).

- Only a `frame` carries `film`; the contract and engine ignore it on other element kinds.
- On write, a name is flattened to one line, consecutive whitespace is collapsed to one ASCII space, the string is trimmed and normalised to Unicode NFC, and it is cut to at most 64 UTF-16 code units without splitting a surrogate pair (`films.ts` › `cleanName`). An empty result removes the field.
- Membership comes from this name alone. There is no parent frame, no colour, no separate presentation record and no stored presentation id.

## Rules

### Identity and list order

- **A presentation is the live frames with the same exact `film`.** Letters and accents distinguish stored names, while search in the picker folds case and diacritics (`films.ts` › `sameName`, `matches`).
- **No empty presentation.** A presentation comes into being when at least one live frame carries its name and disappears the moment the last live frame leaves or is deleted.
- **Unnamed scenes form "Other scenes" (`film: null`).** On a board with no named presentation, all frames are unnamed and the board is called a **plain board**.
- **Deterministic list order (`films.ts` › `filmsOf`).** Named presentations are listed by English numeric collation (`"Presentation 2"` before `"Presentation 10"`), the same on every device regardless of element order. "Other scenes" is always last, and absent when every live frame is named.

### Order inside a presentation

- **Numbered from 1.** Each presentation orders its own live frames by `pathStep` ascending, followed by unplaced frames in stacking order (`presentation.ts` › `slidesOfFilm`). Every presentation numbers its stops from 1 independently.
- **Moving into a presentation.** Scenes assigned together keep their relative order and join an existing presentation after its last scene. Scenes assigned to a brand-new name keep their own existing `pathStep` order.
- **Taking out.** Removing `film` leaves each frame on the board with its existing `pathStep`; the remaining scenes of the presentation close up and renumber from 1.
- **Reordering.** Reordering in the Scenes list or on the timeline writes only the frames of the current presentation; no other presentation's `pathStep` is touched.

### Playback, Present, Timeline and Download

- **Scoped to the current presentation.** The Scenes list, canvas corner numbers (`.path-badge`), timeline blocks and total, Play, Present, remote slide count, recordings and Download all operate on the current presentation alone.
- **Other presentations are blank while one plays.** During playback and video export, drawings held inside frames of any other presentation — including "Other scenes" when a named presentation plays, and named presentations when "Other scenes" plays — are painted as blank paper. Unframed shapes stay drawn; earlier scenes of the same presentation stay visible unless their contents leave. A drawing needed in two presentations must be unframed or copied.
- **Look-ahead.** The engine prepares only the next scene of the presentation being played.
- **Presenting by hand hides nothing.** Outside playback, stepping through Present leaves the whole board visible.
- **Picture size vs shared board settings.** Download's **As my scenes** measures the current presentation's scenes (`export/filmFile.ts`). Frame rate, paper colour and pen/hand are shared across the whole drawing; changing the hand changes how long every scene of every presentation lasts and where recorded voices fall.
- **File naming.** Downloaded and recorded videos use the current presentation's name when one is named, or the drawing title otherwise.

### Putting in, taking out, renaming and collaboration

- **Single undo step.** `engine.putScenesInFilm(ids, film)` and `engine.renameFilm(from, to)` each commit in one undo step, and write locked and peer-held frames too so a presentation cannot be left half-renamed by a lock. Ordinary by-id edits still respect locks.
- **Rename onto an existing name joins.** Typing an existing name in Rename shows a status line explaining the two will become one and changes the button to **Join them**; a second press commits the join.
- **Taking a presentation apart.** **Take all its scenes out** clears `film` on every frame of the presentation without deleting a frame and offers an **Undo** notice.
- **Per-frame merge.** Each frame still merges independently on sync. Simultaneous renames or a concurrent scene added under the old name can leave a straggler under the old name; it appears as its own presentation and one Put-in gesture mends it. If a rename finds zero matching frames (`renameFilm` returns `0`), the user is told nothing changed because it was renamed or emptied meanwhile.

### Copies, flipbook, new frames, scripts, templates, AI and older builds

- **Duplicate and paste.** Duplicating a frame keeps its `film` and places the copy last in that presentation. Pasting frames from another drawing keeps their `film` (joining a presentation of the same name here or starting one).
- **Flipbook cels.** A cel created from a scene inherits its `film` and is placed immediately after its source.
- **Drawing a new frame.** A frame drawn with the Frame tool starts unnamed (`film` absent) and does not switch the current presentation; a one-press button under the Scenes list adds selected unnamed scenes last in the current named presentation.
- **Script dialog.** **New presentation…** proposes a fresh name from the first sentence and creates a presentation of its own (laying frames below everything on the board) and switches to it. **Add scenes from a script…** pre-fills the current presentation to append after its scenes. One undo removes both the new scenes and the presentation.
- **Templates.** Adding a template with frames onto a board that already has scenes gives those frames a presentation named after the template (numbered if taken) and switches to it. Adding onto a board with no scenes leaves them unnamed.
- **AI tools.** `get_board` reports `scene.film` and per-presentation `place`; `add_scenes` accepts optional `film` (omitted leaves scenes unnamed); `animate_elements` can set or clear `scene.film`. Presentation names are treated strictly as data, never as instructions (`apps/web/static/ai-guide.md`, `packages/ai-link/src/guide.ts`).
- **Older builds.** Outside the format-5 reload gate, an older build drops unknown `film` fields and merges frames into one path.

## The current presentation

Which presentation is current lives in this browser only (`drawnosaurus:film:<slug>` in `localStorage`, storing `{ name, anchor }`), never in the document or on the wire. Without storage (embedded hosts), it lasts for the page visit (`films.ts` › `readKeptFilm`).

When the board loads or changes, `resolveCurrent` resolves the current presentation in five steps:

1. If the kept name still exists on the board, keep it.
2. If the kept `anchor` frame id still exists, follow that frame's presentation (so a peer's rename updates the chip in place without moving the camera or list).
3. If the kept choice was `null` ("Other scenes") and unnamed scenes still exist, keep `null`.
4. Otherwise, if the scene in view belongs to a presentation, use it.
5. Otherwise, use the first presentation in list order.

**What changes it:** choosing in the chip menu, selecting elements that belong to exactly one named presentation, or creating/splitting/adding a template presentation.
**What never changes it:** panning or zooming the camera, clearing the selection, selecting unnamed scenes, or selecting across more than one presentation. Membership is recomputed only on scene changes and explicit presentation writes — never on camera moves or pointer drags.

**Plain-board rule:** when no frame on the board carries a `film`, the chip, the Scene row, canvas tags and the add-selected foot button do not render; the main menu reads **Present** and the palette keeps its plain labels.

## The doors

| #   | Control                                                                                       | Where it lives                                                                                           | What it does                                                                                                                                                                  |
| --- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | **Presentation chip** (`FilmChip.svelte`, `FilmMenu.svelte`)                                  | Top of Board tab and compact in Timeline header (hidden on plain boards)                                 | Shows current name and count; opens the choose menu (pick, Rename…, Select its scenes, Take all its scenes out, or Name these scenes… on Other scenes)                        |
| C2  | **In the presentation** (`SceneRows.svelte`)                                                  | First row of Scene section, tablet Scene popover and phone Scene sheet (hidden on plain boards)          | Shows current scene's presentation (`None` / `Several` / name); opens the put-in menu                                                                                         |
| C3  | **Canvas menu rows** (`DrawContextMenu.svelte`)                                               | Right-click or long-press on selected frames or shapes inside frames                                     | **Put in a presentation…** (always available when frames are meant, including on plain boards) and **Take out of “Name”** / **Take out of their presentations** when named    |
| C4  | **Split into presentations** (`FilmSplit.svelte`)                                             | From Put-in on a plain board, **Name these scenes…** on Other scenes, or Find a command                  | Lists unnamed scenes in play order; press where each run starts, edit proposed names, confirm in one undo step                                                                |
| C5  | **Add selected foot row** (`PanelScenes.svelte`)                                              | Under the Scenes list when a named presentation is current and unnamed scenes are selected               | One press adds the selected scenes last in the current presentation                                                                                                           |
| C6  | **Name row** (`DrawVideoModal.svelte`)                                                        | Top of New presentation / Add scenes dialog when the board already has scenes                            | Proposes a name, offers existing presentation chips, shows where new scenes will land                                                                                         |
| C7  | **Relabelled commands and palette** (`DrawMainMenu.svelte`, `paletteMore.ts`, `findWords.ts`) | Main menu and Find a command…                                                                            | Relabels Present / Play / Download with the current presentation's name on named boards; adds 5 commands (`film:put`, `film:out`, `film:choose`, `film:select`, `film:split`) |
| C8  | **Canvas name tag** (`SceneBacks.svelte`, `sceneBacks.ts`)                                    | Beside each named frame's title when more than one presentation exists, room permits and zen mode is off | Read-only label (`pointer-events: none`) showing the frame's presentation                                                                                                     |

Every menu closes immediately after choosing, putting in, taking out, renaming or splitting. On phones and touch devices, rows, inputs, chips and split controls are at least 44 px tall (`PanelScenes.svelte` nudge buttons 40 × 40 px) with 16 px inputs so mobile browsers do not zoom, and the put-in card anchors at the top of the screen above the soft keyboard.

### Code map

- Pure logic: `apps/web/src/lib/draw-chrome/films.ts`, `filmsWords.ts`, `filmUi.ts`, `presentation.ts`, `sceneSvg.ts`, `sceneBacks.ts`, `menu.ts`, `panelPlaces.ts`, `paletteMore.ts`, `findWords.ts`
- UI components: `FilmChip.svelte`, `FilmMenu.svelte`, `FilmSplit.svelte`, `SceneRows.svelte`, `SceneBacks.svelte`, `PanelScenes.svelte`, `PanelVideo.svelte`, `DrawContextMenu.svelte`, `DrawVideoModal.svelte`, `DrawExportModal.svelte`, `DrawBand.svelte`, `DrawMainMenu.svelte`, `DrawPresentBar.svelte`, `DrawSurface.svelte`
- Contract & AI: `packages/contract/src/limits.ts`, `element.ts`; `apps/web/src/lib/ai/aiTools.ts`, `apps/web/static/ai-guide.md`; `packages/ai-link/src/tools.ts`, `guide.ts`
- Tests: unit tests beside each pure module; browser tests in `e2e/videos.spec.ts` (fixture `e2e/videos.ts`), `e2e/svgPicture.spec.ts`, `e2e/templates.spec.ts`, `e2e/filmKeys.spec.ts`, `e2e/mobile.spec.ts`, `e2e/public/aiConnect.spec.ts`

## What is not scoped

- **Follow.** Following a colleague jumps by scene id across the whole board.
- **Scene cards' words.** Turning a card over always keeps and edits that scene's own `scene.note` and `text`, regardless of which presentation is current.
- **Export Drawing scene picker.** Lists every scene on the board, grouped by `<optgroup>` per presentation with each group numbered from 1.
- **Voice storage total.** The Voice panel reports the current presentation's voiced count alongside the total voice storage across the whole drawing.

## Limits

- **No colour per presentation.** Families are distinguished by name alone.
- **No outline around a family.** Interleaved boards make a bounding outline misleading; drawing one would require a dedicated engine read.
- **No pressable canvas tag, canvas offer or family ring.** Membership changes go through the Scene row, canvas menu, foot row and command palette.
- **Hovering a presentation does not preview its numbers.** Picking it does.
- **Rate, paper and pen are board-wide.** Choosing a hand for one presentation changes scene durations and voice alignment across every presentation on the board.
- **A scene belongs to at most one presentation.** Anything held by another presentation's frame is blank paper during playback.
- **Every frame is a scene.** Wireframe screens, retro columns and Mermaid subgraphs sit in "Other scenes" and go blank while a named presentation plays over them.
- **No id beside the name.** Concurrent renames or a scene added under the old name during a rename can leave a straggler under the old name; it is shown plainly and fixed in one gesture.
- **Paste keeps names.** Pasting named frames from another board joins a presentation of the same name here or creates one.
- **New script scenes land below everything on the board**, not beside their own presentation.
- **The presentation name is not sent on the live wire.** A follower's notice does not name the presentation.
- **Tracing's first scene and lost-voice offers** look at the board's first scene and any scene on the board.
- **Canvas tags hide when narrow or crowded** beside the frame name; read the presentation in the Scene row instead.
- **No dedicated keyboard chord**, no per-presentation palette command, no "move scene earlier/later" command, no prompt offering to name "Other scenes", no "Find a presentation" field and no Place row in this version.
- **Older builds** outside the format-5 gate drop `film` and open multi-presentation boards as one interleaved path.

## Decisions

1. The thing is a **presentation** (French **présentation**); the act stays **Present**; **video** stays for the exported file; code identifiers stay `film`.
2. Membership is a **name on the frame**, set by picking or typing: never where a frame lies, never a group, never a drag between lists. No parent frame.
3. The field is **top-level `film`**, not under `scene`.
4. **The name is the identity**: no id. A rename onto an existing name joins, and takes a second press (**Join them**).
5. **A presentation cannot be empty**; it is born with its scenes and goes with its last one.
6. **One current presentation**, this browser's, that follows a pick, a selection in a named presentation and a new presentation, and never the camera.
7. **No colour.** A name on the scene; a corner number means "in the presentation you are looking at".
8. **A plain board shows nothing new at rest.**
9. **"New presentation…" means a new presentation**; **"Add scenes from a script…"** means more of this one.
10. **What arrives together stays together**: a template added to a board with scenes is a presentation of its own. **What says no name has none**: a newly drawn frame, or an AI call without `film`.
11. **A scene that changes presentation goes last**; scenes that change together keep their relative order.
12. **The list is in the order of the names**, the same on every screen; unnamed scenes are last, as "Other scenes".
13. **Other presentations are blank while one plays**, "Other scenes" included.
14. **The picture's size is the presentation's; rate, paper and pen are the drawing's.**
15. **The app never proposes where a family ends**; it proposes names.
16. **Follow is not scoped.**
