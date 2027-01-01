<script lang="ts">
  /**
   * How wide a line is: S, M and L, a number, and a slider. The three are the oracle's
   * (`actionProperties.tsx@1118751f:703-760`); any number is ours, a fresh design of
   * 2026-12-30.
   *
   * The number is what she typed and never what is stored, and the words after it say what
   * it counts: pixels of the video for what is in a scene, of the screen, or units of the
   * board. Which of them it is, is the engine's to say (`summary.widthUnit`). The three are
   * names and not numbers: M is M wherever she draws, and what it comes to in a scene is the
   * engine's to say too (`StylePatch.strokeWidthKey`).
   *
   * One component for the desktop's panel, a tablet's popover and a phone's sheet, which
   * has no slider. A drag shows on the board and writes once, on its release.
   */
  import type { SelectionStyle, StylePatch } from "@osionos/draw-engine/types";
  import InspectorRow from "./InspectorRow.svelte";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import { DRAW_WORDS } from "./drawWords.ts";
  import { WIDTHS } from "./inspector.ts";
  import { numberField } from "./numberField.ts";
  import { WIDTH_FIELD, WIDTH_SLIDER, readWidth, sizeSays, widthShown } from "./penOptions.ts";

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

  const says = $derived(sizeSays(summary.strokeWidth, summary.widthUnit));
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

  function typed(event: Event & { currentTarget: HTMLInputElement }): void {
    const width = readWidth(event.currentTarget.value);
    if (width !== null) onApply({ strokeWidth: width });
  }
</script>

<InspectorRow label={`${DRAW_WORDS.width.label} — ${says}`}>
  <div class="sizes">
    <InspectorSegmented
      ariaLabel={DRAW_WORDS.width.sizes}
      options={WIDTHS}
      value={summary.strokeWidthKey}
      onPick={(value) => onApply({ strokeWidthKey: Number(value) })}
    />
    <input
      type="text"
      use:numberField={{ ...WIDTH_FIELD, shown }}
      aria-label={DRAW_WORDS.width.typed}
      value={shown}
      onchange={typed}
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
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
  }
</style>
