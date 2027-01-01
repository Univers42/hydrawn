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
    shareSays,
    weightSays,
  } from "./lettering.ts";
  import { DRAW_WORDS } from "./drawWords.ts";
  import { numberField, readNumber, readWithin, type NumberRange } from "./numberField.ts";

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

  /**
   * The lightest weight of the font, once a lighter one was typed: the field then shows that
   * one, and without a word it looks as if nothing had been typed at all.
   */
  let refused = $state<number | null>(null);
  // Said of that font. With another, or once something else is chosen, there is nothing to say.
  $effect(() => {
    if (refused !== null && refused !== summary.fontWeightMin) refused = null;
  });

  const rows = $derived<Row[]>([
    {
      key: "fontWeight",
      label: FONT_WORDS.weight.label,
      typed: FONT_WORDS.weight.typed(summary.fontWeightMin),
      says: weightSays(summary.fontWeight),
      // A face with one weight cannot be drawn lighter than it: the slider starts there.
      slider: { ...WEIGHT_RANGE, min: summary.fontWeightMin },
      field: { ...WEIGHT_RANGE, min: summary.fontWeightMin },
      shown: summary.fontWeight === null ? "" : String(summary.fontWeight),
      at: summary.fontWeight ?? summary.fontWeightMin,
      patch: (value) => ({ fontWeight: value }),
      ...(refused !== null
        ? { note: FONT_WORDS.weight.lightest(refused) }
        : summary.fontWeightThickened
          ? { note: FONT_WORDS.weight.thickened }
          : {}),
    },
    {
      key: "letterSpacing",
      label: FONT_WORDS.spacing.label,
      typed: FONT_WORDS.spacing.typed,
      says: shareSays(summary.letterSpacing),
      slider: SPACING_SLIDER,
      field: SPACING_RANGE,
      shown:
        summary.letterSpacing === null ? "" : DRAW_WORDS.decimal(hundredths(summary.letterSpacing)),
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
      shown: summary.squeeze === null ? "" : DRAW_WORDS.decimal(hundredths(summary.squeeze)),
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
    if (row.key === "fontWeight") refused = null;
    onPreview(row.patch(Number(value)));
  }

  function release(row: Row, value: string): void {
    if (sliding !== row.key) return;
    sliding = null;
    onApply(row.patch(Number(value)));
  }

  function typed(row: Row, text: string): void {
    const value = readWithin(text, row.field);
    if (value === null) return;
    if (row.key === "fontWeight") {
      refused = (readNumber(text) ?? value) < row.field.min ? row.field.min : null;
    }
    onApply(row.patch(value));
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
        type="text"
        use:numberField={{ ...row.field, shown: row.shown }}
        aria-label={row.typed}
        value={row.shown}
        onchange={(event) => typed(row, event.currentTarget.value)}
      />
    </div>
    {#if row.note}
      <p class="note" role="status">{row.note}</p>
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

  .note {
    margin: 0;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }
</style>
