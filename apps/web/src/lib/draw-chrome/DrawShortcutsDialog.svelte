<script lang="ts">
  import { onMount } from "svelte";
  import {
    groupedShortcuts,
    sectionTitle,
    shortcutCaps,
    shortcutMatches,
  } from "./shortcutRegistry.ts";
  import { IS_MAC } from "./shortcuts.ts";
  import { KEY_WORDS } from "./keyWords.ts";
  import { takeFocus } from "./focusHandback.ts";

  let { onClose }: { onClose: () => void } = $props();

  let card: HTMLDivElement | undefined;
  let filter = $state("");

  /**
   * What stands between two chords. A value, not markup: written as text inside the span,
   * its spaces are the first thing the compiler trims, and the line then reads
   * `DeleteorBackspace` to anything that reads it rather than looks at it.
   */
  const OR = ` ${KEY_WORDS.or} `;

  // Static: the registry does not change at runtime, so only the filter is reactive.
  const ALL = groupedShortcuts();
  const groups = $derived(
    ALL.map((group) => ({
      section: group.section,
      entries: group.entries.filter((entry) => shortcutMatches(entry, filter)),
    })).filter((group) => group.entries.length > 0),
  );

  /**
   * An open dialog takes the focus and hands it back on close — `takeFocus`, and why it
   * is two things and not one, in `focusHandback.ts`. The board keeps the focus only if
   * nothing here takes it, and a board still holding the focus answers every key pressed
   * over a dialog: `R` chose the rectangle tool while someone read these very shortcuts,
   * and after Escape the board was unreachable from the keyboard.
   */
  onMount(() => takeFocus(card));
</script>

<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
  <div class="modal-card" tabindex="-1" bind:this={card}>
    <div class="modal-header">
      <h3 id="shortcuts-title">Keyboard Shortcuts</h3>
      <input
        class="filter"
        type="search"
        bind:value={filter}
        placeholder="Filter"
        aria-label="Filter shortcuts"
        autocomplete="off"
        spellcheck="false"
      />
      <button type="button" class="close-btn" onclick={onClose} aria-label="Close dialog">
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path
            d="M3 3 L13 13 M13 3 L3 13"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </div>

    <div class="shortcuts-grid">
      {#each groups as group (group.section)}
        <section class="shortcut-section" aria-label={sectionTitle(group.section)}>
          <h4>{sectionTitle(group.section)}</h4>
          <ul>
            {#each group.entries as entry (entry.id)}
              <li>
                <span class="desc">{entry.label}</span>
                <!--
                  One `kbd` round the lot, with a `kbd` for each key inside it — and no
                  white space between them: off a Mac the text reads `Ctrl+Shift+]`, the
                  same line the palette and the menus print (`shortcutFor`).
                -->
                <!-- prettier-ignore -->
                <kbd class="keys">{#each shortcutCaps(entry.id) as chord, at (at)}{#if at > 0}<span class="or">{OR}</span>{/if}<span class="chord">{#each chord as key, index (index)}{#if index > 0 && !IS_MAC}<span class="plus">+</span>{/if}<kbd>{key}</kbd>{/each}</span>{/each}</kbd>
              </li>
            {/each}
          </ul>
        </section>
      {:else}
        <p class="none" role="status">No shortcut matches “{filter}”.</p>
      {/each}
    </div>
  </div>
</div>

<style>
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.32);
    display: grid;
    place-items: center;
    padding: 16px;
    z-index: 100;
    backdrop-filter: blur(6px);
  }

  .modal-card {
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 16px;
    width: min(880px, 100%);
    box-shadow: var(--shadow-lg);
    /* The list is longer than a phone's screen — it is longer than a laptop's, in one
       column — so the card is capped and the list scrolls inside it. Without the cap
       the card grew to more than twice the screen's height and its footer was a scroll
       away. */
    max-height: calc(100dvh - 32px);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  /* The card is focused only so the dialog keeps the keys; a ring round the whole card
     would say the dialog is a control, which it is not (`VectorizeDialog.svelte`). */
  .modal-card:focus {
    outline: none;
  }

  .modal-header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 16px 16px 16px 24px;
    border-bottom: 1px solid var(--line);
  }

  .modal-header h3 {
    margin: 0 auto 0 0;
    font-size: 16px;
    font-weight: 700;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }

  .filter {
    width: min(200px, 40%);
    min-width: 0;
    padding: 6px 10px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: var(--bg);
    color: var(--ink);
    font-size: 13px;
  }

  .filter::placeholder {
    color: var(--muted);
  }

  .filter:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
    background: var(--surface);
  }

  .close-btn {
    flex: none;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--bg);
    color: var(--muted);
  }

  .close-btn:hover {
    background: var(--bg-hover);
    color: var(--ink);
  }

  /* Columns, not a grid: the sections are of very different lengths, and a grid's rows
     left a screen's worth of nothing under the short ones. */
  .shortcuts-grid {
    columns: 2 300px;
    column-gap: 32px;
    padding: 20px 24px 24px;
    /* The scrolling part: the card keeps its height, the list gives way. */
    overflow-y: auto;
    min-height: 0;
  }

  .shortcut-section {
    break-inside: avoid;
    margin: 0 0 20px;
  }

  .shortcut-section:last-child {
    margin-bottom: 0;
  }

  .shortcut-section h4 {
    margin: 0 0 6px;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    min-height: 32px;
    padding: 4px 0;
    font-size: 13px;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 60%, transparent);
  }

  li:last-child {
    border-bottom: none;
  }

  .desc {
    color: var(--ink);
    min-width: 0;
  }

  /* The whole set: chords wrap as chords, never in the middle of one. */
  .keys {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 4px 0;
    flex: 0 1 auto;
    max-width: 62%;
    font: inherit;
  }

  .chord {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    white-space: nowrap;
  }

  .or,
  .plus {
    color: var(--muted);
    font-size: 11px;
    white-space: pre;
  }

  .chord kbd {
    display: inline-grid;
    place-items: center;
    min-width: 22px;
    height: 22px;
    padding: 0 6px;
    border-radius: var(--r-sm);
    background: var(--bg);
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    color: var(--fg-strong);
  }

  .none {
    margin: 24px 0;
    text-align: center;
    font-size: 13px;
    color: var(--muted);
  }
</style>
