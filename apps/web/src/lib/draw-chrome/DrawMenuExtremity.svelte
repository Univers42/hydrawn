<script lang="ts">
  import type { Arrowhead } from "@osionos/draw-engine/types";
  import { ARROWHEAD_GLYPH, ARROWHEAD_KINDS, ARROWHEAD_LABEL } from "./menu.ts";

  let {
    title,
    active,
    onSelect,
  }: {
    title: string;
    active: Arrowhead;
    onSelect: (kind: Arrowhead) => void;
  } = $props();
</script>

<div class="extremity">
  <div class="cap">{title}</div>
  <div class="kinds">
    {#each ARROWHEAD_KINDS as kind (kind)}
      <button
        type="button"
        aria-label={`${title}: ${ARROWHEAD_LABEL[kind]}`}
        aria-pressed={active === kind}
        title={ARROWHEAD_LABEL[kind]}
        class:on={active === kind}
        onclick={() => onSelect(kind)}
      >
        {ARROWHEAD_GLYPH[kind]}
      </button>
    {/each}
  </div>
</div>

<style>
  /*
    As wide as the menu it is in and no wider: fifteen heads in a line would make the menu
    as wide as the fifteen. `min-width` gives it the menu's width back once the rows have
    said what that is.
  */
  .extremity {
    /* How many heads to a line, how tall each is, and the room between two: for a
       pointer here, and said again below for a finger. */
    --heads: 8;
    --head: 28px;
    --head-gap: 3px;
    width: 0;
    min-width: 100%;
    box-sizing: border-box;
    padding: 0 4px 6px;
  }

  /* The name of a group, as the main menu writes one. */
  .cap {
    display: flex;
    align-items: center;
    height: 24px;
    padding: 0 6px;
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
  }

  /*
    Eight to a line under a pointer (`--heads`), so the fifteen take two lines and not
    three: a line's menu has two of these and a screen is only so tall. Each as wide as its
    share of the menu.
  */
  .kinds {
    display: grid;
    grid-template-columns: repeat(var(--heads), minmax(0, 1fr));
    gap: var(--head-gap);
    padding: 0 4px;
  }

  /* A quiet button on its sunk ground; the head in force is tinted and edged. */
  .kinds button {
    height: var(--head);
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: var(--track);
    font-size: 14px;
  }

  /* Under a pointer only: a finger would leave the one it lifted from lit
     (`DrawContextMenu.svelte`). */
  @media (hover: hover) {
    .kinds button:hover {
      background: var(--bg-hover);
    }
  }

  .kinds button:active {
    background: var(--bg-hover);
  }

  .kinds button.on {
    border-color: var(--accent);
    color: var(--accent-text);
    background: var(--accent-subtle);
  }

  .kinds button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /*
    A finger's: five to a line, each forty tall and as wide as its fifth of the line. That
    is wider than it is tall where the rows carry their chords, and a little narrower on a
    phone, whose menu prints none and is at its least width (`DrawContextMenu.svelte` ›
    `.menu`, `min-width`).

    Said twice, as the menu says its rows twice (`DrawContextMenu.svelte` › `--row`): where
    the pointer is a finger, and where the menu is a phone's whatever the pointer is. A
    phone's form is the board's own box (`formFactor.ts`), so a narrow window on a desktop
    has a phone's rows under a mouse, and these stand beside them
    (`e2e/menuGroups.spec.ts`).
  */
  @media (pointer: coarse) {
    .extremity {
      --heads: 5;
      --head: 40px;
      --head-gap: 4px;
    }
  }

  :global(.menu.phone) .extremity {
    --heads: 5;
    --head: 40px;
    --head-gap: 4px;
  }
</style>
