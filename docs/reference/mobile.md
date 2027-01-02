# The phone and tablet layouts

A phone gets its own chrome: a bottom tool bar, a compact style strip, a header that
fits, and touch that draws with one finger and pans and pinches with two. Not a scaled-down
desktop — the desktop's bars are not drawn at all on a phone. This page is the board on a
phone; the phone as a presentation's remote is a page of its own, with none of this chrome
(`remote.md`), and a phone's own menu does not offer it: there is no other screen there to
show the code to.

A tablet keeps the desktop's chrome, with two differences: its style panel is the
oracle's compact column of buttons and popovers rather than the desktop's panel of rows,
and its top bar holds — the menu, the title, the status chips, the tool bar, Share and
Help never overlap one another at any width from 600 px up.

The oracle's numbers are the oracle's (`packages/excalidraw/components/MobileToolbar.tsx
@1118751f`, `packages/excalidraw/components/Actions.tsx@1118751f:731-880`,
`packages/excalidraw/components/App.tsx@1118751f`), and every place this port narrows
one is written down below.

The presentation chip, put-in rows, split rows and name fields are at least 44 px high under a finger. Name fields use 16 px text. Scene nudge buttons are at least 40 px square. See [Several presentations on one board](videos.md).

## Which form factor

**VERIFIED** — `formFactor.ts` decides it, and its thresholds are the oracle's
(`packages/common/src/editorInterface.ts@1118751f:19-26`, `:64-79`, `:137-150`):

| the board is… | when                                                      |
| ------------- | --------------------------------------------------------- |
| a **phone**   | `width <= 599`, or `height < 500 && width < 1000`         |
| a **tablet**  | its short side is over 599 and its long side at most 1180 |
| a **desktop** | anything wider                                            |

**DESIGN** — the rule is a _class_ on the chrome's root (`.draw-chrome.phone`,
`.draw-chrome.tablet`), not a media query, because the oracle hangs its phone chrome off
one too (`App.tsx@1118751f:2420-2424`, the `.excalidraw--mobile` class). A class survives
the overlays, the popovers and the dialogs threaded with the same condition, and it
cannot disagree with the bars about the width: every bar reads the one decision. The box
measured is the chrome's own root: the page in the app, and the pane a host mounts the
board in (`@hydrawn/board`), where the window's width says nothing about the board's. The
class is re-read whenever that box resizes, which a window resize and a rotation both do.
The top bar's plan (`topBar.ts`) reads its row's width from the same box.

**DESIGN** — the phone is the only form factor with a chrome of its own: a bottom dock
instead of the desktop's bars. The tablet keeps the desktop's bars and the desktop's
header, and changes two things — its style panel is the oracle's compact column, and its
top bar holds at every width from 600px up. A tablet has room for the desktop's bars,
and a second set of them to keep true is a second set to drift.

The timeline (`docs/reference/band.md`) is the desktop's and the tablet's, where its rows
are a finger's size. A phone has none yet.

## The dock

The phone's bottom dock holds two rows, and it is one measured surface
(`data-viewport-ui="bottom"`), so the engine's viewport offsets count the bars where they
are rather than two boxes that could overlap.

**The bottom bar** (`DrawMobileToolbar.svelte`) is the oracle's measured row
(`MobileToolbar.tsx@1118751f:102-154`): seven fixed slots — pan, select, draw, erase, the
two popovers and More — and text, image and frame joining the row as the width allows.

| the oracle's number     | ours                    | what it decides                  |
| ----------------------- | ----------------------- | -------------------------------- |
| `WIDTH = 36`            | `MOBILE_TOOL_WIDTH`     | a slot's width                   |
| `GAP = 4`               | `MOBILE_TOOL_GAP`       | the gap between slots            |
| `MIN_TOOLS = 7`         | the base slots          | the row's fixed slots            |
| `MIN_WIDTH = 276`       | `MOBILE_BAR_MIN_WIDTH`  | the width the row needs for them |
| `ADDITIONAL_WIDTH = 40` | `MOBILE_BAR_SLOT_WIDTH` | one more slot's width            |

Text is promoted from 316px, image from 356, frame from 396 — the oracle's own
thresholds (`MIN_WIDTH + 1/2/3 * ADDITIONAL_WIDTH`, `MobileToolbar.tsx@1118751f:112-114`).
The widths are the oracle's and the heights are ours: a tool is 44px tall in its 36px
slot, a button of the style strip 40px in its 32px slot, and the header's round buttons
are 44px. Both rows are glass with a round end, as the bars of a wider screen are, and the
tool in hand lies on a drop of it ([`glass.md`](glass.md)); a phone's glass is painted, and
nothing under it is blurred. On a phone that is spared the
glass, or was told to have none, both are opaque sheets with no blur behind them
([`theme.md`](theme.md)): a blur is computed again on every frame the drawing under it
changes.

What does not fit is behind **More**, whose trigger wears the active extra tool's own
icon (`MobileToolbar.tsx@1118751f:135-154`): a row of identical squares is a scanning
problem, and a trigger that keeps its face is the difference between reaching for the
right one and reaching for the wrong one.

The two popovers remember the last shape and the last line they were used for and wear
its icon (`MobileToolbar.tsx@1118751f:52-57`, `lastActiveGenericShape` and
`lastActiveLinearElement`) — the same memory, kept in the component that owns the row.

**The style strip** (`DrawMobileActions.svelte`) is the oracle's `MobileShapeActions`
(`Actions.tsx@1118751f:731-880`): the properties the selection has, one button each,
with the rows that travel together coalesced into one popover.

| the oracle's number     | ours                       | what it decides         |
| ----------------------- | -------------------------- | ----------------------- |
| `WIDTH = 32`            | `MOBILE_ACTION_WIDTH`      | a slot's width          |
| `GAP = 6`               | `MOBILE_ACTION_GAP`        | the gap between slots   |
| `MIN_ACTIONS = 9`       | `MOBILE_STRIP_MIN_ACTIONS` | undo and redo included  |
| `MIN_WIDTH = 336`       | `MOBILE_STRIP_MIN_WIDTH`   | the width the row needs |
| `ADDITIONAL_WIDTH = 38` | `MOBILE_STRIP_SLOT_WIDTH`  | one more slot's width   |

Delete is promoted from 374px and duplicate from 412 (`showDeleteOutside`,
`showDuplicateOutside`, `Actions.tsx@1118751f:771-774`); what is not promoted stays in the
layer popover.

**VERIFIED** — a press inside an open sheet is a press on its rows. The sheet is the
row's sibling, and the strip shuts whatever is open on any press outside itself: until the
sheet was counted as inside, it shut under the finger and the row that was pressed was gone
before its click — no row of any sheet wrote anything on a phone
(`e2e/mobile.spec.ts` › "the Animate sheet's rows write what they say…", which fails on its
first tap without it).

**DESIGN** — a colour picked shuts its picker, on a phone and a tablet; one being typed does
not. `ffc` is a colour on the way to `ffc9c9`, and the picker shut at the third character
(`InspectorColorPicker.svelte` › `onPick`, its `typed`). A press outside shuts it.

**DESIGN** — one deliberate narrowing: the text rows are coalesced into one popover rather
than two. The oracle coalesces rows for the same reason (two 32px buttons for one
selection's typing is a row of near-identical squares), and every text property stays
reachable: only the second button's slot goes.

The strip appears when a shape is selected or a drawing tool is in hand — the oracle's own
rule (`shouldRenderSelectedShapeActions`, the same predicate the desktop's panel uses, and
`shapeActions.visible` here) — but not under the board panel, which covers it. With neither, there is nothing for it to act on, and it
holds undo and redo alone ("Undo and redo"). With a drawing tool in hand and nothing selected, the two
colour rows act on the _next_ shape — the engine's own next style, the way Excalidraw's
canvas properties work — so a thumb can pick a look before it draws one.

A selection of several kinds asks for more buttons than a narrow phone has room for: the
strip is then rolled sideways, and no button of it is squeezed to fit (squeezed, undo and
redo were half a thumb wide). The two colours are drops smaller than a finger; what
answers for each is as tall as the buttons beside it and reaches halfway to the other
drop. Both are held by `e2e/mobile.spec.ts`.

### Undo and redo

**DESIGN, ours** (2026-12-30) — undo and redo are **always one tap away**, whatever is in
hand and whether or not anything is selected. The oracle's strip, which holds them, is not
there with nothing to style; ours then holds these two alone, at the right, where they
always are (`mobileActions.ts` › `EMPTY_STRIP`). The eraser is the tool whose last act is
taken back the most, and undoing it took three taps: another tool, Undo, the eraser again.
Neither changes the tool.

The board panel covers the strip, which is not drawn then: the panel has the two in its own
head, beside its close button (`DrawInspector.svelte` › `onHistory`, given on a phone alone),
and that row stays where it is however far the panel is rolled. So there is one of each on
the screen, always. Their names are in
`historyWords.ts`.

**The eraser's menu** (`EraserMenu.svelte`) opens over the strip and the bar, as wide as the
bar, from a tap on the eraser or a finger held on it and slid up to a row. It is a child of
the dock and not of the button's slot, so that it never covers what the strip holds, and the
finger's first stroke on the board shuts it and rubs out. `eraser.md`.

**The board panel is shut** by taking any tool but Select, by going to a scene, by "Go to" a row
of the sheet, and by what puts something on the board from it, an item of the library or the
pinned chat: it covers the drawing. Its button brings it back, rolled where it was (`panelTabs.ts` › `Look`).

## Animate and Scene

**DESIGN, ours** — the oracle animates nothing, so there is no row of its to port. The
strip has an **Animate** button for a selection that enters a scene and a **Scene** button
for frames, after the look and before the layer actions; the tablet's column has the same
two after its text buttons and before duplicate. Which of them shows is the engine's
answer (`shapeActions.ts` › `animate`, `scene`), the one the desktop panel reads.

The rows are **the desktop's own components**, mounted and not written again:
`AnimateRows.svelte` in its `simple` form and `SceneRows.svelte`, through two new groups
of `ShapeActionRows.svelte`. So a row writes the same field through the same engine call
on every screen (`docs/reference/playback.md`, `motion.md`, `rig.md` › "The panel").

| the desktop's Animate section                                           | on a phone and a tablet                                 |
| ----------------------------------------------------------------------- | ------------------------------------------------------- |
| Ready-made                                                              | the same                                                |
| How it appears, Start, Speed                                            | the same                                                |
| Order (a picture drawn in along its own lines)                          | the same, and the line under it saying how it is drawn  |
| From (the side it is uncovered from), How long it stays and its seconds | the same                                                |
| Where it turns: choose, move, another along it, remove, attach, detach  | the same, by a tap on the board (below)                 |
| Trails behind                                                           | the same                                                |
| How it moves, Speed, Amount, Bends, as one, only while going            | the **first** motion's                                  |
| "+ It also…", "On the other beat"                                       | not shown; a line says how many more ways it moves      |
| a gesture: After, over, Turn, Point it at, Move it to, Remove           | the same, with the slider                               |
| a gesture: the Move numbers, Size, Seen, a bounce                       | not shown                                               |
| "Reach for…", "Again and again, every"                                  | not shown                                               |
| "Play this scene", and its slider                                       | the same, first in the sheet and in the popover         |
| Scene: Show the back of this scene, Show the front of it (`flip.md`)    | the same, and the button beside the scene's name        |
| Scene: how long it lasts, and what from                                 | the same                                                |
| Scene: Stays for, To go to the next scene, Shows what it holds          | the same three; the flipbook buttons stay the desktop's |
| Scene: Rhythm, a step's pictures, Everything here appears               | the same                                                |
| Animate: Put it in a scene of its own, on what is in none               | the same                                                |
| Scene: "Nothing is in this scene…", on an empty one                     | the same                                                |
| Scene: Drawn with (the whole video's)                                   | the same, two choices to a line                         |

**The rows of a cut-out film are all here** (`playback.md` › "Cut in, bit by bit,
uncovered", "The rhythm", "Things that leave"; a fresh design of 2026-12-29). They are
rows of the two shared components, so nothing was written for a small screen: "How it
appears" has its three more choices, From shows under it for a thing Uncovered alone, and
"How long it stays" sits under Speed with its seconds on a line of their own, under the
choice they belong to. The Scene rows gain
Rhythm, the pictures a step lasts when it is in steps, and "Everything here appears";
a scene whose things are all there at once shows none of the three.

**What is not shown is not touched.** A second motion, a size, a bounce or a cycle set on
a wider screen is kept as it is: the first row writes motion 0 with `setMotionAt` — its
**Bends** and its "Only while it is going somewhere" included, each one argument of that
call with the rest left — and an act's fields are a patch. The beat of a motion, which
has no box here, is kept through both. The one thing that removes what is not shown is the first row's
**Stays still**, which is no motion at all, and a preset, which says what all of it is.

**The scene stays in sight.** As the Animate or the Scene sheet opens, the scene its rows
speak of — or the thing itself, when it is in none — is brought whole to what is left of the
board: under the header and **above the sheet**; **beside it** on a phone held on its side,
where nothing fits above it (`viewportOffsets.ts` › `sheetDock`); at the right of the
tablet's popover. It eases there, jumps for somebody who asked for less motion, and does
not move when it is in sight already. Shutting the sheet leaves the view where it is. The
engine does it (`showInRoom`), told what is covered by what carries `data-viewport-ui`: the
phone's header and sheet and the tablet's popover do, so a fit of the view on a phone
(Shift+1, Shift+2) keeps clear of the header too.

**A tap on a choice keeps it, and it plays once on the drawing** (`playback.md` › "Seen
before it is kept"), with Undo beside it. There is no seeing before keeping under a finger;
a tablet with a mouse or a keyboard has both, as the desktop does. The line and its two
buttons are in letters of 14 pixels.

**A place on the board is a tap.** "Choose it", "Move it", "Add another
along it…", "Attach it to…", "Point it at…" and "Move it to…" ask for the next tap on the
board, as they ask
the desktop for a click (`canvasPick.ts`):

- **The sheet shuts for the tap**, since it lies over the board, and the tablet's popover
  with it. What the tap is for is therefore **not the sheet's to remember**: the picking
  lives in `DrawSurface.svelte` (`pick`), where the desktop panel's does, and reaches the
  rows as `AnimateHost` (`animateRows.ts`). A state kept in the sheet would shut with it.
- **A bar over the board says what the tap is for** — "Tap where it turns" — and carries a
  button, **Cancel**, or **Done** once a joint is on the stroke or the stroke has been
  cut: a phone has no Esc
  (`pickHint(picking, "tap")`, `pickLeave`). The bar still takes no pointer; its button
  alone does. On a phone it hangs a line lower, under the collaboration chip.
- **The tap is the sheet's alone**: it selects, draws and drags nothing. It is the
  finger's lift that counts, so a second finger arriving makes it a pinch and no tap
  (`canvasPick.ts` › `holdPick`).
- **What is being pointed or moved is shown as it stands.** The desktop shows an act's
  pose under the pointer or the focus, and a finger is neither, on a sheet that has shut:
  so the picking itself says which pose the board shows (`canvasPick.ts` › `pickPose`),
  and after the tap the arm is seen where it now points — or the thing where it now goes,
  in its frame — until the next press on the board.
- **How long an act takes is here because where it goes is.** **over** was a wider
  screen's while a small one could only turn a thing; a thing sent across a scene in the
  0.4 s an act takes when nobody says is not a walk, and a phone had no way to say.
- **"Move it to…" is the one way here to say where an act takes a thing.** The bar says
  "Tap where it goes"; the tap writes the act's `dx` and `dy` (`moveActTo`), whose two
  number fields are a wider screen's. The act's one line then says "moves".
- A joint tapped onto the end of a stroke, and a stroke that the tap cut, keep the picking
  on along it, as on the desktop: shoulder, elbow, wrist are three taps, and Done ends it
  — as does a tap that cuts nothing, which changes nothing (`rig.md` › "Picking a place on
  the board").

**It gives way while its scene plays**, on both (`.aside`): Play this scene and its slider
are in the sheet, and open it covers more than half of a phone and the left of a tablet's
picture. While the scene plays the sheet and the popover are only as tall as that row, 9 rem,
scrolled to it, and are back to their height when it ends.

**The tablet's popover is placed again once it is drawn.** It opens beside its button for
a popover of a few rows; the Animate rows are many and grow as acts are added, so its
foot is kept on the screen whatever its height (`DrawTabletActions.svelte` ›
`keepOnScreen`).

Known limits:

- **One motion, an act's turn and where it goes.** A second and third motion, an act's
  travel typed as numbers, its size and bounce, a limb reaching and acts that start over
  need a desktop to set, and are only kept here. A walk needs none of them: the body's
  act is moved by a tap, and each leg is one motion — the ready-made Walks and Walks,
  other leg.
- **What is brought into sight is small.** Half a phone is the sheet's: a scene as wide as
  the screen is seen whole above it, and a tall one smaller. On a phone 667 wide on its
  side the room beside the sheet is about 120 pixels.
- **A scene that lies under the 9 rem** a sheet keeps while its scene plays has still to be
  brought up first.
- **The lines that say why are here too**: under "Only while it is going somewhere" when
  nothing ever takes the thing anywhere, under the presets when a leg's motion is on
  several things, and the notice for a tap of "Move it to…" outside the scene — each the
  desktop's, word for word (`rig.md` › "The panel", "Presets", "Picking a place on the
  board"). And a tap on a thing where a pose shows it selects it and carries nothing off.
- **The joint's ring is small under a finger.** It is seven pixels in radius at every zoom
  (`rig.md` › "On the canvas: the ring and the line"); a joint is moved by asking for a
  new tap, not by dragging the ring.
- **A tablet with a keyboard is told to tap.** The bar's words go by the form factor, not
  by what is plugged in; Esc works there all the same.

## Making a video

**DESIGN, ours** (`docs/reference/make-a-video.md`). Nothing of it is a second layout:

- **New presentation…** is a row of the main menu, as on a desktop. Its dialog is one column on a
  phone — the script, the shape, how it is cut, then the scenes it makes — capped at the
  screen's height and scrolled inside it; no row runs past its side.
- **The strip of steps** is at the top of the board tab, which on a phone and a tablet is
  the panel on the right. Its steps wrap, each as wide as its word.
- **The Script section** is the desktop's: a sentence is reworded where it stands.
- **Play this scene and its slider** are the first row of the Scene sheet and of the
  Animate sheet, and of the tablet's two popovers (`ScenePlayRow.svelte` through
  `ShapeActionRows.svelte`), with how long the scene lasts under it in the Scene one.
- **A scene's voice** (`docs/reference/recording.md` › "A voice on each scene") is the
  desktop's row in the same two places: the Voice step of the board tab, every scene with
  its sentence, and the Scene sheet or popover of a selected scene, between how long it
  lasts and its timing (`SceneVoiceRow.svelte`). Its buttons wrap to the sheet's width.
- **The prompter** (`VoicePrompter.svelte`) is as wide as the screen on a phone, above the
  board and above the name chip, with **Stop and keep** and **Cancel** 44 px tall: a phone's
  sheet covers the board, and the bar is where the sentence and the way out are while the
  microphone is on.
- **Download** (`PanelDownload.svelte`) is the desktop's rows in the same board tab: what
  the file will be and the button first, then Format, Shape, Size, Pictures a second and
  Paper. That it is done is said under the button, since the list the file is kept in is
  below the fold. A phone makes the same file a laptop does, picture for picture: the
  picture is the scene's size and not the window's (`e2e/filmFiles.spec.ts`). While it is
  made the board shows it whole, with grey either side of it, over the bar that says how
  far it is.
- **Bring in a sound…** opens the device's own picker; on a phone that is its files and,
  where the system offers it, its voice memos.

What a finger presses in it, under a coarse pointer, on a phone and a tablet alike:

| what                                                                                    | tall  |
| --------------------------------------------------------------------------------------- | ----- |
| New presentation's Make the scenes, Cancel and close; the prompter's two buttons               | 44 px |
| the button that turns a scene over (seen at 32 px), 72 px of frame and up               | 44 px |
| the steps; Download and every answer under it, the papers; Record the board, the video  | 40 px |
| Show the back of all scenes                                                             | 40 px |
| download and delete on a kept file (as wide, 6 px apart); OK on what went wrong         | 40 px |
| the chat's Send, Pin and Share, its names and tabs, "Is it really …?", the pinned menus | 40 px |
| a voice row's buttons and each of its two trim sliders; a scene's number in the lists   | 36 px |
| a name on a message of the chat, which writes to that person (it goes into the gaps)    | 36 px |
| **not a finger's size**: the headings that fold a section                               | 22 px |

The last is the whole panel's, on every tab, and not this flow's to change alone. Held by
`e2e/filmFiles.spec.ts`, `voice.spec.ts` and `newVideo.spec.ts`, but for that last.

## The header

The same controls, less of everything else: the title is truncated, the save status is
kept for the screen reader but out of the way (`clip-path`, not `display: none` — the
status is an `aria-live` region and hiding it takes it out of the tree), and the share
button is its icon alone. The row has to fit 360px, and the status and the word "Share"
are what do not. On a shared drawing the row also has the Chat button, an icon with its count;
the word of a message that has just arrived hangs under the row and covers no button of it
([`chat.md`](chat.md)).

## The main menu

**VERIFIED** — the top bar is above the bottom bar, so a menu opened from it paints over
the bar rather than under it: the oracle's own rule (`MobileMenu.tsx@1118751f:150-153`),
"welcome screen, bottom bar, and top bar all have the same z-index; ordered in this
reverse order so that top bar is on top". Here the two are siblings with the same
z-index and the header comes first in the document, so the header's z-index is the one
that says which is on top (`DrawHeader.svelte`'s own).

**VERIFIED** — the menu scrolls inside the screen instead of running past it: the
oracle's `DropdownMenu.scss@1118751f:59-68` gives the container `overflow-y: auto` and a
`max-height`. Ours is the same rule, sized by `dvh` and not by `vh`: `100vh` is the page
with the browser's bars hidden, and on a phone the bottom of that page is under them
(`e2e/public/phoneViewport.spec.ts`).

**VERIFIED** — no row of the menu shows a keyboard shortcut: the oracle draws it only
when the form factor is not `"phone"`
(`dropdownMenu/DropdownMenuItemContent.tsx@1118751f:28-29`). There is no keyboard on a
phone, and a chord there is noise where the row's name should be. `mainMenu.ts` holds the
chords and the rule; a tablet and a desktop keep every one of them.

**DESIGN** — the rows stand in named groups: File, Create, Share and present, Help, then
"Reset the canvas" alone, then Preferences. The oracle's menu is one list
(`main-menu/DefaultItems.tsx@1118751f`); the groups are ours, and what a row is called, the
order the rows come in and what a key does to them are the oracle's still. A group is a
`role="group"` named by the word written over it (`mainMenu.ts` › `MENU_WORDS`, in English
and in French). The written word is no row, so the arrow keys never stop on it. What
Preferences holds — the theme, the switches, the grid, the colour of the paper — is no row
either: the arrow keys pass it by and Tab goes to it.

**DESIGN** — one column on a phone, two on a tablet and a desktop
(`DrawMainMenu.svelte` › `.dropdown-menu-container`). File, Create and Share and present
are the first; Help, "Reset the canvas", Preferences and the build's stamp are the second,
which on a phone comes under the first.

A row is as high as `--row` says, once for a pointer and again for a finger
(`DrawMainMenu.svelte` › `.dropdown-menu`):

| the menu is…                                                                | a row | a group's name |
| --------------------------------------------------------------------------- | ----- | -------------- |
| a phone's (`.phone`)                                                        | 44 px | 28 px          |
| a tablet's (`.finger`), or a desktop's under a finger (`(pointer: coarse)`) | 40 px | 24 px          |
| a desktop's under a mouse                                                   | 32 px | 24 px          |

Under a finger what Preferences holds answers 40 px high at the least: a choice of the
theme or of the grid is that high (`--choice`), and a switch and a colour of the paper
answer past their own edge (`--reach`, `--dot-reach`).

Where the sheet ends:

- **On a phone** it hangs 8 px under the header and is `clamp(232px, 100vw - 126px, 280px)`
  wide — 264 px of a screen of 390 — so that it stops short of the card with one's name,
  which stands under the header's far end. A card reaches it all the same with a long name
  or on a narrow screen — under 358 px the sheet is at its least width and gives way no
  more — and the open sheet is then over the card (`draw-chrome.css` ›
  `.draw-header:has(.main-menu)`). Its height is at most `100dvh - 52px` less the two
  safe-area insets, 8 px each at the least: it may run to 8 px short of the screen's foot,
  over the dock.
- **On a tablet and a desktop** it starts 66 px down and is at most
  `100dvh - 132px - var(--chrome-bottom)` high: it ends over the zoom bar, which stands on
  the timeline when that is open (`--chrome-bottom` is the room the timeline takes at the
  foot then — its height and the gap under it — and nothing without one).

What does not fit is scrolled to inside the sheet, and the scroll stays in it
(`overscroll-behavior: contain`).

Held by `e2e/menuGroups.spec.ts` — the groups and the order of their rows, the arrow keys,
the sheet over the zoom bar, the keys and the wheel moving it in a short window, and on a
phone the rows' 44 px, the one column and a finger's 40 px on what Preferences holds — and
by `e2e/mobile.spec.ts` (`expectMenuIsUsable`).

## The overlays

**Use its own shapes** (Vectorize) and **SVG that draws itself** (Export) are a choice and
a card of two dialogs a phone and a tablet already have, by the same components: a long
press on the picture, and Export… in the command palette and the main menu. Neither has a
form of its own here, and needs none (`e2e/svgPicture.spec.ts` › "on a phone").

Every dialog is capped at the screen's height and scrolls inside it
(`.draw-chrome.phone .modal-card`, `draw-chrome.css`): the shortcuts list alone is more
than twice a phone's height, and the Mermaid dialog's two panels are 360px each. The
canvas menu, the main menu and the command palette were already clamped to the screen;
the dialogs were not, and a dialog that grows past the screen is a dialog whose close
button is a scroll away.

The command palette has no button that closes it, and a phone has no Escape: a press
beside its card closes it, as the oracle's does (`CommandPalette.tsx@1118751f:882-884`,
`Modal.tsx@1118751f:58-61`; `e2e/palettePointer.spec.ts`). What a finger has to reach in
each window — its button on the screen as it opens, its controls a finger tall — is
`e2e/dialogsPhone.spec.ts`.

A heading of the board panel that folds its section is a line 24px tall; under a finger
what answers for it reaches 8px over and under it, into room that is nothing's
(`PanelSection.svelte`, `e2e/mobile.spec.ts`).

## The touch

`touchGesture.ts` owns the geometry; the engine owns the camera — the zoom goes through
`zoomAt` and the pan through `panBy`, so the camera is moved the way a mouse moves it
and the board's own zoom-to-fit and follow-the-presenter keep working.

| gesture                | what happens                                                                                                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| one finger             | the board's own: draw, select, erase, move                                                                                                                                                                                     |
| two fingers, moving    | the centre's travel pans, twice over (the oracle's multiplier, `App.tsx@1118751f:9160-9212`)                                                                                                                                   |
| two fingers, spreading | the distance ratio zooms at the fingers' centre                                                                                                                                                                                |
| a finger at rest       | with Select or the lasso in hand, after 500ms it opens the canvas menu where it rests; with any other tool nothing, however long it rests (`maybeOpenContextMenuAfterPointerDownOnTouchDevices`, `App.tsx@1118751f:9093-9110`) |

The listeners sit on the **capture** phase of the canvas host, so a touch the gesture
claims is stopped before the engine's own pointer handling sees it: the board draws
nothing under two fingers, and what the first finger was drawing is dropped rather than
committed.

**DESIGN** — the second finger's arrival drops the first finger's stroke, as the oracle
does (`App.tsx@1118751f:8618-8630`), but the _engine_ decides what to drop: the front end
surrogate-reports the arrival and the engine's own Escape (`cancelPointer`) ends the
gesture. A shape, a stroke or a line the finger was drawing is thrown away, which is wider
than the oracle's rule: it keeps a stroke of ten points or more. Escape also clears the
selection and goes back to Select, and a pinch is a reason for neither:

- **The selection is put back as the first finger found it.** It is read as that finger
  lands (`touchGesture.ts` › `beforePress`: the ids alone, since it is asked at every
  touch), which is before the board has heard of its press, and handed to
  `DrawSurface.svelte` › `cancelEngineGesture` when the second arrives, which selects it
  again once Escape has left nothing selected. Read any later it is the press's own: a
  first finger on a shape has taken it by then, and one on the open board has let go of
  what was selected. In the oracle both stay so — its second finger ends the first one's
  press as a release (`App.tsx@1118751f:8574`, `:9014-9016`, `:11420-11424`), and that
  press took what was under it and let go of the rest (`:9580-9589`, `:9646-9775`). Here
  the press a second finger interrupts is no click: two fingers are the camera's, and what
  is selected after them is what was before.
- **The tool that was in hand is taken again at once** (`keepingTool`, which keeps the
  change from being read as one of hers). Two fingers to see closer, and the next stroke is
  a stroke.

**VERIFIED, and a defect** (2027-01-02) — **what the first finger had dragged is kept.**
One finger's moves are the board's as they come, with no wait for a second, so with Select
a finger that lands on a shape and creeps before the other lands has dragged it; and the
engine's Escape settles a drag where it was left, as a step of undo that is saved and sent
(`engine/crates/draw-engine/src/engine/pointer_end.rs` › `cancel_pointer_step`). A finger
that slid 6 px by 3 in the 140 ms before the other landed — made ones, in Android's Chrome
and in the Playwright image — moved what it was on by as much, and the pinch that followed
left it there, no longer selected. As read in its source, the oracle keeps that drag too,
by the release above. The web app has nothing to call that puts it back — `undo()` after
it would leave the move as a step to redo and drop what was there to redo. It needs the
engine's own `abandon_gesture` (`engine/crates/draw-engine/src/engine/peers.rs`, which a
peer taking what is dragged reaches) behind a binding; `e2e/mobile.spec.ts` holds the test,
as a `fixme`.

**INFERRED** — read in `cancel_pointer_step` and not run in a browser: a sweep of the
eraser rubs nothing out; a handle taken by the first finger is settled as a drag is (a
resize, a rotation, a point of a line, a corner's radius); a line being placed point by
point is ended and kept; and inside a group being edited Escape steps out of the group and
does nothing else, so the press stays open until the last finger lifts. What Escape leaves
selected in those last two is left selected.

**A slow start is a stroke.** The long press is for a tool that selects (`mayOpenMenu`): a
finger that rests before it draws, writes or rubs out opens no menu, as in the oracle, whose
menu refuses a touch then (`App.tsx@1118751f:13264-13273`). Android sends a `contextmenu` of
its own for a finger at rest, whatever this module does, and it is refused in the same place
(`isRestingPress`); a mouse's right button and a pen's side button still open the menu with
any tool.

**DESIGN** — the long press's menu is the board's own menu: a synthetic `contextmenu`
event on the canvas, which the engine's pointer input turns into a hit test, a selection
and a menu (`engine/src/host/pointerInput.ts`). A menu of our own would be a second
menu, with its own rows and its own drift from the oracle's.

**VERIFIED** — the long press's lift produces a click, and the menu is under the finger
by then: the click lands on the menu's own backdrop and closes the menu the press had
just opened. The click cannot be prevented at the source (the press was not, and the
engine needs it), so the controller claims it (`consumeClick`) and the caller swallows it on the window's capture phase. The claim lapses at the next press, on the board or off it
(`pressed`): not every lift makes a click, and a claim nobody had used took the tap that was
to shut the menu.

### A tap straight after a drag

**VERIFIED** — a finger that leaves the board still moving is, to the browser, a
**fling**: its gesture recogniser "runs" one for about a second even on a page that
scrolls nowhere and a board whose `touch-action` is `none`, and a touch that lands while
it runs stops the fling and is **not a tap** — the element under it gets `pointerdown`
and `pointerup` and no `click`. So a tool tapped straight after a quick stroke was not
taken (draw a frame, tap Draw: nothing, and the stroke meant for the body dragged the
frame), and Undo tapped straight after one undid nothing. Any quick drag — a frame, a
rectangle, a marquee — and any button; a drag that ends at rest, or a mouse, never showed
it. Measured in the Playwright image, 390×844 by touch: a tap 0, 100, 200 … 900 ms
after the lift was not taken, eight times of eight; one 1,200 ms and one 3,000 ms after
were; and with the last move repeated at rest before the lift, a tap 150 ms after was.

The board cancels its own touch moves (`engine/src/host/pointerInput.ts`: a non-passive
`touchmove` listener on the canvas that calls `preventDefault`). A cancelled touch move
is no scroll, so there is no fling to stop, and the next tap is a tap. Pointer events
are untouched by it — every gesture is read from those — and a move the browser has
already taken (`cancelable` false) is left alone. `e2e/mobile.spec.ts` drags a frame and
taps Draw once; `engine/src/host/pointerInput.test.ts` holds the wiring.

**INFERRED** — it is older than the Animate rows. It was not measured on the tree
before them; but it shows on a blank board with the rectangle tool and with a marquee,
no `click` is dispatched at all, and the tool bar's own file is not one that work
touched.

**VERIFIED** — `zoomAt`'s factor multiplies the scale the engine holds _now_
(`engine/src/cameraMath.ts`, `target.scale / after.scale` at the WASM boundary), so the
ratio is measured against where the last paired move left the fingers, not the gesture's
start: each move is one engine-sized step.

## The tablet's style panel

**VERIFIED** — the oracle decides the styles panel's mode from the form factor, not from
the width alone (`packages/common/src/editorInterface.ts@1118751f:152-164`,
`deriveStylesPanelMode`): a phone gets `mobile`, a tablet gets `compact`, and only the
desktop chooses for itself. `formFactor.ts` already answers phone / tablet / desktop by
the oracle's own rule, so the tablet is the band between the phone's 599 and the
desktop's 1180.

**VERIFIED** — the compact panel is `CompactShapeActions`
(`packages/excalidraw/components/Actions.tsx@1118751f:612-724`), which its own comment
calls "the collapsed, popover-driven layout used on tablets": a narrow column of 32px
icon buttons with an 8px gap (`Actions.scss@1118751f:95-179`), each opening a popover.
The rows that travel together are one popover — the oracle's own reason for combining
them (`CombinedShapeProperties`, `CombinedArrowProperties`, `CombinedTextProperties`,
`CombinedExtraActions`).

**DESIGN** — the full inspector is not drawn on a tablet at all. It is 216px wide and as
tall as the screen, over the drawing; the column is 48px wide and as tall as it needs to
be. The oracle's answer for a tablet is the column, and it is the same answer here.

| the oracle's              | here              | what it opens                              |
| ------------------------- | ----------------- | ------------------------------------------ |
| `changeStrokeColor`       | the stroke swatch | the stroke colour picker                   |
| `changeBackgroundColor`   | the fill swatch   | the background colour picker               |
| `CombinedShapeProperties` | one button        | fill, width, stroke style, edges, opacity  |
| `CombinedArrowProperties` | one button        | the arrow's type and its heads             |
| `changeFontFamily`        | one button        | the font list                              |
| `CombinedTextProperties`  | one button        | size, letters (ours), alignment, wrap      |
| — (ours)                  | one button        | Animate: entrance, joint, motion, acts     |
| — (ours)                  | one button        | Scene: a frame's hold and how it gives way |
| `duplicateSelection`      | one button        | —                                          |
| `deleteSelectedElements`  | one button        | —                                          |
| `CombinedExtraActions`    | one button        | angle, layers, mirror, grouping, alignment |

**Rows that change what is selected open beside it, not over it.** As a sheet or a popover
opens, and again if it grows, the board is moved by as much as brings the selection out from
under it, at the same zoom, and by nothing when it is clear of it. One too large for the room
left has its near edge there (`showSelectionBeside`, `engine/style.rs`; `viewportOffsets.ts` › `coveredBy`). Not for the
Animate and Scene rows, which are watched by playing them. `e2e/sceneText.spec.ts`.

The plan is `tabletActions.ts`, and the rows the popovers open are the phone's own
(`ShapeActionRows.svelte`), so a property cannot behave one way on a phone and another
on a tablet.

**DESIGN** — the column sits under the header, and under the tool bar's own row when the
top bar has one (see below). The oracle puts it under the menu button, beside the tool
bar; here the tool bar's row is above it, so the column is below both.

### The tracing picture

While the pen is held and the scene she draws in has a tracing picture, the column and the
phone's dock each have one more button, which shows or hides it: `TracingToggle.svelte`, a
press and not a popover. The tablet's Shape properties popover and the phone's Opacity sheet
have the rest of its rows, under the pen's own Opacity: move or resize, make it ordinary,
remove, and on the tablet alone its Strength ([`tracing.md`](tracing.md)).

### The next piece

While a drawing tool is held and there is a scene to draw in, two more: the next piece, and
the next after a pause (`PieceButton.svelte`), each a press and not a popover, because a hand
on glass has no Enter. A third opens the pause before the piece she is on, to be typed or
dragged, and the offer to play the scene in steps. It is there from the first and disabled
until there are two pieces, so that no button moves under a finger
([`pieces.md`](pieces.md)).

## The tablet's top bar

**DESIGN** — the call the oracle cannot make for us: its top bar holds the menu, the
shapes and the right-hand cluster, and no title and no status chips
(`LayerUI.tsx@1118751f:239-247`), so it has nothing to give way. Ours has both, and
they give way in this order:

1. **the title first** — it is cut short with an ellipsis, down to `TITLE_MIN` (48px),
   which is enough for a word and the ellipsis;
2. **then the status chips** — they fold into one icon whose label is the whole line
   ("Unsaved changes · Shared copy saved"), so the words are still there for the screen
   reader and for the tooltip, and only the room goes.

The Share button keeps its word: it is at the far end of the row, where the space is,
and a button that is only an icon is a button nobody is sure of.

**DESIGN** — and when the row cannot hold the tool bar and the header's two ends
together, the tool bar takes a row of its own below the header. That is the smallest
change that holds: the title and the chips are given their room back and every tool
stays visible. The alternative — a narrower bar, with tools behind a menu — would hide
tools on a device with room to show them, which is the phone's arrangement and not the
tablet's.

The widths are measured, not guessed: the header measures its own parts (the menu, the
title's natural width, the chips' width), the tool bar measures itself, and `topBar.ts`
turns the two into the plan. The tool bar takes its own row when the space beside it is
less than what the ends need — a menu, a title at its minimum and a folded chip on one
side, the Share button and the Help button on the other. With this chrome's 497px bar
that is below about 800px of viewport, and the chips fold into one icon below about
950px; both move a little with the board's title, which is one of the widths the plan
measures.

| the number     | ours | what it decides                                      |
| -------------- | ---- | ---------------------------------------------------- |
| `TITLE_MIN`    | 48   | the width a cut title keeps                          |
| `TITLE_MAX`    | 180  | the title's own width                                |
| `FOLDED_CHIPS` | 28   | the folded chip: one icon, whatever the statuses say |

The desktop is not touched by any of it: at 1280 the plan gives the title its own width,
leaves the chips open and keeps the tool bar in the header's row, which is the layout the
desktop has always had.

## Where each part lives

| part                 | where                                                                               |
| -------------------- | ----------------------------------------------------------------------------------- |
| the form factor      | `apps/web/src/lib/draw-chrome/formFactor.ts` (+ its test)                           |
| the bottom bar       | `apps/web/src/lib/draw-chrome/DrawMobileToolbar.svelte`, plan in `mobileToolbar.ts` |
| the style strip      | `apps/web/src/lib/draw-chrome/DrawMobileActions.svelte`, plan in `mobileActions.ts` |
| the eraser's menu    | `apps/web/src/lib/draw-chrome/EraserMenu.svelte` (`eraser.md`)                      |
| the gestures         | `apps/web/src/lib/draw-chrome/touchGesture.ts` (+ its test)                         |
| the touch wiring     | `DrawSurface.svelte` — the capture-phase listeners on the canvas host               |
| the tablet's panel   | `apps/web/src/lib/draw-chrome/DrawTabletActions.svelte`, plan in `tabletActions.ts` |
| the panel's rows     | `apps/web/src/lib/draw-chrome/ShapeActionRows.svelte`                               |
| Animate and Scene    | `AnimateRows.svelte` (`simple`), `SceneRows.svelte`; the tap in `canvasPick.ts`     |
| the top bar's plan   | `apps/web/src/lib/draw-chrome/topBar.ts` (+ its test)                               |
| the menu's shortcuts | `apps/web/src/lib/draw-chrome/mainMenu.ts` (+ its test)                             |
| the phone's CSS      | `apps/web/src/lib/draw-chrome/draw-chrome.css`, under `.draw-chrome.phone`          |
| the browser tests    | `e2e/mobile.spec.ts`, `e2e/tablet.spec.ts`                                          |

## The browser tests

`e2e/mobile.spec.ts` is the phone's contract: the chrome stays inside the screen and the
bars do not overlap, a rectangle drawn by touch is never covered by chrome, the style
strip changes a stroke colour, a pinch zooms and a two-finger drag pans and neither
draws, a tool tapped straight after a quick drag is taken at the first tap (and Undo
after a stroke undoes it), two fingers and a slow start leave the pen and the eraser
in hand and the stroke whole, a wrong erase is taken back without changing tool, every dialog and menu fits 360px, and the long press opens
the canvas menu with Select. The gestures of a hand are `e2e/hands.ts`, shared with the tablet. The
touch goes through CDP's own input pipeline, so the page sees the same PointerEvents a
real finger produces — a failure means the layout or the input handling changed, never
the viewport or the data. And the Animate and Scene sheets: each row tapped writes its
field — an act's After and its over among them, and the order a picture is drawn in
(`e2e/pictures.ts` › `setsTheOrderByATap`, the one proof the phone and the tablet share) — and the sheet stays open under the
finger; a joint is placed by a tap on the board
after the sheet has shut for it, pinned to what is under it, with nothing else selected
and nothing drawn; Cancel leaves with nothing done; an act is pointed by a tap; the first
motion's Bends and "Only while it is going somewhere" write `stiff` and `going` and leave
the second motion as it was; an act is moved by a tap, the bar saying "Tap where it
goes", and the leg is painted where it went with the sheet shut; a frame's
hold and transition are set; the side a thing is uncovered from and how long a thing stays are tapped and
typed in the Animate sheet, and a scene's rhythm, its step and how everything in it
appears in the Scene sheet; and at 360px no row runs past the sheet.
`e2e/newVideo.spec.ts` holds the video flow on a phone and a tablet: the dialog inside the
screen with nothing running past its side, the scenes made, the strip in the board tab
with no step cut short, and Play with its slider first in a scene's sheet and popover.

`e2e/tablet.spec.ts` is the tablet's: at 768×1024, 1024×768, 820×1180 and 600×960 the
top bar's parts never overlap one another and never leave the screen, the style panel is
the compact column and covers less than a fifteenth of it, and a stroke colour picked in
the column's popover reaches the shape. At 820×1180 by touch: the Animate popover's rows
write their fields, a group is set to move as one, the popover with every row in it is
still on the screen, a joint is placed by a tap, the first motion's Bends and going box
write their two fields, an act is moved by a tap and shown where it went, a frame's
Scene popover sets its hold, and the rows of a cut-out film write theirs — the side a thing is
uncovered from, a stay shown to the hundredth, a scene's rhythm and entrance — with the popover
still on the screen. At 1280×800 the desktop's own chrome is exactly
as it was: the full inspector, where it was, and the tool bar centred in the header's
row.
