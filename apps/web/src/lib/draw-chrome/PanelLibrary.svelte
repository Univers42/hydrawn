<script lang="ts">
  import type { LibraryHost } from "../library/boardLibrary.ts";
  import { LIBRARY_WORDS } from "../library/words.ts";

  /**
   * The board tab's Library section: a tile for each thing kept in this browser, the newest
   * first, and before them one with a plus while something is selected. A view of
   * `LibrarySession`'s state — what an item is, where it lands and what its picture shows
   * are the session's and the engine's.
   *
   * A tile is a button, so that the keyboard has it: the oracle's cannot be reached by one
   * (`LibraryUnit.tsx@1118751f`). `docs/reference/library.md`.
   */
  let {
    library,
    visible,
  }: {
    library: LibraryHost;
    /** Whether the section is unfolded: a folded one is mounted, and reads nothing. */
    visible: boolean;
  } = $props();

  const words = LIBRARY_WORDS;
  const items = $derived(library.state.items);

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
</script>

{#if library.state.status === "failed"}
  <p class="hint" role="alert">{library.state.reason}</p>
  <button type="button" class="retry" onclick={library.onRetry}>{words.retry}</button>
{:else}
  {#if library.state.status === "ready" && items.length === 0 && !library.canAdd}
    <p class="hint"><strong>{words.empty}</strong><br />{words.emptyHint}</p>
  {/if}
  <!-- `data-ends-edit`: what is being typed is done before a tile acts (`textEditor.ts`). -->
  <ul class="tiles" aria-label={words.title} aria-busy={library.state.status === "loading"}>
    {#if library.canAdd}
      <li>
        <button
          type="button"
          class="tile add"
          aria-label={words.addTile}
          title={words.addTile}
          data-ends-edit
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
      <li>
        <button
          type="button"
          class="tile"
          class:unreadable={item.unreadable}
          aria-label={name}
          title={name}
          data-ends-edit
          onmousedown={(event) => event.preventDefault()}
          onclick={() => library.onInsert(item.id)}
        >
          {#if item.unreadable}
            <span>{words.unreadable}</span>
          {:else if item.picture}
            <img use:pictureOf={item.picture} alt="" decoding="async" draggable="false" />
          {/if}
        </button>
      </li>
    {/each}
  </ul>
  {#if library.state.status === "loading"}
    <p class="unseen" role="status">{words.reading}</p>
  {/if}
{/if}

<style>
  .hint {
    margin: 0 0 8px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  .hint strong {
    color: var(--fg-strong);
  }

  .retry {
    width: 100%;
    height: 28px;
    padding: 0;
    border-radius: 6px;
    color: var(--fg-strong);
    font-size: 12px;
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
    border-radius: 6px;
    background: #fff;
  }

  .tile:not(.waiting):hover {
    border-color: var(--accent);
  }

  .tile:focus-visible,
  .retry:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .tile.add,
  .tile.waiting,
  .tile.unreadable {
    background: var(--bg);
    color: var(--fg-strong);
  }

  .tile.add {
    border-style: dashed;
  }

  .tile.add:hover {
    background: var(--bg-hover);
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
</style>
