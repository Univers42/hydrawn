<script lang="ts">
  /**
   * How wide a line is: S, M and L, a number, and a slider. The three are the oracle's
   * (`actionProperties.tsx@1118751f:703-760`); any number is ours, a fresh design of
   * 2026-12-30.
   *
   * The number is what she typed and never what is stored, and the words after it say what
   * it counts: pixels of the video for what is made in a scene, of the screen, or units of
   * the board. Which of them it is, is the engine's to say (`summary.widthUnit`).
   *
   * One component for the desktop's panel, a tablet's popover and a phone's sheet, which
   * has no slider. A drag shows on the board and writes once, on its release.
   */
  import { tick } from "svelte";
  import type { SelectionStyle, StylePatch } from "@osionos/draw-engine/types";
  import InspectorRow from "./InspectorRow.svelte";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import { DRAW_WORDS } from "./drawWords.ts";
  import { WIDTHS } from "./inspector.ts";
  import { WIDTH_SLIDER, readWidth, steppedWidth, widthSays, widthShown } from "./penOptions.ts";

  let {
    summary,
    onApply,
    onPreview,
    slider = true,
  }: {
    summary: SelectionStyle;
    /** Applies a style to the selection, or to the next thing with none. */
    onApply: (patch: StylePatch) => void;
    /** Shows a style without committing it — a slider in motion. */
    onPreview: (patch: StylePatch) => void;
    slider?: boolean;
  } = $props();

  const says = $derived(widthSays(summary.strokeWidth, summary.widthUnit));
  const shown = $derived(widthShown(summary.strokeWidth));

  /** Whether the slider has moved since it last wrote: its release writes once. */
  let sliding = false;
  function slide(value: string): void {
    sliding = true;
    onPreview({ strokeWidth: Number(value) });
  }
  function release(value: string): void {
    if (!sliding) return;
    sliding = false;
    onApply({ strokeWidth: Number(value) });
  }

  async function typed(event: Event): Promise<void> {
    const field = event.currentTarget as HTMLInputElement;
    const width = readWidth(field.value);
    if (width !== null) onApply({ strokeWidth: width });
    await tick();
    // Brought into range it may be what was there before, and nothing was drawn again.
    if (field.isConnected) field.value = field.dataset.shown ?? "";
  }

  /** The arrow keys, which a field that takes a comma does not have of its own. */
  function onKeydown(event: KeyboardEvent & { currentTarget: HTMLInputElement }): void {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const from = readWidth(event.currentTarget.value);
    if (from === null) return;
    event.preventDefault();
    event.currentTarget.value = widthShown(steppedWidth(from, event.key === "ArrowUp"));
    event.currentTarget.dispatchEvent(new Event("change", { bubbles: true }));
  }
</script>

<InspectorRow label={`${DRAW_WORDS.width.label} — ${says}`}>
  <div class="sizes">
    <InspectorSegmented
      ariaLabel={DRAW_WORDS.width.sizes}
      options={WIDTHS}
      value={summary.strokeWidth}
      onPick={(value) => onApply({ strokeWidth: Number(value) })}
    />
    <input
      type="text"
      inputmode="decimal"
      autocomplete="off"
      aria-label={DRAW_WORDS.width.typed}
      placeholder={DRAW_WORDS.mixed}
      data-shown={shown}
      value={shown}
      onkeydown={onKeydown}
      onchange={(event) => void typed(event)}
    />
  </div>
  {#if slider}
    <input
      type="range"
      min={WIDTH_SLIDER.min}
      max={WIDTH_SLIDER.max}
      step={WIDTH_SLIDER.step}
      value={summary.strokeWidth ?? WIDTH_SLIDER.min}
      aria-label={DRAW_WORDS.width.slider}
      aria-valuetext={says}
      oninput={(event) => slide(event.currentTarget.value)}
      onchange={(event) => release(event.currentTarget.value)}
      onpointerup={(event) => release(event.currentTarget.value)}
    />
  {/if}
</InspectorRow>

<style>
  .sizes {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 56px;
    align-items: center;
    gap: 8px;
  }

  input[type="range"] {
    width: 100%;
    min-width: 0;
    margin: 0;
    accent-color: var(--accent);
  }

  input[type="text"] {
    width: 100%;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
  }
</style>
