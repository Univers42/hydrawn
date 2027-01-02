<script lang="ts">
  import { filmControls } from "./filmUi.ts";
  import { FILMS_WORDS as w } from "./filmsWords.ts";
  let { compact = false }: { compact?: boolean } = $props();
  const ui = filmControls();
</script>

{#if ui?.chip}
  <button
    type="button"
    class="film-chip"
    aria-haspopup="dialog"
    aria-expanded={ui.open}
    aria-label={w.chip(ui.chip.name ?? w.rest, ui.chip.scenes.length)}
    onclick={(e) => ui.openMenu("choose", e.currentTarget.getBoundingClientRect())}
  >
    <strong>{ui.chip.name ?? w.rest}</strong>{#if !compact}<small
        >{w.count(ui.chip.scenes.length)}</small
      >{/if}<span aria-hidden="true">⌄</span>
  </button>
  {#if ui.inline && !compact}{@render ui.inline()}{/if}
{/if}

<style>
  .film-chip {
    max-width: 100%;
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 28px;
    border: 0;
    background: transparent;
    color: var(--fg-strong);
    font: inherit;
    cursor: pointer;
  }
  strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 600;
  }
  small {
    color: var(--muted);
    white-space: nowrap;
    font-size: 11px;
  }
  button:hover {
    background: var(--hover);
  }
  @media (pointer: coarse) {
    .film-chip {
      min-height: 44px;
      width: 100%;
      position: sticky;
      top: 0;
      background: var(--chrome);
      z-index: 1;
    }
  }
</style>
