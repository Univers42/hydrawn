<script lang="ts">
  import { filmControls } from "./filmUi.ts";
  import { FILMS_WORDS as w } from "./filmsWords.ts";
  let { compact = false }: { compact?: boolean } = $props();
  const ui = filmControls();
</script>

{#if ui?.chip}
  {@const title = ui.chip.name ?? w.rest}
  <button
    type="button"
    class="film-chip"
    class:compact
    aria-haspopup="dialog"
    aria-expanded={ui.open}
    aria-label={w.chip(title, ui.chip.scenes.length)}
    {title}
    onmousedown={(e) => e.preventDefault()}
    onclick={(e) => ui.openMenu("choose", e.currentTarget.getBoundingClientRect())}
  >
    <strong>{title}</strong>{#if !compact}<small>{w.count(ui.chip.scenes.length)}</small>{/if}<span
      class="chevron"
      aria-hidden="true">⌄</span
    >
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
    padding: 0 6px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--fg-strong);
    font: inherit;
    cursor: pointer;
  }
  strong {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 600;
  }
  small {
    flex: none;
    color: var(--muted);
    white-space: nowrap;
    font-size: 11px;
  }
  .chevron {
    flex: none;
    color: var(--muted);
  }
  .film-chip:hover {
    background: var(--bg-hover);
  }
  .film-chip:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
  @media (pointer: coarse) {
    .film-chip {
      min-height: 44px;
    }
    .film-chip:not(.compact) {
      width: 100%;
      position: sticky;
      top: 0;
      background: var(--chrome);
      z-index: 1;
    }
    .film-chip:not(.compact) small {
      margin-left: auto;
    }
  }
  :global(.draw-chrome.phone) .film-chip:not(.compact) {
    min-height: 44px;
    width: 100%;
    position: sticky;
    top: 0;
    background: var(--chrome);
    z-index: 1;
  }
  :global(.draw-chrome.phone) .film-chip:not(.compact) small {
    margin-left: auto;
  }
</style>
