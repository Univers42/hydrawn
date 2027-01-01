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
    Eight to a line, so the fifteen take two lines and not three: a line's menu has two of
    these and a screen is only so tall. Each as wide as an eighth of the menu.
  */
  .kinds {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    gap: 3px;
    padding: 0 4px;
  }

  /* A quiet button on its sunk ground; the head in force is tinted and edged. */
  .kinds button {
    height: 28px;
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

  /* A finger's: five to a line, each forty tall and wider than that. */
  @media (pointer: coarse) {
    .kinds {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 4px;
    }

    .kinds button {
      height: 40px;
    }
  }
</style>
