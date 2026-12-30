<script lang="ts">
  import type { PreviewGroup, PreviewState } from "./animatePreview.ts";
  import { lineOf } from "./previewLine.ts";
  import { PREVIEW_WORDS } from "./previewWords.ts";

  /**
   * The line over the Animate choices: how to see one, what is being tried, or what was
   * kept with its Undo. **Two lines high whatever it says**, so that the choices under the
   * pointer never move while they are being compared — three where a finger may have two
   * buttons to choose from, side by side under the words. What it says is `previewLine.ts`'s.
   */
  let {
    group,
    state: preview,
    mixed,
    lessMotion,
    finger,
    simple,
    onShowIt,
    onUndo,
    onOver,
    onAway,
  }: {
    /** Which rows it stands over: those of how it enters, or of how it moves. */
    group: PreviewGroup;
    state: PreviewState;
    /** Nothing is pressed in its first row: what is selected does not agree. */
    mixed: boolean;
    lessMotion: boolean;
    /** There is no pointer to point with. */
    finger: boolean;
    /** A phone's sheet or a tablet's popover: larger letters. */
    simple: boolean;
    onShowIt: () => void;
    onUndo: () => void;
    /** The mouse is on the line, or off it: a still picture stays for its "Show it". */
    onOver: (over: boolean) => void;
    /** The focus left its buttons, for `to`. */
    onAway: (to: EventTarget | null) => void;
  } = $props();

  const line = $derived(lineOf(group, preview, { mixed, lessMotion, finger }));

  /** The panel's buttons never take the focus from a press: the keys stay the board's. */
  function hold(event: MouseEvent): void {
    event.preventDefault();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="line"
  class:simple
  class:tall={simple && lessMotion}
  data-preview-line={group}
  onpointerenter={(event) => {
    if (event.pointerType === "mouse") onOver(true);
  }}
  onpointerleave={() => onOver(false)}
  onfocusout={(event) => onAway(event.relatedTarget)}
>
  <p>{line.says}</p>
  {#if line.showIt || line.undo}
    <div class="acts">
      {#if line.showIt}
        <button type="button" onmousedown={hold} onclick={onShowIt}>{PREVIEW_WORDS.showIt}</button>
      {/if}
      {#if line.undo}
        <button type="button" onmousedown={hold} onclick={onUndo}>{PREVIEW_WORDS.undo}</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    height: 32px;
    margin-bottom: 8px;
    font-size: 11px;
    line-height: 16px;
    color: var(--ink);
  }

  .line.simple {
    height: 40px;
    font-size: 14px;
    line-height: 20px;
  }

  p {
    display: -webkit-box;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    /* Never a third line, over the row below. */
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  /* One over the other: each has a line of the two, and the words keep the width. */
  .acts {
    display: flex;
    flex: none;
    flex-direction: column;
    align-items: flex-end;
  }

  button {
    height: 16px;
    padding: 0 2px;
    border-radius: 4px;
    color: var(--accent-text);
    font-size: inherit;
    font-weight: 600;
    line-height: inherit;
    white-space: nowrap;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  /* What a finger has to hit, and never the one beside it. */
  .simple .acts {
    flex-direction: row;
    gap: 8px;
  }

  .simple button {
    height: 40px;
    padding: 0 8px;
  }

  /* With less motion asked for there may be both: they have a line of their own. */
  .line.tall {
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    gap: 4px;
    height: 84px;
  }

  .tall .acts {
    align-items: center;
    margin-left: -8px;
  }

  button:hover {
    background: var(--bg-hover);
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
</style>
