<script lang="ts">
  import { getBoardHost } from "../board/host.ts";
  import type { LibraryHost } from "../library/boardLibrary.ts";
  import { LIBRARY_WORDS } from "../library/words.ts";
  import { lookFirstAt } from "../templates/first.ts";
  import { TEMPLATES } from "../templates/index.ts";

  /**
   * The board tab's Library section: a tile for each thing kept in this browser, the newest
   * first, and before them one with a plus while something is selected. A view of
   * `LibrarySession`'s state — what an item is, where it lands and what its picture shows
   * are the session's and the engine's.
   *
   * A tile is a button, so that the keyboard has it: the oracle's cannot be reached by one
   * (`LibraryUnit.tsx@1118751f`). `docs/reference/library.md`.
   *
   * Under her own, the boards that come with the app, each a button that opens the templates'
   * window on it. They are not items: nothing of them is kept, counted or listed with hers.
   */
  let {
    library,
    visible,
    onTemplates,
  }: {
    library: LibraryHost;
    /** Whether the section is unfolded: a folded one is mounted, and reads nothing. */
    visible: boolean;
    /** Opens the templates' window. Unset, the templates are not shown here. */
    onTemplates?: (() => void) | undefined;
  } = $props();

  const words = LIBRARY_WORDS;
  /** Where the templates' pictures are; a page with none of them has no row of them here. */
  const pictures = getBoardHost().templatePicturesHref;
  /**
   * Her own have been read, or could not be. Until then the templates have their room and no
   * button: "Go to Library" gives the keys to the first button the section has, and looks
   * again each frame until there is one (`panelPlaces.ts` › `placeControl`). That is to be her
   * first tile, which comes with the read.
   */
  const read = $derived(library.state.status !== "loading");
  const items = $derived(library.state.items);
  const chosen = $derived(library.state.chosen);

  const onShown = $derived(library.onShown);
  $effect(() => {
    if (!visible) return;
    onShown(true);
    return () => onShown(false);
  });

  /** A picture's address, for as long as the tile shows it: the browser holds it until told. */
  function pictureOf(image: HTMLImageElement, picture: Blob) {
    let url = URL.createObjectURL(picture);
    image.src = url;
    return {
      update(next: Blob): void {
        if (next === picture) return;
        picture = next;
        URL.revokeObjectURL(url);
        url = URL.createObjectURL(next);
        image.src = url;
      },
      destroy: () => URL.revokeObjectURL(url),
    };
  }

  /** The window, on `id` or on its cards: the one way a template goes anywhere from here. */
  function openTemplates(id?: string): void {
    if (id !== undefined) lookFirstAt(id);
    onTemplates?.();
  }
</script>

{#if library.state.status === "failed"}
  <p class="hint" role="alert">{library.state.reason}</p>
  <button type="button" class="retry" onclick={library.onRetry}>{words.retry}</button>
{:else}
  {#if library.state.status === "ready" && items.length === 0 && !library.canAdd}
    <p class="hint">{words.empty} {words.emptyHint}</p>
  {/if}
  <ul class="tiles" aria-label={words.title} aria-busy={library.state.status === "loading"}>
    {#if library.canAdd}
      <li>
        <button
          type="button"
          class="tile add"
          aria-label={words.addTile}
          title={words.addTile}
          onmousedown={(event) => event.preventDefault()}
          onclick={library.onAdd}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>
        </button>
      </li>
    {/if}
    {#if library.state.status === "loading"}
      {#each { length: 4 } as _, at (at)}
        <li class="tile waiting" aria-hidden="true"></li>
      {/each}
    {/if}
    {#each items as item, at (item.id)}
      {@const name = item.unreadable
        ? words.insertUnreadable(at + 1, items.length)
        : words.insert(at + 1, items.length)}
      {@const isChosen = chosen.includes(item.id)}
      <li class:chosen={isChosen}>
        <button
          type="button"
          class="tile"
          class:unreadable={item.unreadable}
          aria-label={name}
          title={name}
          onmousedown={(event) => event.preventDefault()}
          onclick={(event) =>
            event.shiftKey ? library.onChoose(item.id, true) : library.onInsert(item.id)}
        >
          {#if item.unreadable}
            <span>{words.unreadable}</span>
          {:else if item.picture}
            <img use:pictureOf={item.picture} alt="" decoding="async" draggable="false" />
          {/if}
        </button>
        <!--
          `LibraryUnit.tsx@1118751f:81-88`: under the pointer, and always by a finger. The
          label is the room a finger has round it, clear, so that the picture shows.
        -->
        <label>
          <input
            type="checkbox"
            aria-label={words.choose(at + 1, items.length)}
            checked={isChosen}
            onmousedown={(event) => event.preventDefault()}
            onclick={(event) => library.onChoose(item.id, event.shiftKey)}
          />
        </label>
      </li>
    {/each}
  </ul>
  {#if chosen.length > 0}
    <div class="foot chosen">
      <span role="status">{words.chosen(chosen.length)}</span>
      <button type="button" onclick={library.onRemove}>{words.remove}</button>
      <button type="button" onclick={library.onLetGo}>{words.letGo}</button>
    </div>
  {:else if items.length > 0}
    <div class="foot">
      <button type="button" class="quiet" onclick={library.onRemove}>{words.reset}</button>
    </div>
  {/if}
  {#if library.state.status === "loading"}
    <p class="unseen" role="status">{words.reading}</p>
  {/if}
{/if}
<!--
  After her own, in the page as on the screen: the first button of the section is her first
  tile (`read`, above). A group and not a list: the list is hers.
-->
{#if onTemplates && pictures}
  <div class="shipped">
    <p class="sub">
      <span id="library-templates">{words.templates}</span>
      {#if read}
        <button
          type="button"
          class="all"
          onmousedown={(event) => event.preventDefault()}
          onclick={() => openTemplates()}
        >
          {words.allTemplates(TEMPLATES.length)}
          <span aria-hidden="true">›</span>
        </button>
      {/if}
    </p>
    <div class="row" role="group" aria-labelledby="library-templates">
      {#each read ? TEMPLATES : [] as template (template.id)}
        <button
          type="button"
          class="template"
          title={template.description}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => openTemplates(template.id)}
        >
          <!--
            Its room from the start: the panel does not move when the picture comes. Lazy: a
            picture is asked for when it comes on screen, so none is while the section is
            folded or under the fold of the panel, nor those further along the row.
          -->
          <span class="paper">
            <img
              src={`${pictures}/${template.id}.webp`}
              alt=""
              width="104"
              height="70"
              loading="lazy"
              decoding="async"
              draggable="false"
            />
          </span>
          <span class="name">{template.name}</span>
        </button>
      {/each}
    </div>
  </div>
{/if}

<style>
  /* What is said of an empty library, or of one that could not be read: one quiet line. */
  .hint {
    margin: 0 0 8px;
    font-size: 12px;
    line-height: 16px;
    color: var(--muted);
    text-wrap: pretty;
  }

  /* A quiet button: a sunk track, no outline. */
  .retry {
    width: 100%;
    height: 28px;
    padding: 0;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--ink);
    font-size: 12px;
    font-weight: 500;
  }

  .retry:hover {
    background: var(--bg-hover);
  }

  /* Four to a row, as the oracle's, and as many as fit where the panel is wider. */
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--tile, 40px), 1fr));
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* A finger's size, not a pointer's. */
  :global(.draw-chrome:is(.phone, .tablet)) .tiles {
    --tile: 56px;
  }

  @media (any-pointer: coarse) {
    .tiles {
      --tile: 56px;
    }
  }

  /*
    White in both themes: an item is pictured on light paper, and a dark one behind it would
    show as a frame. The oracle turns its pictures over in the dark; ours hold photographs.
  */
  .tile {
    display: grid;
    place-items: center;
    width: 100%;
    aspect-ratio: 1;
    padding: 3px;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: #fff;
  }

  li {
    position: relative;
  }

  li.chosen .tile {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }

  label {
    position: absolute;
    top: 0;
    right: 0;
    padding: 3px 3px 0 0;
  }

  /* Light in both themes, as the paper it is on. */
  input {
    display: block;
    width: 16px;
    height: 16px;
    margin: 0;
    color-scheme: light;
    accent-color: var(--fill);
    cursor: pointer;
    opacity: 0;
  }

  li:is(:hover, :focus-within, .chosen) input {
    opacity: 1;
  }

  input:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }

  :global(.draw-chrome:is(.phone, .tablet)) label {
    padding: 3px 3px 8px 8px;
  }

  :global(.draw-chrome:is(.phone, .tablet)) input {
    width: 14px;
    height: 14px;
    opacity: 1;
  }

  @media (any-pointer: coarse) {
    label {
      padding: 3px 3px 8px 8px;
    }

    input {
      width: 14px;
      height: 14px;
      opacity: 1;
    }
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
    font-size: 12px;
    color: var(--muted);
  }

  /*
    In sight for as long as something is chosen and the section is: at the end of two
    hundred tiles nobody would find it. Out to the panel's edges, as its row of tabs is.
  */
  .foot.chosen {
    position: sticky;
    bottom: -14px;
    z-index: 1;
    margin: 0 -14px;
    padding: 8px 14px 14px;
    /* The panel's own ground: a sheet, which nothing is read through. */
    background: var(--chrome);
  }

  /* And the tile the keys go to stops above it. */
  :global(.draw-panel:has(.foot.chosen)) {
    scroll-padding-bottom: 72px;
  }

  .foot span {
    flex: 1 0 auto;
  }

  .foot button {
    min-height: 28px;
    padding: 0 10px;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--ink);
    font-size: 12px;
    font-weight: 500;
  }

  /* The one that empties the library is the quietest thing here: words, and no ground. */
  .foot button.quiet {
    padding: 0 4px;
    background: transparent;
    color: var(--muted);
  }

  .foot button:hover {
    background: var(--bg-hover);
    color: var(--fg-strong);
  }

  :global(.draw-chrome:is(.phone, .tablet)) :is(.foot button, .retry) {
    min-height: 44px;
  }

  @media (any-pointer: coarse) {
    .foot button,
    .retry {
      min-height: 44px;
    }
  }

  .tile:not(.waiting):hover {
    border-color: var(--accent);
  }

  .tile:focus-visible,
  .foot button:focus-visible,
  .retry:focus-visible,
  .template:focus-visible,
  .all:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* Not a picture: a sunk track, as the panel's other empty places are. */
  .tile.waiting,
  .tile.unreadable {
    border-color: transparent;
    background: var(--track);
    color: var(--ink);
  }

  .tile.add {
    border: 1px dashed var(--muted);
    background: transparent;
    color: var(--muted);
  }

  .tile.add:hover {
    border-color: var(--accent);
    background: var(--track);
    color: var(--fg-strong);
  }

  .tile.unreadable span {
    font-size: 9px;
    line-height: 1.2;
    color: var(--muted);
    overflow-wrap: anywhere;
  }

  img {
    width: 100%;
    height: 100%;
    min-height: 0;
    object-fit: contain;
  }

  svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }

  .unseen {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* ---- the templates, under her own ---- */

  /*
    Its row goes out to the panel's edges, over the panel's own padding. That is paint, and
    not something to scroll to: the board tab is no wider for it, and nothing in here can
    make the panel roll sideways (`e2e/voice.spec.ts` measures the tab).
  */
  .shipped {
    margin-top: 12px;
    contain: layout;
  }

  /* Under a finger its heading is a button's height, which is room enough above it. */
  :global(.draw-chrome:is(.phone, .tablet)) .shipped {
    margin-top: 4px;
  }

  .sub {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 24px;
    margin: 0;
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
  }

  .all {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-height: 24px;
    padding: 0 4px;
    margin-right: -4px;
    border-radius: var(--r-sm);
    font-size: 12px;
    font-weight: 600;
    color: var(--accent-text);
    white-space: nowrap;
  }

  .all:hover {
    background: var(--track);
  }

  /*
    One row, which goes sideways: fourteen pictures in a column would stand between her own
    and the chat. Out to the panel's edges, as the foot is, so that the one cut by the edge
    says there are more. The room round the buttons is their rings'.
  */
  .row {
    display: flex;
    gap: 8px;
    margin: 0 -14px;
    padding: 4px 14px 8px;
    /* Always, and not when there is more than fits: a bar that comes late moves the panel. */
    overflow-x: scroll;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    scroll-padding-inline: 14px;
    scrollbar-width: thin;
  }

  /* The height of a button, before there is one: what is under the row stays where it is. */
  .row::before {
    content: "";
    flex: none;
    height: 102px;
    margin-right: -8px;
  }

  .template {
    display: grid;
    flex: none;
    gap: 4px;
    align-content: start;
    /* Two and a part in a desktop's panel, one and most of a second in a phone's. */
    width: 104px;
    padding: 0;
    border-radius: var(--r-sm);
    text-align: left;
    scroll-snap-align: start;
  }

  /* White in both themes, as a tile is: a template is drawn on light paper. */
  .paper {
    display: block;
    width: 104px;
    height: 70px;
    padding: 3px;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: #fff;
  }

  .template:hover .paper {
    border-color: var(--accent);
  }

  /* Two lines at most, and the room of two for all: the row is one height from the start. */
  .name {
    display: -webkit-box;
    height: 28px;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: 11px;
    font-weight: 500;
    line-height: 14px;
    color: var(--ink);
    overflow-wrap: anywhere;
  }

  /* A finger's size, and the heading's row as tall before the button is there. */
  :global(.draw-chrome:is(.phone, .tablet)) :is(.sub, .all) {
    min-height: 40px;
  }

  :global(.draw-chrome:is(.phone, .tablet)) .all {
    min-width: 44px;
  }

  @media (any-pointer: coarse) {
    .sub,
    .all {
      min-height: 40px;
    }

    .all {
      min-width: 44px;
    }
  }
</style>
