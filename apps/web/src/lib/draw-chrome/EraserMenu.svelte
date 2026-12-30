<!--
  What the eraser's menu holds: what it rubs out, with a small drawing of each — before and
  after in one picture, what goes in red — and how wide it is, as the ring it wears on the
  board. The menu itself is `ToolMenu.svelte`; its words are `eraserWords.ts`.

  What is shown in force is the engine's answer (`EraserState`), never what was last
  pressed: a size the engine clamped is shown as what it became, and when that is none of
  the four, none of them is.
-->
<script lang="ts">
  import { ERASER_MODES, type EraserMode } from "@osionos/draw-engine/types";
  import type { EraserState } from "../eraser/eraserOptions.ts";
  import { ERASER_SIZES } from "./inspector.ts";
  import { ERASER_WORDS } from "./eraserWords.ts";
  import type { OpenedBy } from "./toolMenu.ts";
  import ToolMenu, { type ToolMenuEnd } from "./ToolMenu.svelte";

  let {
    eraser,
    openedBy,
    place,
    big,
    onKind,
    onSize,
    onEnd,
  }: {
    eraser: EraserState;
    openedBy: OpenedBy;
    place: "below" | "above";
    big: boolean;
    onKind: (kind: EraserMode) => void;
    onSize: (size: number) => void;
    onEnd: (how: ToolMenuEnd) => void;
  } = $props();

  const words = ERASER_WORDS;
  const kinds = $derived({
    label: words.kindsGroup,
    items: ERASER_MODES.map((value) => ({ value, ...words.kinds[value] })),
    on: eraser.mode,
  });
  const sizes = $derived({
    label: words.sizesGroup,
    items: ERASER_SIZES.map((size) => ({ value: String(size.value), name: size.label })),
    on: String(eraser.size),
  });

  /**
   * How wide the ring of each size is drawn: growing as on the board, but not in the same
   * proportion — beside an XL that fits its cell, an S would be a speck.
   */
  const ringWidth = (size: string): number => Math.min(26, Number(size) / 3 + 3);
</script>

{#snippet picture(kind: string)}
  <svg class="picture" viewBox="0 0 50 30" aria-hidden="true">
    {#if kind === "object"}
      <path class="gone" d="M4 20c8-14 12 6 20-6" />
      <path class="red" d="m9 9 10 12M19 9 9 21" />
      <path d="M30 22c6-16 10 4 18-10" />
    {:else if kind === "cut"}
      <path d="M3 15c5-7 9-6 13-3M34 17c5 4 9 2 13-3" />
      <circle class="red" cx="25" cy="15" r="7.5" />
    {:else}
      <path d="M3 15h27M30 3v24" />
      <path class="red gone" d="M34 15h13" />
    {/if}
  </svg>
{/snippet}

{#snippet mark(size: string)}
  {@const width = ringWidth(size)}
  <svg class="ring" {width} height={width} aria-hidden="true">
    <circle cx={width / 2} cy={width / 2} r={(width - 1.5) / 2} />
  </svg>
{/snippet}

<ToolMenu
  label={words.tool}
  tool="eraser"
  letter="e"
  {openedBy}
  {place}
  {big}
  rows={kinds}
  line={sizes}
  {picture}
  {mark}
  onRow={(kind) => onKind(kind as EraserMode)}
  onLine={(size) => onSize(Number(size))}
  {onEnd}
/>

<style>
  svg {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
  }

  .picture {
    width: 42px;
    height: 25px;
    stroke-width: 2.2;
  }

  .gone {
    stroke-dasharray: 2 4;
  }

  .gone:not(.red) {
    opacity: 0.45;
  }

  .red {
    stroke: var(--danger);
  }

  .ring {
    /* A ring a fraction of a pixel wide is cut at its foot by its own box. */
    overflow: visible;
    stroke-width: 1.5;
  }
</style>
