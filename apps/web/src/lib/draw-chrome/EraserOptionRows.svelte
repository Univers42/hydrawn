<!--
  The eraser's option rows, without a frame around them: the desktop panel and the
  phone's strip both render these (`DrawEraserOptions.svelte`), and a panel that already
  has a frame of its own can take them as a section.

  The values shown are the engine's (`engine.eraserSize()`, `engine.eraserMode()`), never
  the ones last clicked: a size the engine clamped is shown as what it became.
-->
<script lang="ts">
  import InspectorRow from "./InspectorRow.svelte";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import type { EraserMode } from "@osionos/draw-engine/types";
  import { ERASER_MODE_OPTIONS, ERASER_SIZES } from "./inspector.ts";

  let {
    size,
    mode,
    bare = false,
    onPickSize,
    onPickMode,
  }: {
    /** The eraser's size as the engine has it: a diameter in screen pixels. */
    size: number;
    /** What a sweep does, as the engine has it. */
    mode: EraserMode;
    /** No row label: the strip on a phone has no room for one, and the group is named. */
    bare?: boolean;
    onPickSize: (size: number) => void;
    onPickMode: (mode: EraserMode) => void;
  } = $props();
</script>

{#if bare}
  <InspectorSegmented
    options={ERASER_MODE_OPTIONS}
    value={mode}
    ariaLabel="Eraser mode"
    onPick={(value) => onPickMode(value as EraserMode)}
  />
  <InspectorSegmented
    options={ERASER_SIZES}
    value={size}
    ariaLabel="Eraser size"
    onPick={(value) => onPickSize(Number(value))}
  />
{:else}
  <InspectorRow label="Mode">
    <InspectorSegmented
      options={ERASER_MODE_OPTIONS}
      value={mode}
      ariaLabel="Eraser mode"
      onPick={(value) => onPickMode(value as EraserMode)}
    />
  </InspectorRow>
  <InspectorRow label="Size">
    <InspectorSegmented
      options={ERASER_SIZES}
      value={size}
      ariaLabel="Eraser size"
      onPick={(value) => onPickSize(Number(value))}
    />
  </InspectorRow>
{/if}
