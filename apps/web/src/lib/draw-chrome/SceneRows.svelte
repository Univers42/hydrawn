<script lang="ts">
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { SceneFacts, SceneTransition } from "@osionos/draw-engine/types";
  import InspectorRow from "./InspectorRow.svelte";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import {
    SCENE_HOLD_RANGE,
    SCENE_SHOWS_OPTIONS,
    SCENE_TRANSITION_OPTIONS,
    holdSeconds,
    readHold,
    sceneShows,
  } from "./inspector.ts";

  /**
   * A scene's own timing: how long it stays once it is drawn, how it gives way to the
   * next, and whether what it holds is drawn in at all (`docs/reference/playback.md`).
   *
   * Ours — the oracle plays nothing. The selection is frames and nothing else, the values
   * are the engine's (`selectionStyle().scene`), and each row writes through the engine
   * as one step. One component, so the desktop's Scene section, a phone's sheet and a
   * tablet's popover are the same rows; its styles are its own, since a component's do
   * not reach a child.
   */
  let {
    scene,
    run,
  }: {
    /** The selected scenes' timing, each `null` where they differ. */
    scene: SceneFacts;
    /** Runs an engine action and reads the panel back. */
    run: (action: (engine: DrawEngine) => void) => void;
  } = $props();
</script>

<InspectorRow label="Stays for (seconds)">
  <input
    type="number"
    class="hold"
    min={SCENE_HOLD_RANGE.min}
    max={SCENE_HOLD_RANGE.max}
    step={SCENE_HOLD_RANGE.step}
    aria-label="How long the finished scene stays, in seconds"
    placeholder="mixed"
    value={holdSeconds(scene.hold) ?? ""}
    onchange={(event) => {
      const hold = readHold(event.currentTarget.value);
      if (hold !== null) run((e) => e.setSceneTiming({ hold }));
    }}
  />
</InspectorRow>
<InspectorRow label="Then">
  <InspectorSegmented
    ariaLabel="How it gives way to the next scene"
    options={SCENE_TRANSITION_OPTIONS}
    value={scene.transition}
    onPick={(v) => run((e) => e.setSceneTiming({ transition: v as SceneTransition }))}
  />
</InspectorRow>
<InspectorRow label="Shows what it holds">
  <InspectorSegmented
    ariaLabel="Whether what it holds is drawn in"
    options={SCENE_SHOWS_OPTIONS}
    value={sceneShows(scene.instant)}
    onPick={(v) => run((e) => e.setSceneTiming({ instant: v === "instant" }))}
  />
</InspectorRow>

<style>
  .hold {
    height: 28px;
    width: 100%;
    box-sizing: border-box;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
  }

  .hold:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
