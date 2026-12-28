<!--
  The eraser's options, on screen while the eraser is the tool.

  Its own small panel rather than rows in the style panel: the style panel is the
  selection's — colours, presets, opacity — and the eraser clears the selection, so the
  two are never wanted at once and sit in the same place. `panel` is that place on a
  desktop or a tablet; `strip` is a row in the phone's dock, above the tool bar.

  `docs/reference/eraser.md`.
-->
<script lang="ts">
  import EraserOptionRows from "./EraserOptionRows.svelte";

  let {
    layout,
    size,
    onPickSize,
  }: {
    layout: "panel" | "strip";
    size: number;
    onPickSize: (size: number) => void;
  } = $props();
</script>

{#if layout === "panel"}
  <aside class="draw-panel panel" aria-label="Eraser options" data-viewport-ui="side">
    <div class="title">Eraser</div>
    <EraserOptionRows {size} {onPickSize} />
  </aside>
{:else}
  <div class="strip" role="group" aria-label="Eraser options">
    <EraserOptionRows {size} {onPickSize} bare />
  </div>
{/if}

<style>
  .panel {
    position: absolute;
    /* The style panel's place (`DrawInspector.svelte`): the two never show together. */
    top: var(--chrome-panel-top, 66px);
    left: 14px;
    width: 216px;
    padding: 14px 14px 2px;
    border-radius: 12px;
    z-index: 15;
    box-shadow: var(--shadow-md);
  }

  .title {
    font-size: 12px;
    font-weight: 700;
    margin-bottom: 14px;
    color: var(--fg-strong);
  }

  .strip {
    width: min(100%, 260px);
    padding: 4px;
    border-radius: 12px;
    background: var(--surface);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-md);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }
</style>
