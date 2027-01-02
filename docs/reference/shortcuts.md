# Shortcuts, overlays and the focus

One page for the chrome-wide keyboard architecture: which chord reaches the board, when an
open overlay stops it, and where the focus goes when that overlay closes. It is the page
for anything that is true of _every_ dialog and menu, so the per-area pages
(`docs/reference/palette.md`, `docs/reference/vectorize.md`, …) keep their own behaviour
and point here for the shared rule.

The chords themselves are in `shortcutRegistry.ts` (labels, the table the shortcuts dialog
prints) and `shortcuts.ts` (the pure decisions: `styleShortcut`, `appShortcut`,
`isTextField`, `insideDialog`, `insideOverlay`). The engine owns the canvas keys and the
keymap (`engine/src/host/keys.ts`); nothing below moves a key from the engine or adds one.

Alt+Page Up and Alt+Page Down step inside the presentation of the scene meant. The presentation menu and split dialog own their keys. See [Several presentations on one board](videos.md).

## Where a key goes

A **canvas** key — a tool, a nudge, a z-order chord — reaches the board only while the
board holds the focus. The engine's keyboard rides the focused container and nothing else
(`engine/src/host/keyboardInput.ts:33`, and that file's own header: "so the embedding page
does not steal them"), so a key pressed anywhere else is not seen by it at all. That one
fact is why an open overlay that takes the focus keeps the board's keys on the board, and
why an overlay that takes it and never gives it back leaves the board unreachable from the
keyboard.

**A board that has just opened holds the focus** (`focusHandback.ts` › `keysOnOpening`), as
the oracle's app does: a tool's key works before any click. It is given once, when the engine
is ready: a key pressed while the page still says "Loading board…" is lost. Not when something
has taken the focus already, as an invitation's name box does, nor under a dialog that holds
the page, and not when the board is part
of another page — mounted in it (`packages/board`) or framed by it — whose focus is that
page's to give. There the board has the keys from the first click on it, or the first tool
picked on its bar.

The chrome's own chords are not on that footing, and the difference matters when reading
the guard below: `onAppShortcut` rides on the window (`DrawSurface.svelte:1946`), so it
sees a key wherever the focus is and is kept off an overlay by the guard rather than by the
focus. The style chords and the shape-switch chords ride the chrome root's capture-phase
`onkeydown` (`:1954-1961`), which is inside the same container, so they need the focus as
well as the guard.

`DrawSurface.svelte`'s `keyTarget` (`:472-479`) sorts the press into one of four:

| target       | what it is                                                 | who answers              |
| ------------ | ---------------------------------------------------------- | ------------------------ |
| `textEditor` | the textarea over the text being edited on the board       | the editor               |
| `field`      | any other input, textarea, select or `contenteditable`     | typing                   |
| `overlay`    | inside a `role="dialog"`, a `role="menu"`, or the timeline | the overlay              |
| `board`      | anything else                                              | the board and the engine |

The timeline is no overlay, but answers as one while the focus is inside it: its root says
`data-own-keys` (`insideOwnKeys` in `shortcuts.ts`), so a letter typed on a scene there
picks no tool and an arrow nudges nothing on the board. Undo still works from it.

## The timeline: `Alt+B`

**DESIGN, ours.** `Alt+B`, on `code` like `Alt+Z`, shows and hides the timeline
(`docs/reference/band.md`): `band.toggle` in the registry's Timeline section, `"band"` from
`appShortcut`. It is refused in a field, while presenting and in zen mode, and does nothing
on a phone; a show does not take it for the `B` that blanks the screen. Opened by the key
the timeline takes the focus, and closed it hands it back.

With the focus on one of its scenes, `Alt+←` and `Alt+→` move the scene (`band.move`) and
`Shift+←` and `Shift+→` make it shorter or longer (`band.length`). They are `band.ts` ›
`bandKey`'s, not `appShortcut`'s: on the board the same arrows are the engine's. The rest
of its keys are in `band.md`.

While something in it is dragged, **Escape** gives the drag up, ahead of all the rest of
this page and wherever the focus is: the timeline listens on the window for as long as it
is there.

## The chat: `Alt+C`

**DESIGN, ours.** `Alt+C`, on `code` like `Alt+B`, opens the panel on the
room's chat with the caret in the box, and shuts it for who is writing there already
([`chat.md`](chat.md)): `view.chat` in the registry, `"chat"` from `appShortcut`. With Shift
it stays the oracle's "copy as PNG". On a drawing that is not shared it goes to the offer to
share.

Whose the key is, where something is typed, is one rule (`chat/chatButton.ts` › `chatChord`):

| the key is pressed                                                   | it                                          |
| -------------------------------------------------------------------- | ------------------------------------------- |
| on the board, on a button, with the focus on nothing                 | opens the chat                              |
| in the box she writes in, in the panel (`data-chat-box`)             | shuts the panel, keeps what is half written |
| in the same box pinned on the board                                  | goes to the panel's                         |
| in any other text: the title, a text on the board, a search, a back  | is the text's                               |
| under a window (`aria-modal`), wherever the focus is but in its text | does nothing, and the window keeps its keys |
| while presenting, or held down                                       | does nothing                                |
| in the middle of a character an input method is making               | is the text's                               |

**The character.** With Option a Mac types one for the key: "ç" on a US keyboard, another on
others. In the chat's boxes the key is always taken (`preventDefault`), also where it does
nothing, so none is ever left in a message: there, "ç" is not written with Option+C. In every
other text it is. Who types one there by habit shuts the panel: the message is kept as it was,
but the keys are the board's from then on, and her next letters are its shortcuts. Windows and
Linux type nothing with Alt+C. On a French keyboard there, AltGr is another key: Windows reports
it as Ctrl+Alt, Linux not as Alt, and neither is this chord.

It is read on `code`, the key's place: where C is elsewhere (Dvorak), it is the key where a
QWERTY keyboard has its C.

## Undo, from anywhere

**Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y are the drawing's wherever the focus is, but
for a box that text is typed in, a menu and a modal dialog.** With the board focused the
engine takes them as it always did; anywhere else `onAppShortcut` does, on the window
(`undoFromOutside`, over the pure `historyShortcut` in `shortcuts.ts`), and only when the
engine has not already.

Of the canvas's keys these two alone, and the reason is what they take back: as often as
not a thing the **panel** did. New presentation makes its scenes and opens the board tab, which
takes the focus; Remove the voice takes its own button away; Enter in the Script section
leaves the field, and the focus on nothing. In the first two the key did nothing. In the
third it did worse: a browser with nothing focused gives the key to the last text box typed
in, so the old sentence was back in the field while the scene kept the new one.

- **A field keeps its own undo**, and a slider, a radio or a tick box is not a field for
  this (`isTyping`): nothing is written in one, and a trim just moved is a step like any
  other.
- **Not under a modal** (`aria-modal`, `modalWatch.ts` › `modalOpen`), wherever the focus is: what
  is behind one is not hers to change from it. The board tab is a `role="dialog"` and is not one.
- **Not while presenting**, where nothing is written.

## The keys come home

`keysHome.ts`, one action on the chrome's root. A press of the mouse beside the board
**borrows** the focus, and when the press has done what it does the board has it again:
after a slider, a tick box, a row that can be dragged, a dialog opened and answered with the
mouse. The next letter is then a tool, and Ctrl+Z an undo.

- **Only for somebody who had the keys on the board.** Whoever reached a control with Tab
  keeps her place there, whatever she then presses with the mouse.
- **A text, a list of the browser's own, a page in the board and whatever is open over it
  keep the keys** (`keepsTheKeys`); an overlay opened from the board gives them back to it,
  and not to the button that opened it (`goesHome`, asked by `takeFocus`).
- **A click nobody pressed for** — a screen reader's, a voice's: it counts no presses
  (`event.detail`) — is not the mouse's and moves no focus, whatever was pressed before it.
- The keys go back on the window's `click`, past every handler of the page's own, and after
  the page has drawn what the click changed.
- **The page opens with the keys on the board** (`keysOnOpening`, above) unless something has
  them; a board in a host's page never takes them by itself. A presentation that is left gives
  them back the same way (`boardTakesKeys`).
- **Reached by Tab, the board shows a thin ring just inside its edge** (`data-by-tab`,
  `draw-chrome.css`). Never for the mouse, nor for keys that came home, nor in a show, where
  it would be a frame round the film.

`e2e/keysComeHome.spec.ts` is one test a row; `e2e/contrast.spec.ts` has the ring.

## What Escape does

One step a press, the nearest thing first, in one list (`escapeOrder.ts` › `escapeStep`):

| step      | what is left                                                                  |
| --------- | ----------------------------------------------------------------------------- |
| overlay   | a menu, a list, a picker or a dialog: it hears the key itself                 |
| show      | a voice being recorded, a place being picked, a scene played or looked at     |
| message   | what the board has said                                                       |
| choice    | items of the library that are chosen, with the keys or the pointer over it    |
| home      | the keys come back to the board from a button of the panel; nothing else goes |
| card      | a scene turned over: the selected one, or the last turned (`flip.md`)         |
| selection | the engine's own Escape: a stroke, the tool, the selection                    |
| panel     | the board tab                                                                 |

A colour being picked from the board (`EyeDropper.svelte`) goes before all of them: its sheet
lies over the rest. A tracing picture being adjusted is a selection here, and the engine's.

The words on the back of a scene keep their own Escape too: it leaves them, kept, and the next
one turns the card back.

A text keeps its own Escape, but for one thing: a place being picked, or a scene played or
looked at, is let go from there too, and the cursor stays. The timeline's mark takes no focus
as it is dragged, so a cursor can be left in a sentence behind it. The phone remote's card
with no show on (`remote.md`) is closed from the board and the panel as well, as it is during
a show: it is a dialog that hears a key only with the focus inside it.

The first three are asked in the chrome root's capture phase, ahead of the engine: its
Escape ends in `clear_selection()`, and the row being set would go with the selection. So
leaving a picking or a show **keeps what is selected**.

A picking started from the keyboard hands the focus back to its button if that is still in
the document. One that ends on its click leaves the keys on the board.

These are not in `shortcutRegistry.ts`: the registry lists a chord a person can press at any
time to do a named thing, and these are the way out of a state a button put them in, which
the bar over the board says for itself ("— Esc to cancel").

## Keys for a film

| key                         | what it does                                                                    |
| --------------------------- | ------------------------------------------------------------------------------- |
| M                           | goes to how the selection appears; in that row, to how it moves; there, back    |
| Alt+P                       | plays the scene that is meant and stops it, wherever the focus is but in a text |
| Alt+Shift+P                 | plays the whole film from its first scene                                       |
| Alt+Page Up, Alt+Page Down  | the scene before and after                                                      |
| Alt+R                       | shows the back of the scene that is meant, and its front again (`flip.md`)      |
| Space, while the film plays | pauses it, and goes on (`presentation.md`)                                      |

- **The scene that is meant** is one answer for every key and command (`filmKeys.ts` ›
  `sceneMeant`): the one the camera is on its way to; else the selection's, until she goes to
  another scene with the first still selected; else the one being looked at, which the engine
  says (`sceneInView`: the frame that fills most of the free part of the board). A scene picked
  or looked at in the timeline is gone to in the same sense (`goFromBand`), and one left by
  these keys is brought back by a look there (`band.ts` › `takesView`). With no scene on the
  board a line says so.
- **M** is read by its letter, as it is printed beside the headings, and only on the board
  and in those two rows (`filmKeys.ts` › `animateKey`). It opens what is folded, and scenes that
  were listed come back once something else is selected. With nothing to animate a line says
  what to do: "Select a drawing first, then press M."
- **In a sentence of the script**, Alt+Page Up and Down go to the neighbouring sentence with
  the cursor at its end, and what was written is kept.
- Alt+P does nothing while a voice is recorded, and none of the three while presenting.
- Alt+Shift alone changes the keyboard on some Windows machines, when it is pressed and let
  go with nothing between; with P between, it does not. The list and the menu do the same.

`e2e/filmKeys.spec.ts` presses each.

## Keys on a French keyboard

A chord is read **by what it types or by where it is**, and each says which:

- letters and `/ + ' > <` by what they type: `event.key`;
- the digits of the tools, Ctrl+0, Ctrl+[ and Ctrl+] **by their place** (`event.code`): on a
  French keyboard the digits are shifted and the brackets are behind AltGr. A digit typed
  with Shift on such a keyboard is still that digit;
- Alt+Z by either;
- Alt+R by its place: Alt and a letter type a sign of their own on a Mac.

`engine/src/host/layouts.fixture.ts` holds what each place types on the American, the French
and the French Mac keyboard, and `layouts.test.ts` and `layoutKeys.test.ts` press every chord
on each. **It is a table and not a keyboard**: nobody has pressed them on a real one.

**What is printed is what works here.** The tool bar prints a tool's letter, and its tip both
keys: "Rectangle: R or 2". ⌘ is printed on a Mac only. Ctrl+/ is Ctrl+Shift+: on a French
keyboard, and is printed so where the browser can say what the keyboard types (Chromium,
`layoutKeys.ts`); Firefox and Safari cannot, and print Ctrl+/.

## The keys in a row of choices that can be seen first

A row of the Animate section whose choices are played as they are looked at
(`ChoiceRow.svelte`, `docs/reference/playback.md` › "Seen before it is kept") is a radio
group with **one Tab stop**, on the choice in force. With the focus in it:

| key          | what it does                                                              |
| ------------ | ------------------------------------------------------------------------- |
| ← →          | the choice before and after, round the ends; shown, not kept              |
| ↑ ↓          | the one above and below, where the row has several lines                  |
| Home, End    | the first and the last                                                    |
| a letter     | the next choice that begins with it                                       |
| Enter, Space | keeps the choice; the focus stays                                         |
| Escape       | while one is tried: back to the choice in force. Again: back to the board |

**A choice taken with the mouse gives the board its keys, and the arrows after it go on in
its row** (`arrowGoesOn`), as in every radio group: they moved the drawing. Until the next
press of the mouse or of any other key; an arrow then moves the drawing again.

**Not** the pattern's "the arrows select": there an arrow would be an edit and a step of
undo each. These keys are the row's before they are anything else — `onChoiceKeydown` in
`DrawSurface.svelte` lets the root's capture phase go by for a key `rowTakesKey` says the
row wants — so R in such a row is "the next choice in R" when there is one, and the
rectangle when there is none. As the state of a control they are not in
`shortcutRegistry.ts`. In a tablet's popover the second Escape shuts the popover.

## The eraser's keys, and a tool's menu

**Shift+E** and, with the eraser in hand and nothing selected, **↑ ↓** are the chrome's
(`shortcuts.ts` › `eraserKey`), asked in the root's capture phase ahead of the engine: the
engine reads Shift+E as E, and does nothing with an arrow when nothing is selected. Only on
the board: in the panel or on the tool bar an arrow is the control's own.

**A tool's menu** (`ToolMenu.svelte`; the eraser's is the first) listens on the window in
the capture phase, because a menu opened with the pointer does not take the focus: Escape,
Tab and the arrows are the menu's wherever the focus is — but typing in a field stays
typing — and every other key is work on the board, so it shuts the menu and goes on to the board. What each key does
is `toolMenu.ts`, pure. A key inside another dialog or menu is not looked at.

## Enter: a label, or the next piece

With something selected Enter edits its text or adds its label, as the oracle's does. With
nothing selected that is nothing, and there it is ours: a drawing tool held, **Enter** begins
the next piece of the scene and **Shift+Enter** one after a pause ([`pieces.md`](pieces.md)).
The engine's listener decides it (`host/keys.ts`) and asks the page (`onNextPiece`), which
knows the tools that draw. Not while a press is down, not for a held key, and never ahead of
the Line tool's Enter, which ends its line.

## Escape while a colour is being picked off the board

Shift+S, I and Shift+G (`styleShortcut`, on the board alone) lay a sheet over the canvas that
takes the next press (`EyeDropper.svelte`). Escape takes it away, on the same capture-phase
handler and ahead of the picking above; so do another tool, a press on the chrome, a right
click, and the window losing the focus. The keys stay with the board throughout: the sheet
takes the press and not the focus. A touch screen has a Cancel button in the bar.

**Alt+T** shows or hides the tracing pictures (`tracing.md`), on the same handler: on the board
alone, by `code`, and only while the board holds one.

## The target-relative guard, and what it does not cover

`insideDialog` and `insideOverlay` (`shortcuts.ts`) both ask the same question in two
widths, walking the ancestors of `event.target`:

- `insideDialog` — `[role="dialog"]`. It guards the app chords in `onAppShortcut`
  (`DrawSurface.svelte:1818`): with the shortcuts dialog open, `Ctrl+/` opens nothing on
  top of it and `?` does not stack a second one. Escape is exempt, because Escape is how
  the topmost overlay closes (`DrawModals.svelte`).
- `insideOverlay` — `[role="dialog"], [role="menu"]`. It guards the style chords
  (`styleShortcut`), because a colour picker open inside a menu takes `S` and `G` for its
  own swatches. It also answers `keyTarget`, which is what tells `appShortcut` a press
  landed in a menu — see the note below, because what `appShortcut` then _does_ with that
  answer is the opposite of what `styleShortcut` does.

The guard is deliberately **not** "is an overlay open". It answers _where the key landed_,
and that is the whole of what a DOM event knows. Two consequences, both real:

- a key pressed while the focus sits on a **toolbar button** with a dialog open still
  reaches the board. Closing that wants the open-overlay state `DrawModals.svelte` already
  keeps for Escape, plus a focus trap to go with it — neither is here.
- the **main menu** is a `role="menu"`, so `insideDialog` does not match it and the app
  chords reach it. That is the reason the two widths exist at all. `DrawMainMenu.svelte`
  prints **six** chords beside its own items — `Ctrl+O` (`:193`), `Ctrl+S` (`:204`),
  `Ctrl+Shift+E` (`:215`), `Ctrl+Alt+P` (`:256`), `?` (`:277`) and `Alt+S` (`:314`) — and a
  menu that advertises six chords and then ignores two is worse than one that prints
  nothing. Four of the six are handled inline in `onAppShortcut` and are unaffected by
  `appShortcut` entirely; the other two, `Ctrl+Alt+P` and `Alt+S`, route through it.

> **The menu is a trap for a guard, and it caught this app once.** Zen mode gave
> `appShortcut` a `KeyTarget`, and the first version of that guard answered `"overlay"`
> with `null`. `keyTarget` calls `insideOverlay`, which sees `[role="menu"]` — so both
> `Ctrl+Alt+P` and `Alt+S` silently stopped working, while the menu went on printing them.
> `e2e/shortcuts.spec.ts` could not see it: that test names `Alt+S` in its own comment for
> this exact reason but only presses `Ctrl+O`, the one of the four inline chords with
> something observable. `appShortcut` now guards `field` and `textEditor` only, and
> `zen.test.ts`, `shortcutRegistry.test.ts` and `e2e/zen.spec.ts` all pin the two menu
> chords as live.

`isOwnedElsewhere` (`DrawSurface.svelte:705-709`) is a _third_ copy of the overlay
selector, this one for drop and paste. It is unexported, untested, and omits
`[role="menu"]`. Pre-existing, recorded here rather than fixed: it is not a focus question
and folding it into `insideOverlay` is a change of its own.

## Zen mode: `Alt+Z`

The one chord in the app that is purely about the chrome, and the only one whose guard is
load-bearing rather than tidy.

**The chord.** `Alt+Z`, on `code` rather than `key`, is the oracle's `keyTest` read
literally — `!event[KEYS.CTRL_OR_CMD] && event.altKey && event.code === CODES.Z`
(`actionToggleZenMode.tsx@1118751f:34-35`). Shift is not in that test, so **`Alt+Shift+Z`
toggles it too**; that is the oracle's rule, not an oversight here. The registry entry is
`view.zenMode` in the View section, and `appShortcut` (`shortcuts.ts`) returns `"zen"`.
Nothing in the engine answers the chord: `keys.ts:300` returns `"pass"` for anything with
Alt held, and `handlePlainKeys` has no case for `Z`.

**What it hides** is `zen.ts`'s table — the oracle's own inventory, read off its CSS and
mapped onto this chrome. It is a _distraction reducer_, not a chrome hider, and the
difference is worth stating plainly because `shortkey.md:384` reads the other way:

| surface                                                          | in zen mode | the oracle                                                                                               |
| ---------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------- |
| the top bar — menu trigger, title, Share                         | **kept**    | never takes a zen class (`LayerUI.tsx@1118751f:241-244`)                                                 |
| the tool strip                                                   | **kept**    | the container takes `zen-mode` but the rule hides only two things inside it (`Toolbar.tsx@1118751f:250`) |
| the tools' key hints                                             | **hidden**  | `.ToolIcon__keybinding` and `.HintViewer` (`Toolbar.scss@1118751f:5-10`)                                 |
| the panel — the style rows, and its board tab (ours)             | **hidden**  | `transition-left` → `translate(-999px, 0)` (`LayerUI.tsx@1118751f:253-255`)                              |
| the zoom controls                                                | **kept**    | see the dangling class below (`Footer.tsx@1118751f:40-42`)                                               |
| the timeline, and its button on the zoom bar (ours)              | **hidden**  | none: it has no timeline                                                                                 |
| the undo and redo buttons                                        | **hidden**  | `--transition-bottom` → `translate(0, 92px)` (`Footer.tsx@1118751f:56-58`)                               |
| the canvas, the text being edited, the canvas menu, every dialog | **kept**    | sibling containers, outside every zen rule (`App.tsx@1118751f:2529-2531`)                                |
| the "Exit zen mode" button                                       | **shown**   | `disable-zen-mode`, hidden until `disable-zen-mode--visible` (`Actions.tsx@1118751f:915-931`)            |

Two classes the oracle applies move **nothing**, because its CSS defines no rule for them,
and this app reproduces the behaviour rather than the intention:

- `layer-ui__wrapper__footer-left--transition-left` (`Footer.tsx@1118751f:42`) — the footer
  left holds the zoom actions _and_ the undo/redo row. Only `--transition-bottom` is defined
  (`LayerUI.scss@1118751f:63-65`), and it is on the undo/redo row. So zen mode takes undo
  and redo and leaves the zoom controls, which is why this app's `DrawZoomBar` loses exactly
  its undo/redo buttons and keeps the rest.
- `MenuTrigger`'s `zen-mode-transition` (`DropdownMenuTrigger.tsx@1118751f:19-26`) carries no
  direction at all, so the dropdown triggers do not move either.

`zen-mode-visibility` (`styles.scss@1118751f:665-679`) is dead CSS in the oracle — no TSX
uses it. Nothing here uses it either.

**One divergence this app makes on purpose.** The oracle also _withholds_ the action on a
phone: `actionToggleZenMode.tsx@1118751f:28-33` gates it on
`app.editorInterface.formFactor !== "phone"`, so on a phone Excalidraw has no Zen mode item
and the chord does nothing. This app has one layout for every form factor and no
`formFactor` at all, so the chord and the palette command are offered everywhere. Recorded
as a `ponytail:` note in `zen.ts`; a phone layout is a design decision, not a parity fix.

**The guard, and why the exit button is not decoration.** `appShortcut` takes the same
`KeyTarget` `styleShortcut` already takes and declines `field` and `textEditor` before it
looks at the key. That is the oracle's rule with a different name: its key dispatch is
wrapped whole in `if (!isInputLike(event.target))` (`App.tsx@1118751f:5516`), and ours is
`isTextField`/`insideDialog` (`shortcuts.ts:41`, `:84`). So `Alt+Z` typed into a text box or
a board title does nothing, and an open **dialog** stops it one level down, at
`insideDialog` in `onAppShortcut`. A **menu** does not, on purpose — see the trap note
above. Which is also why the exit button has to exist: a person part-way through a sentence
cannot press the chord to get out, and a feature that hides the chrome must not be able to
strand anyone who cannot see the key. The button appears only while the flag is on, bottom
right, and is the oracle's own answer to the same problem.

**Zen mode is refused while presenting, and that is a deliberate divergence.** `Alt+Z`
carries `&& !presenting`, the same guard the Present chord carries one line above it in
`appShortcut`. Presenting hides the exit button, the palette and the main menu, so a flag set
from in there would be on with no visible way to clear it — and the only key that clears it
would be the one that no longer reaches. The oracle does not make this distinction, because
its chrome stays reachable in its own presentation mode. Zen mode entered _before_ Present
survives the round trip: the button is hidden while the slides are up and is back on
leaving, and the chrome comes back still in zen.

## Focus

`takeFocus` (`focusHandback.ts`) is one function for the pair an overlay owes: focus
`into` on open, hand the focus back to the element captured on mount when it closes. It
is the oracle's own pair — `document.activeElement` captured on mount and `.focus()`ed from
`onClose` (`Dialog.tsx@1118751f:52`, `:99-104`), matching its take
(`Dialog.tsx@1118751f:63-68`, `Popover.tsx@1118751f:44-50`).

Nineteen overlays in this app. Seventeen focus themselves on open and hand it back:

| overlay                | takes the focus on                   | the hand-back lands on                                                          |
| ---------------------- | ------------------------------------ | ------------------------------------------------------------------------------- |
| `DrawMainMenu`         | the menu root                        | the board; the trigger, for whoever Tabbed to it                                |
| `DrawContextMenu`      | the menu root                        | the board                                                                       |
| `DrawCommandPalette`   | the combobox                         | the board, unless a command opened a dialog                                     |
| `DrawExportModal`      | the card                             | where it came from — the board, opened from the board                           |
| `DrawShortcutsDialog`  | the card                             | the board                                                                       |
| `DrawTemplatesModal`   | the card — see below                 | the board or the menu's trigger — see below                                     |
| `DrawShareModal`       | the card                             | the board                                                                       |
| `DrawAiConnectModal`   | its first button                     | the board or the menu's trigger — see below                                     |
| `DrawMermaidModal`     | the textarea                         | the board                                                                       |
| `VectorizeDialog`      | the card                             | the board — whatever opened it (the canvas menu or the palette) is gone by then |
| the panel's board tab  | the first scene                      | the board or the menu's trigger — see below                                     |
| `DrawVideoModal`       | the script field                     | the board or the menu's trigger — see below                                     |
| `InspectorColorPicker` | the picker                           | the text being typed, else the board                                            |
| `InspectorFontPicker`  | the search field                     | the text being typed, else the board                                            |
| `CollabInvite`         | the name field                       | the board — and it keeps the focus inside itself until it is answered           |
| `DrawRemoteCard`       | the digits' box, or its first button | the presenting bar — see "The phone remote's card"                              |
| `ConfirmDialog`        | Cancel                               | the board — Escape and the backdrop are Cancel; keys pressed in it stop there   |

The drawing's name in the header is no overlay, and follows the same rule. The press or the
Enter that opens its field puts the focus in it with the whole name chosen; Enter keeps the name
and Escape the old one, and then the keys are the board's again, or the name's button's for
whoever opened it there with a key (`DrawHeader.svelte`; `e2e/renameBoard.spec.ts`). Which it was
is read from the click, not from the focus: a mouse's press puts the focus on the button too, and
in a host's page, where the board does not take the focus on opening, nothing else tells them
apart (`packages/board/e2e/mount.spec.ts`). Left by a press
elsewhere or by Tab, what was typed is kept and the focus is where it was put. While it is open
it is a field, and no key of the board's is heard.

Either Share dialog puts the focus in its name field instead, for someone who has never
chosen a name (`OwnProfileRow.svelte`). The board tab lands on its first scene that is on
screen: with the Scenes section folded — as it is on the Script step — the tab itself
takes the focus, and the panel is put back at its top.

The export, templates, share, AI-connect, mermaid and path overlays are opened from the main menu by
`pick`, which runs the action and _then_ closes the menu (`:91-95`), so the menu is on its
way out as the dialog mounts. The captured element is either the departing menu item —
which the fallback below sends to the board — or the trigger the menu's own hand-back just
focused. No test asserts which, and the keyboard does not care: while the dialog is open
the card holds the focus either way, and once it closes the next key reaches whatever was
handed back.

Two take no focus on open, on purpose or as a known gap:

- **the More tools menu** (`DrawToolbar.svelte`) — the trigger's `holdFocus` calls
  `preventDefault` on mousedown (`:42-44`, wired at `:84` and `:116`), so the button never
  takes the focus, and the menu itself is never focused (`:112-127`, `:129-130`) — only an
  arrow key inside it moves the focus, which is a known limit below. The board keeps it,
  which is what the menu is for: every tool in it is one key away whether it is open,
  closed or never discovered. Escape is the one path that moves the focus, to the trigger
  (`:56-61`).
- **`DrawEmbedModal`** — its input carries `autofocus`, which a browser honours only for
  what was in the page as it loaded, so the dialog focuses nothing. That is BUNNY.md
  §10 Phase 1.5, still open.

Asserted in `e2e/shortcuts.spec.ts` (the export dialog, the shortcuts dialog and the
canvas menu: the board has the focus, the overlay takes it, Escape gives it back, the next
key is the board's) and in `e2e/share.spec.ts` and `e2e/templates.spec.ts` for the take.

### The templates' window

Five things of its own (`DrawTemplatesModal.svelte`, `TemplateGallery.svelte`), asserted in
`e2e/templates.spec.ts`:

- **It takes the focus on its card, not on its search box**, which on a phone would bring up
  the keyboard over the templates. Opened on a template, from the Library's row
  ([`library.md`](library.md) › "The templates in it"), it takes it on the large view instead,
  the region named after that template, as after Enter on its card: Escape then goes to that
  template's card, and a second one shuts the window and gives the focus back to the button
  that was pressed (`e2e/libraryTemplates.spec.ts`). Tab goes round the window and not behind it
  (`focusHandback.ts` › `tabStaysIn`), and a press beside the window leaves the focus in it: with
  the focus on nothing, `Alt+C` opened the chat behind it (`e2e/templatesChat.spec.ts`).
- **Escape has two steps.** From a large template it goes back to the cards, with the focus on
  that template's card and the search as it was; from the cards it shuts the window. The one
  Escape handler in `DrawModals.svelte` asks the window first (`back`).
- **Among the cards, ← → ↑ ↓, Home and End** go to the card that lies there (`choiceRow.ts` ›
  `choiceForKey`). Each card is a stop of Tab as well.
- **The window and the large view take the focus with no ring**: each is a container that is read
  out and from which the next Tab goes on, and not a control. Everything that is pressed has one.
- **← and →** turn to the previous and the next template in the large view. While the picture
  is at full size they scroll it instead.

### The phone remote's card

`DrawRemoteCard` is up during a show, when every key but Tab is the show's. Whose a key is
while it is there is `presentRun.ts` › `remoteKey`:

| the focus is on                                  | key                                          | it                              |
| ------------------------------------------------ | -------------------------------------------- | ------------------------------- |
| anywhere, the slide included                     | Escape                                       | closes the card, not the show   |
| anywhere, while a number is asked for            | a digit, Backspace, Delete                   | goes to the box, with the focus |
| the box, or the card just after the right number | Enter, Space                                 | does nothing                    |
| a button of the card, or the bar's phone button  | Enter, Space                                 | presses it                      |
| anywhere                                         | every other: Page Down, the arrows, `B`, `W` | is the show's, as a clicker's   |

A digit is one by its place too (`keyForRemote`): the row above the letters types `& é " '` on
a French keyboard, and the phone's number is typed there without Shift.

Tab goes round the card and the bar (`nextStop`), and never to the board behind them.

It hands the focus to the bar and not to the phone button that opened it: Space there would
open it again instead of moving to the next slide. In fullscreen the browser keeps Escape for
itself, and the show ends, card or not. The remote has no chord of its own; the command
palette has it by name.

### After a field of the panel

A number typed in the panel — a font size, an angle, a scene's "Stays for", an act's "After" —
leaves the keys with the board and the selection as it was (`focusHandback.ts` › `fieldDone`,
first thing after the picking in the chrome root's capture-phase `onkeydown`):

- **Enter** takes the value. The oracle's rule: `handleInputValue(…); app.focusContainer()`
  (`Stats/DragInput.tsx@1118751f:372-380`).
- **Escape** puts back the value the field had when she entered it, through the field's own
  handlers and only as far as it had gone: a row that shows a value while it is typed (an act's
  Turn) is shown the old one, and one whose arrow keys had already written is written back. What
  was only typed is only untyped — a field may show a value nobody chose, a scene's length worked
  out from its words, and writing it down would choose it. The oracle's field has no Escape.
- **A press anywhere else** takes the value first (`pressedAway`). On the board, as the press
  lands: the browser moves the focus only after it has been heard, and by then the board had
  selected what was pressed, and the value was written on that. On a panel button, as it is
  clicked: a press there moves no focus at all, so the button did its work without the value
  beside it — and not as the press lands, because a value taken then can add a row above the
  button, and the click is lost.

**A slider gives the keys back when it is let go** (`sliderPressed`): it kept the focus the
press gave it, and there Ctrl+Z, Delete and the arrows did nothing to the drawing just changed.
One come to by Tab keeps it, for its own arrow keys. A click on the board that only leaves a
field or a slider leaves no dot with the pen in hand (`drawing.md` › A tap is a dot).

**A comma is a decimal point.** The panel's number fields are text fields with the role of a
number field (`numberField.ts`): a browser's own drops a comma it was not told of, so 12,5
became 125. The arrow keys step them as before; what is no number is put back.

The hand-back is for the panel's `number` and `text` inputs on every form of the panel. What answers its own
Enter and Escape is marked `data-own-keys` and left alone: the colour picker, the font picker and
the board tab. Not "anything in a `role="dialog"`": a tablet's popover and a phone's sheet are
dialogs, and hold every row there is. A `<textarea>` keeps its Enter.

Until 2026-12-30 Enter kept the focus in the field, on purpose for an act that moves in the list,
and every chord after a typed value was typing. **UNKNOWN**: whether a tablet's on-screen
keyboard closes when the field is left; no device was tried.

Tests: `focusHandback.test.ts`, `numberField.test.ts`, `e2e/numberFields.spec.ts`,
`e2e/keysAfterPanelField.spec.ts`, `e2e/rigPanel.spec.ts` ›
an act moved in time.

### The hand-back when there is nowhere to go

`takeFocus` restores the captured element when it is still in the document, and otherwise
falls to `giveKeysBack` (`textEditor.ts:257-261`): the text being typed, else the board.
Two cases reach the fallback — the focus was on `<body>` when the overlay opened, or the
captured control went away with the overlay that opened this one, as the palette's input
does when a palette command opens a dialog. The oracle calls `.focus()` on a
`lastActiveElement` it never checks is still in the document, which in a browser is a call
on a detached node and no focus at all. `giveKeysBack` is this app's own rule that the
next key is a board key, reused rather than a second opinion invented here.

## Known limits

- **No focus trap in most overlays.** Tab walks out of them, where the oracle cycles inside
  (`Dialog.tsx@1118751f:70-94`, `Popover.tsx@1118751f:52-80`). `CollabInvite` and
  `DrawTemplatesModal` keep it, with `focusHandback.ts` › `tabStaysIn`, and `DrawRemoteCard`
  in its own way. This is why the registry's focus-management rule is a `gap`.
- **Opened from its button by the keyboard, the main menu hands the focus back to the
  button.** Whoever Tabbed there is there again; one more Escape is the board. Opened with
  the mouse it hands the keys to the board ("The keys come home").
- **The More tools menu's arrow keys take the focus and nothing gives it back.**
  `onMenuKeydown` focuses a `.menu-item` (`DrawToolbar.svelte:64-69`) and the only
  hand-off is its own Escape branch, so a menu dismissed by a press outside leaves the
  focus on a node that is being removed. Unlike the other two menus, no test opens it and
  presses an arrow key — the registry's menu-navigation rule says so — so this is read
  from the code, not observed.
- **A key pressed on a toolbar button with a dialog open still reaches the board.** The
  guard is target-relative; see above.
- **Zen mode's decision is unit-tested; its effect on the DOM is tested in a browser.** The
  web suite runs in vitest's `node` environment over `src/**/*.test.ts`
  (`apps/web/vite.config.ts`), so no Svelte component is rendered and no CSS is applied —
  and adding jsdom would be a new dependency. `zen.test.ts` proves the inventory, the
  chord and the guard, because `chromeVisible` is what the template reads.
  `e2e/zen.spec.ts` covers what that cannot: that the `{#if}`s in `DrawSurface.svelte`,
  `DrawZoomBar.svelte` and `DrawToolbar.svelte` are wired to the table, that the canvas and
  the scene survive, and that the exit button is legible rather than inheriting the chrome's
  button reset. **It was written and typechecked a round before it was ever executed, and
  two of its seven cases were red on their first run** — the text editor was opened with
  `press("t")` when the tool's key is `8`, and a case asserted the style inspector, which
  is gated on the hover rather than on zen. Both are fixed; it now passes 7/7 in
  `mcr.microsoft.com/playwright:v1.63.0-noble`, twice, with no page reload or HMR event in
  either log, and `e2e/shortcuts.spec.ts` is 60/60 beside it. A spec that has not been run
  is not evidence, whatever the registry names it beside.
- **That last one was a real defect, and the irony is not lost.** A bare `.exit-zen-mode` at
  (0,1,0) loses to `.draw-chrome button` at (0,1,1) on padding, background, border, colour
  and — through that rule's `font: inherit` shorthand — size and weight, so the one control
  that has to be legible rendered as 16px body text on no background. A jsdom cascade check
  found it; a unit test could not have, and neither could a review that read the CSS without
  computing the cascade. It is scoped `.draw-chrome button.exit-zen-mode` now, and
  `e2e/zen.spec.ts` reads the three computed values back.
- **The exit button is hidden while presenting, and zen cannot be entered from there.** A
  deliberate divergence, recorded above: the chord carries `&& !presenting` because
  presenting hides every way out of the flag. The cost is that zen mode cannot be turned on
  or off by keyboard during a presentation, and the oracle allows both.
- **No shared dialog component.** Each overlay is its own `<div class="modal-backdrop"
role="dialog">`, its own Escape is one handler in `DrawModals.svelte` rather than one
  per dialog, and the focus pair (`takeFocus`) is what ten of the eleven dialogs now
  share, with nothing else factored out. The eleven independent
  `role="dialog"` sites are `DrawCommandPalette`, `DrawEmbedModal`, `DrawExportModal`,
  `DrawMermaidModal`, `DrawInspector` (its board tab), `DrawShareModal`, `DrawShortcutsDialog`,
  `DrawTemplatesModal`, `InspectorColorPicker`, `InspectorFontPicker` and
  `VectorizeDialog`.
  So "the dialog" is never a single thing to fix, and an overlay added in a new place
  starts with no focus on open and no hand-back.
