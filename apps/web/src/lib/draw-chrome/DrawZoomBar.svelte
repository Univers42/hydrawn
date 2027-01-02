<script lang="ts">
  import { liquid } from "../glass/liquid.ts";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { ZoomReadout } from "./camera.ts";
  import { BAND_WORDS } from "./bandWords.ts";
  import Icon from "./Icon.svelte";
  import { shortcutFor } from "./shortcutRegistry.ts";
  import { chromeVisible } from "./zen.ts";
  import { shortcutLabel } from "./shortcuts.ts";

  let {
    engine,
    zoom,
    contentVisible,
    zenMode = false,
    onFit,
    bandOpen = false,
    onBand,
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
    /** Whether the timeline (`DrawBand.svelte`) is on screen. */
    bandOpen?: boolean;
    /** Shows and hides it; none where there is no timeline to show, and no button then. */
    onBand?: (() => void) | undefined;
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
  const bandWord = $derived(bandOpen ? BAND_WORDS.close : BAND_WORDS.open);
  const bandKey = shortcutFor("band.toggle");

  function holdFocus(event: MouseEvent): void {
    event.preventDefault();
  }
</script>

<div
  class="draw-panel bar"
  role="group"
  aria-label="Zoom and history controls"
  data-viewport-ui="corner"
  use:liquid={{ field: "zoom", id: "zoom" }}
>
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

  <!-- Ours. Apart from the zoom actions, so that a press on it ends a text being typed. -->
  {#if onBand}
    <div class="rule" aria-hidden="true"></div>
    <button
      type="button"
      class="timeline"
      onmousedown={holdFocus}
      aria-label={`${bandWord} (${bandKey})`}
      aria-expanded={bandOpen}
      aria-controls={bandOpen ? "timeline" : undefined}
      title={`${bandWord} — ${bandKey}`}
      onclick={onBand}
    >
      <Icon name="band" size={15} />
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
  /* The same capsule as the tool bar, at the board's lower edge. */
  .bar {
    position: absolute;
    bottom: calc(14px + var(--chrome-bottom, 0px));
    left: 14px;
    box-sizing: border-box;
    height: var(--h-bar);
    display: flex;
    align-items: center;
    gap: 1px;
    padding: 0 4px;
    z-index: 20;
  }

  .zoom-actions {
    display: contents;
  }

  button {
    flex: none;
    height: var(--h-item);
    min-width: var(--h-item);
    display: grid;
    place-items: center;
    padding: 0 6px;
    border-radius: var(--r-full);
    font-size: 12px;
    font-weight: 600;
    color: var(--ink);
    transition:
      background var(--transition),
      transform 0.1s ease;
  }

  button:hover {
    background: var(--track);
  }

  button:active {
    transform: scale(0.94);
  }

  .pct {
    min-width: 52px;
    color: var(--fg-strong);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .timeline[aria-expanded="true"] {
    background: var(--accent-subtle);
    color: var(--accent-text);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .rule {
    flex: none;
    width: 1px;
    height: 18px;
    margin: 0 5px;
    background: var(--glass-ring);
  }

  /* On a plate of the sheet: the accent's words on glass were read through to the paper,
     and over a dark paper they were not read. */
  .back {
    display: flex;
    gap: 4px;
    padding: 0 10px;
    color: var(--accent-text);
    background: var(--chrome);
    font-weight: 700;
  }

  .back:hover {
    background: var(--bg-hover);
  }
</style>
