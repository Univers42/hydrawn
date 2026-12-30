<script lang="ts">
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { ZoomReadout } from "./camera.ts";
  import Icon from "./Icon.svelte";
  import { chromeVisible } from "./zen.ts";
  import { shortcutLabel } from "./shortcuts.ts";

  let {
    engine,
    zoom,
    contentVisible,
    zenMode = false,
    onFit,
  }: {
    engine: DrawEngine | null;
    /** The zoom as it is shown and as it is read out (`zoomReadout`). */
    zoom: ZoomReadout;
    contentVisible: boolean;
    /** Zen mode takes the undo and redo row and leaves the zoom actions beside it, as the
     *  oracle's footer does — see `zen.ts`. */
    zenMode?: boolean;
    /** Shift+1, measured against the chrome where it is now. */
    onFit: () => void;
  } = $props();

  /** As this platform writes them: ⌘ is a Mac's key. */
  const KEYS = {
    out: shortcutLabel("CtrlOrCmd+-"),
    reset: shortcutLabel("CtrlOrCmd+0"),
    in: shortcutLabel("CtrlOrCmd++"),
    fit: shortcutLabel("Shift+1"),
    undo: shortcutLabel("CtrlOrCmd+Z"),
    redo: shortcutLabel("CtrlOrCmd+Shift+Z"),
  };

  function holdFocus(event: MouseEvent): void {
    event.preventDefault();
  }
</script>

<div class="draw-panel bar" role="group" aria-label="Zoom and history controls">
  <!--
    The zoom buttons — the oracle's zoom actions, and fit, a camera move like them that its
    footer lacks — apart from undo and redo: a press on them leaves a text being typed open
    (`textEditor.ts` › `pressKeepsEditor`).
  -->
  <div class="zoom-actions">
    <button
      type="button"
      onmousedown={holdFocus}
      aria-label={`Zoom out (${KEYS.out})`}
      title={`Zoom out: ${KEYS.out}`}
      onclick={() => engine?.zoomOut()}
    >
      <Icon name="zoomOut" size={15} />
    </button>
    <button
      type="button"
      class="pct"
      onmousedown={holdFocus}
      aria-label={`Zoom ${zoom.spoken} — reset to 100 percent (${KEYS.reset})`}
      title={`Reset zoom: ${KEYS.reset}`}
      onclick={() => engine?.zoomReset()}
    >
      {zoom.text}
    </button>
    <button
      type="button"
      onmousedown={holdFocus}
      aria-label={`Zoom in (${KEYS.in})`}
      title={`Zoom in: ${KEYS.in}`}
      onclick={() => engine?.zoomIn()}
    >
      <Icon name="zoomIn" size={15} />
    </button>
    <button
      type="button"
      onmousedown={holdFocus}
      aria-label={`Zoom to fit (${KEYS.fit})`}
      title={`Zoom to fit: ${KEYS.fit}`}
      onclick={onFit}
    >
      <Icon name="fit" size={15} />
    </button>
  </div>

  <!--
    The undo and redo row, which the oracle's zen mode slides off the bottom while leaving
    the zoom actions in the same footer where they are
    (`Footer.tsx@1118751f:56-58` with `LayerUI.scss@1118751f:61-63`). The rule goes with
    them: left in place it would divide nothing.
  -->
  {#if chromeVisible("undoButton", zenMode)}
    <div class="rule" aria-hidden="true"></div>

    <button
      type="button"
      onmousedown={holdFocus}
      aria-label={`Undo (${KEYS.undo})`}
      title={`Undo: ${KEYS.undo}`}
      onclick={() => engine?.undo()}
    >
      <Icon name="undo" size={15} />
    </button>

    <button
      type="button"
      onmousedown={holdFocus}
      aria-label={`Redo (${KEYS.redo})`}
      title={`Redo: ${KEYS.redo}`}
      onclick={() => engine?.redo()}
    >
      <Icon name="redo" size={15} />
    </button>
  {/if}

  {#if !contentVisible}
    <div class="rule" aria-hidden="true"></div>
    <button
      type="button"
      class="back"
      onmousedown={holdFocus}
      aria-label="Scroll back to content"
      onclick={() => engine?.fit()}
    >
      <Icon name="focus" size={15} />
      <span>Fit</span>
    </button>
  {/if}
</div>

<style>
  .bar {
    position: absolute;
    bottom: 14px;
    left: 14px;
    display: flex;
    align-items: center;
    gap: 3px;
    padding: 4px 6px;
    border-radius: var(--radius);
    z-index: 20;
    box-shadow: var(--shadow-sm);
    backdrop-filter: blur(8px);
  }

  .zoom-actions {
    display: contents;
  }

  button {
    height: 30px;
    min-width: 30px;
    display: grid;
    place-items: center;
    padding: 0 4px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--ink);
    transition:
      background var(--transition),
      transform 0.1s ease;
  }

  button:hover {
    background: var(--bg-hover);
  }

  button:active {
    transform: scale(0.94);
  }

  .pct {
    min-width: 44px;
    color: var(--fg-strong);
    font-family: ui-monospace, SFMono-Regular, monospace;
    font-size: 11px;
  }

  .rule {
    width: 1px;
    height: 18px;
    margin: 0 3px;
    background: var(--line);
  }

  .back {
    display: flex;
    gap: 4px;
    padding: 0 8px;
    color: var(--accent-text);
    font-weight: 700;
  }
</style>
