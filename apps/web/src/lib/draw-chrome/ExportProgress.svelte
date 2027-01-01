<script lang="ts">
  import { onMount } from "svelte";
  import { FILM_WORDS } from "../export/words.ts";
  import { takeFocus } from "./focusHandback.ts";

  /**
   * "Making the video, MP4 · 42% · Cancel", over the board while a video is being exported.
   *
   * An export steps the board through every frame of the video, so for as long as it runs
   * the board is not hers to draw on: this covers it, says how far it is, and is the one
   * way to stop. It is DOM above the canvas, so it is not in the pictures being taken.
   */
  let {
    fraction,
    label,
    onCancel,
  }: {
    /** How far, 0 to 1. */
    fraction: number;
    /** What is being made: "MP4", "WebM", "GIF". */
    label: string;
    onCancel: () => void;
  } = $props();

  const words = FILM_WORDS;
  // The panel her press was in is gone: without the focus here, Escape would go nowhere.
  let card = $state<HTMLElement>();
  onMount(() => takeFocus(card));
  const percent = $derived(Math.round(Math.min(Math.max(fraction, 0), 1) * 100));
</script>

<div class="veil">
  <div
    bind:this={card}
    class="card"
    role="dialog"
    aria-modal="true"
    aria-label={words.making(label)}
    tabindex="-1"
  >
    <p class="what">{words.making(label)}</p>
    <div
      class="track"
      role="progressbar"
      aria-label={words.progress}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={percent}
    >
      <div class="done" style:width={`${percent}%`}></div>
    </div>
    <div class="row">
      <span class="percent" aria-hidden="true">{percent}%</span>
      <button type="button" onclick={onCancel}>{words.cancel}</button>
    </div>
    <p class="hint">{words.keepFront}</p>
  </div>
</div>

<style>
  .veil {
    position: absolute;
    inset: 0;
    z-index: 90;
    display: grid;
    place-items: end center;
    padding-bottom: 28px;
    /* The board stays visible under it: watching the video being made is the point. */
    background: transparent;
  }

  .card {
    width: 300px;
    max-width: calc(100% - 32px);
    padding: 14px 16px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
    box-shadow: var(--shadow-lg);
    color: var(--ink);
    outline: none;
  }

  .what {
    margin: 0 0 10px;
    font-size: 13px;
    font-weight: 600;
    color: var(--fg-strong);
  }

  .track {
    height: 6px;
    border-radius: 3px;
    background: var(--bg);
    overflow: hidden;
  }

  .done {
    height: 100%;
    border-radius: 3px;
    background: var(--accent);
    transition: width 0.15s linear;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 10px;
  }

  .percent {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }

  button {
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  button:hover {
    background: var(--bg-hover);
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .hint {
    margin: 10px 0 0;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .done {
      transition: none;
    }
  }
</style>
