<script lang="ts">
  /**
   * The freehand line's own two rows: whether it is one width or varies with the hand —
   * the oracle's Pressure (`actionProperties.tsx@1118751f:820-900`) — and how much the hand
   * is steadied, which is ours (`docs/reference/drawing.md` › The pen's rows).
   *
   * One component for the desktop's panel and, behind More, a tablet's popover and a
   * phone's sheet. Pressure restyles the strokes selected and is the next one's too;
   * Smoothing is for the strokes to come alone, since a stroke is stored smoothed.
   */
  import type { SelectionStyle, StrokeVariability, StylePatch } from "@osionos/draw-engine/types";
  import InspectorRow from "./InspectorRow.svelte";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import { DRAW_WORDS } from "./drawWords.ts";
  import { SMOOTHING_SLIDER, pressureOptions, smoothingSays } from "./penOptions.ts";
  import type { ShapeActions } from "./shapeActions.ts";

  let {
    summary,
    can,
    onApply,
    onSmoothing,
  }: {
    summary: SelectionStyle;
    can: Pick<ShapeActions, "pressure" | "smoothing">;
    onApply: (patch: StylePatch) => void;
    /** Sets how much the strokes to come are smoothed, 0 to 1. */
    onSmoothing?: ((smoothing: number) => void) | undefined;
  } = $props();

  const says = $derived(smoothingSays(summary.smoothing));
</script>

{#if can.pressure}
  <InspectorRow label={DRAW_WORDS.pressure.label}>
    <InspectorSegmented
      ariaLabel={DRAW_WORDS.pressure.label}
      options={pressureOptions()}
      value={summary.variability}
      onPick={(value) => onApply({ variability: value as StrokeVariability })}
    />
  </InspectorRow>
{/if}
{#if can.smoothing && onSmoothing}
  <InspectorRow label={`${DRAW_WORDS.smoothing.label} — ${says}`}>
    <input
      type="range"
      min={SMOOTHING_SLIDER.min}
      max={SMOOTHING_SLIDER.max}
      step={SMOOTHING_SLIDER.step}
      value={Math.round(summary.smoothing * 100)}
      aria-label={DRAW_WORDS.smoothing.label}
      aria-valuetext={says}
      aria-describedby="smoothing-hint"
      oninput={(event) => onSmoothing(Number(event.currentTarget.value) / 100)}
    />
    <p class="hint" id="smoothing-hint">{DRAW_WORDS.smoothing.hint}</p>
  </InspectorRow>
{/if}

<style>
  input {
    width: 100%;
    min-width: 0;
    margin: 0;
    accent-color: var(--accent);
  }

  .hint {
    margin: 0;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }
</style>
