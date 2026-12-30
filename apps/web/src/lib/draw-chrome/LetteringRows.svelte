<script lang="ts">
  /**
   * How a text's letters are drawn: how heavy, how far apart and how wide. Ours, a fresh
   * design of 2026-12-29 — the oracle has none of the three (`docs/reference/text.md` ›
   * Weight, spacing and width).
   *
   * One component, so the desktop's panel, a phone's sheet and a tablet's popover are the
   * same rows. Each is a slider over the values that read well and a field that goes as
   * far as the board stores (`lettering.ts`). A drag shows on the board and writes once on
   * its release, so it is one step of undo; every value goes through the engine's one
   * style patch, as a preset's does.
   */
  import { tick } from "svelte";
  import type { SelectionStyle, StylePatch } from "@osionos/draw-engine/types";
  import InspectorRow from "./InspectorRow.svelte";
  import { FONT_WORDS } from "./fontWords.ts";
  import {
    SPACING_RANGE,
    SPACING_SLIDER,
    WEIGHT_RANGE,
    WIDTH_RANGE,
    WIDTH_SLIDER,
    hundredths,
    readWithin,
    shareSays,
    weightSays,
    type NumberRange,
  } from "./lettering.ts";

  let {
    summary,
    onApply,
    onPreview,
  }: {
    summary: SelectionStyle;
    /** Applies a style to the selected texts, or to the next one with none selected. */
    onApply: (patch: StylePatch) => void;
    /** Shows a style without committing it — a slider in motion. */
    onPreview: (patch: StylePatch) => void;
  } = $props();

  interface Row {
    key: "fontWeight" | "letterSpacing" | "squeeze";
    label: string;
    typed: string;
    says: string;
    slider: NumberRange;
    field: NumberRange;
    /** What the field shows: nothing, where the selected texts differ. */
    shown: string;
    /** Where the slider stands, and where it rests for texts that differ. */
    at: number;
    patch: (value: number) => StylePatch;
    note?: string;
  }

  const rows = $derived<Row[]>([
    {
      key: "fontWeight",
      label: FONT_WORDS.weight.label,
      typed: FONT_WORDS.weight.typed,
      says: weightSays(summary.fontWeight),
      // A face with one weight cannot be drawn lighter than it: the slider starts there.
      slider: { ...WEIGHT_RANGE, min: summary.fontWeightMin },
      field: WEIGHT_RANGE,
      shown: summary.fontWeight === null ? "" : String(summary.fontWeight),
      at: summary.fontWeight ?? summary.fontWeightMin,
      patch: (value) => ({ fontWeight: value }),
      ...(summary.fontWeightThickened ? { note: FONT_WORDS.weight.thickened } : {}),
    },
    {
      key: "letterSpacing",
      label: FONT_WORDS.spacing.label,
      typed: FONT_WORDS.spacing.typed,
      says: shareSays(summary.letterSpacing),
      slider: SPACING_SLIDER,
      field: SPACING_RANGE,
      shown: summary.letterSpacing === null ? "" : String(hundredths(summary.letterSpacing)),
      at: hundredths(summary.letterSpacing ?? 0),
      patch: (value) => ({ letterSpacing: value / 100 }),
    },
    {
      key: "squeeze",
      label: FONT_WORDS.width.label,
      typed: FONT_WORDS.width.typed,
      says: shareSays(summary.squeeze),
      slider: WIDTH_SLIDER,
      field: WIDTH_RANGE,
      shown: summary.squeeze === null ? "" : String(hundredths(summary.squeeze)),
      at: hundredths(summary.squeeze ?? 1),
      patch: (value) => ({ squeeze: value / 100 }),
    },
  ]);

  /**
   * The row whose slider has moved since it last wrote. Its release writes, once, whichever
   * of `change` and the release comes first: Chromium fires no `change` when the thumb is
   * let go where it started, and what a preview changed is held until something commits it.
   */
  let sliding: Row["key"] | null = null;

  function slide(row: Row, value: string): void {
    sliding = row.key;
    onPreview(row.patch(Number(value)));
  }

  function release(row: Row, value: string): void {
    if (sliding !== row.key) return;
    sliding = null;
    onApply(row.patch(Number(value)));
  }

  /**
   * What was typed: written when it reads as a number, and the field then shows what the
   * engine holds — which, brought into range, may be what it showed before.
   */
  async function typed(row: Row, event: Event): Promise<void> {
    const field = event.currentTarget as HTMLInputElement;
    const value = readWithin(field.value, row.field);
    if (value !== null) onApply(row.patch(value));
    await tick();
    if (field.isConnected) field.value = field.dataset.shown ?? "";
  }
</script>

{#each rows as row (row.key)}
  <InspectorRow label={`${row.label} — ${row.says}`}>
    <div class="lettering">
      <input
        type="range"
        min={row.slider.min}
        max={row.slider.max}
        step={row.slider.step}
        value={row.at}
        aria-label={row.label}
        aria-valuetext={row.says}
        oninput={(event) => slide(row, event.currentTarget.value)}
        onchange={(event) => release(row, event.currentTarget.value)}
        onpointerup={(event) => release(row, event.currentTarget.value)}
      />
      <input
        type="number"
        min={row.field.min}
        max={row.field.max}
        step={row.field.step}
        aria-label={row.typed}
        placeholder={FONT_WORDS.mixed}
        data-shown={row.shown}
        value={row.shown}
        onchange={(event) => void typed(row, event)}
      />
    </div>
    {#if row.note}
      <p class="note" role="note">{row.note}</p>
    {/if}
  </InspectorRow>
{/each}

<style>
  .lettering {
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

  input[type="number"] {
    width: 100%;
    height: 28px;
    padding: 0 4px 0 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
  }

  .note {
    margin: 0;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }
</style>
