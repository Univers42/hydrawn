<!--
  The eraser's option rows, without a frame around them: the desktop panel and the
  phone's strip both render these (`DrawEraserOptions.svelte`), and a panel that already
  has a frame of its own can take them as a section.

  The value shown is the engine's (`engine.eraserSize()`), never the one last clicked: a
  size the engine clamped is shown as what it became.
-->
<script lang="ts">
  import InspectorRow from "./InspectorRow.svelte";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import { ERASER_SIZES } from "./inspector.ts";

  let {
    size,
    bare = false,
    onPickSize,
  }: {
    /** The eraser's size as the engine has it: a diameter in screen pixels. */
    size: number;
    /** No row label: the strip on a phone has no room for one, and the group is named. */
    bare?: boolean;
    onPickSize: (size: number) => void;
  } = $props();
</script>

{#if bare}
  <InspectorSegmented
    options={ERASER_SIZES}
    value={size}
    ariaLabel="Eraser size"
    onPick={(value) => onPickSize(Number(value))}
  />
{:else}
  <InspectorRow label="Size">
    <InspectorSegmented
      options={ERASER_SIZES}
      value={size}
      ariaLabel="Eraser size"
      onPick={(value) => onPickSize(Number(value))}
    />
  </InspectorRow>
{/if}
