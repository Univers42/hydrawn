# The library

`CLAUDE.md` points here. A drawing kept once and put into any drawing of this browser: a
character with its joints, a tree, a logo. Ported from Excalidraw's library at the pinned
`1118751f`; every place we do otherwise is under "Where we differ, and why".

## What a person does

- **Keep something.** Select it, then "Add to library" in its menu (after the groups, before
  Lock) or in Find a command. "Added to library" is said, and it stays selected. Or press the
  tile with a plus, the first of the panel's **Library** section while something is selected:
  that one lets go of the selection (`LibraryMenu.tsx@1118751f:327-333`).
- **Put it in a drawing.** Open the Board panel, unfold Library, press the tile — or Enter on
  it. It lands in the middle of the board, selected, as one step of undo, and the keys are the
  board's: Delete takes it away again. On a phone the panel, which lies over the drawing,
  shuts.
- **Take several.** The box on a tile chooses it: there under the pointer, always there by a
  finger. Shift with a press on a tile or a box takes everything from the last one chosen to
  this one. A press on a chosen tile puts all of them in, side by side in one step of undo; a
  press on another puts that one in. They stay chosen until Escape or "Let go", or until the
  section leaves the screen: folded, or its panel shut, as the oracle's choice goes with its
  sidebar (`LibraryMenu.tsx@1118751f:270`). Escape first closes what is open over the board, ends
  a show and puts away a message that is still up; then it lets go of the choice, before the keys,
  the selection or the panel (`escapeOrder.ts`). What is said after an add is such a message, for
  five seconds.
- **Throw it away.** "Remove" takes the chosen ones, "Reset library" everything. Both ask first.
  What is in a drawing already stays there. While something is chosen, "Remove" and "Let go"
  stay in sight at the foot of the panel, however long the list.
- **Find it again.** It is there after a reload and in every other drawing opened in this
  browser. A tab shown again, or a window given the focus, has what another one added
  (`excalidraw-app/App.tsx@1118751f:660-676`). "Go to Library" is in Find a
  command: it gives the keys to her first tile, or with none kept to "See all 14".

The newest is first. A tile's picture is on white in both themes.

## The templates in it

Under her own items the section has the boards that come with the app
([`templates.md`](templates.md)), so that it is never empty: a row named **Templates**, one
button each, a small picture over its name, in the gallery's order. The row goes sideways, and
the one cut by the panel's edge says there are more. Beside its name, **See all 14** opens the
templates' window on its cards.

- **A press opens the templates' window on that one**, large, with the keys on it: ← and →
  turn to the next, Escape goes to the cards and then shuts the window, and the keys come back
  to the button that was pressed. What goes on the board, and how, is the window's two choices.
- **It puts nothing on the board by itself**, and fetches no scene: looking makes nothing, as
  in the window.
- **A template is not an item.** It is never written to the library's store, so it is not
  counted in "item 2 of 5", cannot be chosen, and "Remove" and "Reset library" cannot take it.
  The list is hers alone: the templates are a group of buttons beside it, and the one line said
  of an empty library is still said.
- **Its pictures are the app's own files** (`static/templates/<id>.webp`, the window's cards),
  asked for when they come on screen: none while the section is folded or under the fold of the
  panel, and those further along the row when it is turned to them (`loading="lazy"`). Each has
  its room from the start, so nothing under the row moves when one comes.
- **Not before her own are read.** Until the first read of the store the row has its room and no
  button: "Go to Library" gives the keys to the first button of the section, which is to be her
  first tile (`panelPlaces.ts` › `placeControl`).
- **It makes nothing wider.** The row goes out to the panel's two edges, over the panel's own
  padding, and rolls inside itself. That reach is paint, and not something to scroll to
  (`PanelLibrary.svelte` › `.shipped`, `contain: layout`): the board tab is no wider for it and
  the panel does not roll sideways, on a desktop or on the narrowest phone
  (`e2e/libraryTemplates.spec.ts`; `e2e/voice.spec.ts` measures the tab on a phone). The foot
  that stays in sight while something is chosen goes out to the same edges without that line:
  the tab then measures wider than it shows, though the panel does not roll either.
- **Where there is no library there are no templates in it**: the row is a part of the section.
  Nor is it there in a page that has no pictures of them (`templatePicturesHref` unset): the
  window's gallery already is the list of their names.

Which one the window opens on is said by the button and heard once by the window
(`templates/first.ts`), as a new drawing's first look is (`templates/whole.ts`): the menu's
"Templates…" opens on the cards as before.

## What an item is

The text a copy makes (`engine/library.rs` › `selection_item`): the elements as drawn, with
their labels and what a selected frame holds, pictures, sounds, joints, gestures, motions,
groups and all. There is one way in, the paste's (`clipboard.rs` › `place_json`), so what a
paste keeps an insert keeps: every id is new, each copy is pinned to its own body, and an
arrow lets go of a shape that did not come. Neither touches the clipboard: nobody copied
anything.

What follows from its being a paste, and may surprise:

- a locked thing stays locked, and a locked scene takes an insert;
- an entrance's place in the order and its wait are written again for the scene it lands in
  (`engine/pieces.rs` › `settle_pieces`);
- a joint whose other half was not kept holds on to it if the drawing it lands in is the one
  that has it, as a second arm pasted beside the first does;
- a tracing picture is left out. Alone, there is nothing to keep, and that is said.

Where it lands is measured by what is drawn, turned parts as they stand (`scene_outline_bounds`,
the oracle's `getCommonBounds`): a body with an arm on end is in the middle of the board, not the
box that arm would have lying down. A paste is centred by the same.

Several are laid on a grid, as many to a row as there are rows or one more, 50 apart, each in the
middle of its cell (`on_a_grid`, from `data/library.ts@1118751f:405-495`), and the whole is
centred. Each is copied by itself first, so a joint never reaches from one into another. When one
cannot be read none goes in: half of what was asked for is not it.

## Its picture

A PNG on light paper, at most 480 px, made by the engine from a board that holds the item and
nothing else (`item_board`): painted by the drawing's own engine it would take the name of any
scene that lies in the same place. Made as the item is added, and kept with it.

The pictures in it are decoded for it alone, and let go of once it is painted. They go by their id
and what is in them (`thumbnail_id`): an item keeps the ids it was drawn with, and two files that
began as one drawing have one id for two pictures. What is kept ready for the open board stays
(`wasm/pictures.rs` › `item_ready`). A browser with no canvas to give makes no picture, and that is
no fault of the item: it is kept, and can be inserted.

An item kept while a show ran, a film was made or the board recorded has none: decoding and painting
one is time taken from them. Its picture is made while the section is looked at, and is not written back — a write
could put back an item another tab has removed.

## Where it is kept

This browser's IndexedDB, in a database of its own, `hydrawn-library` (`idb/slugDb.ts` says why
not the drawings'), one row an item:
`{ slug: "library", id, created, status: "unpublished", item: Blob, picture: Blob | null }`.
The item is a Blob, so a list of the library reads handles and not megabytes. One row an item,
so two tabs adding at once keep both, and a removal names the rows it takes: what another tab added
meanwhile stays. "Reset library" is the one that takes everything there is.

**Nothing leaves the browser.** Not to the server, not to the online copy, not to the people in
the room: they get the elements that are inserted, as they get anything drawn
(`e2e/public/nothingLeaves.spec.ts`, `e2e/library.spec.ts`). It also means that clearing this
site's data clears the library, and that another browser has another one. The first add asks the
browser to keep the site's data for good (`navigator.storage.persist`), which it may refuse.

What went wrong is said over the board, and the item is not shown as added: no room left, a
browser with no database (some private windows), anything else. An item that cannot be read has
a tile that says so and inserts nothing; the others are not touched by it.

## Which module owns what

| what                                                         | where                             |
| ------------------------------------------------------------ | --------------------------------- |
| what an item takes, where it lands, the board of its picture | `engine/…/src/engine/library.rs`  |
| the rows                                                     | `library/libraryStore.ts`         |
| every decision between a press and the kept row              | `library/session.ts`              |
| which items are chosen, and what a press on one puts in      | `library/choice.ts`               |
| the browser and the engine, named once                       | `library/boardLibrary.ts`         |
| every sentence                                               | `library/words.ts`                |
| the tiles, and the row of templates under them               | `draw-chrome/PanelLibrary.svelte` |
| which template the window opens on                           | `templates/first.ts`              |

The store is passed in: the route `/boards/[slug]` gives it to `Board.svelte`, which gives it to
`DrawSurface.svelte`. With none, there is no section, no menu row and no command.

The panel's other buttons leave a text being typed open. A tile takes the drawing as it stands or
puts something on it, so the text is done first (`DrawTextEditor.svelte` › `end`), and with the
plus what it was written in stays selected, to be taken with it.

## Where we differ, and why

- **A piece that crosses the edge of a scene is not in it.** What is inserted joins a scene when
  it lies wholly inside, with its whole group, as a paste here does (`scene/frame.rs` ›
  `FrameOwners`). The oracle joins whatever overlaps
  (`packages/element/src/frame.ts@1118751f:450-501`). So a character with an arm past the edge
  is in no scene, and is not in the film. It is one rule for paste, duplicate and library, and
  changing it is the owner's decision.
- **Pictures are kept.** The oracle refuses an item with one ("Support for adding images to the
  library coming soon!", `locales/en.json:316`), because its items have no place for the bytes.
  Ours are in the element.
- **Embeds are refused**, in the oracle's words (`actionAddToLibrary.ts@1118751f:20-30`).
- **The drawn look stays.** The oracle gives an inserted item new seeds, so its hand-drawn lines
  come out otherwise each time. A character has to look the same in every scene.
- **Several things kept together are not grouped on the way in**, as in the oracle. Group them
  first to have them move as one.
- **A full browser adds nothing.** The oracle shows the item and loses it at the next reload.
- **A database of its own**, and not a new version of the drawings': an old tab can block that
  upgrade.
- **No order by hand**, as in the oracle, which has none either. The newest is first.
- **One list, and the app's templates beside it.** The oracle has two lists, its own and the
  ones from its site; the row's `status` is kept for the file they are exchanged by, and is not
  shown. Ours has the boards that come with the app under hers, as a door to their window and not
  as items ("The templates in it").
- **One light picture on a light tile, in both themes.** The oracle turns its pictures over in
  the dark, which would make negatives of photographs.
- **Not in the board library** (`packages/board`): the storage there is the host page's. A host
  that wants one passes a store to `Board.svelte`; `mountBoard` has no option for it yet.
- **"Add to library" in Find a command** is ours. The oracle has the menu row alone.
- **The tile with a plus shows a plus.** The oracle's shows the selection, live, which is a
  picture painted again at each change of it.
- **Tiles are buttons**, reached and pressed by the keyboard. The oracle's are not.
- **"Remove" and "Reset library" are under the tiles.** The oracle has them in a menu behind three
  dots. There is a "Let go" beside them, for a finger, which has no Escape.
- **No shortcut.** The oracle took its own away (`CHANGELOG.md@1118751f:1747`).
- **No libraries from the web.** Nothing here goes out to fetch one. A template's picture and
  scene are files of the app itself.

## Limits

- An item cannot be named or searched for yet, nor saved to a file or read from one, and a tile
  cannot be dragged onto the board. An item removed is gone: there is no undo for the library.
- The picture is made in one go: an item of thousands of strokes stops the page while it is.
- A library is not counted in the size of a drawing, and the server's limits on one save are
  what stops a very large insert there, as they stop a very large paste.
