<script lang="ts">
  import { tick } from "svelte";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { EnterKind, SceneFacts, SceneTransition } from "@osionos/draw-engine/types";
  import InspectorRow from "./InspectorRow.svelte";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import { ANIMATE_WORDS } from "./animateWords.ts";
  import {
    ANIMATE_COLUMNS,
    ENTER_KIND_OPTIONS,
    SCENE_HOLD_RANGE,
    SCENE_RHYTHM_OPTIONS,
    SCENE_SHOWS_OPTIONS,
    SCENE_STEP_RANGE,
    SCENE_TRANSITION_OPTIONS,
    holdSeconds,
    readHold,
    readStep,
    rhythmStep,
    sceneRhythm,
    sceneShows,
    stepSays,
    type SceneRhythm,
  } from "./inspector.ts";

  /**
   * A scene's own timing: how long it stays once it is drawn, how it gives way to the
   * next, and whether what it holds is drawn in at all (`docs/reference/playback.md`).
   * And what it says of everything in it: its rhythm — smooth, or a step at a time — and
   * how its things enter when they do not say (`playback.md` › "The rhythm").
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

  const words = ANIMATE_WORDS.scene;
  const stepped = $derived(sceneRhythm(scene.step) === "steps");
  const says = $derived(stepSays(scene.step, scene.stepMs));

  /**
   * What was typed as a step: written when it reads as one, and the field then shows what
   * the engine holds — which, held in range, may be what it showed before.
   */
  async function typedStep(event: Event): Promise<void> {
    const field = event.currentTarget as HTMLInputElement;
    const step = readStep(field.value);
    if (step !== null) run((e) => e.setSceneTiming({ step }));
    await tick();
    if (field.isConnected) field.value = field.dataset.shown ?? "";
  }
</script>

<InspectorRow label={words.hold.label}>
  <input
    type="number"
    class="hold"
    min={SCENE_HOLD_RANGE.min}
    max={SCENE_HOLD_RANGE.max}
    step={SCENE_HOLD_RANGE.step}
    aria-label={words.hold.aria}
    placeholder={words.hold.mixed}
    value={holdSeconds(scene.hold) ?? ""}
    onchange={(event) => {
      const hold = readHold(event.currentTarget.value);
      if (hold !== null) run((e) => e.setSceneTiming({ hold }));
    }}
  />
</InspectorRow>
<InspectorRow label={words.next.label}>
  <div class="next">
    <InspectorSegmented
      ariaLabel={words.next.aria}
      options={SCENE_TRANSITION_OPTIONS}
      value={scene.transition}
      onPick={(v) => run((e) => e.setSceneTiming({ transition: v as SceneTransition }))}
    />
  </div>
</InspectorRow>
<InspectorRow label={words.shows.label}>
  <InspectorSegmented
    ariaLabel={words.shows.aria}
    options={SCENE_SHOWS_OPTIONS}
    columns={1}
    value={sceneShows(scene.instant)}
    onPick={(v) => run((e) => e.setSceneTiming({ instant: v === "instant" }))}
  />
</InspectorRow>
<!--
  What the scene says of everything in it. Not for a scene whose things are all there at
  once — a flipbook's cel — where nothing comes in, on a beat or otherwise.
-->
{#if scene.instant !== true}
  <InspectorRow label={words.rhythm.label}>
    <InspectorSegmented
      ariaLabel={words.rhythm.aria}
      options={SCENE_RHYTHM_OPTIONS}
      value={sceneRhythm(scene.step)}
      onPick={(v) =>
        run((e) => e.setSceneTiming({ step: rhythmStep(v as SceneRhythm, scene.step) }))}
    />
  </InspectorRow>
  {#if stepped}
    <InspectorRow label={words.step.label}>
      <input
        type="number"
        class="hold"
        min={SCENE_STEP_RANGE.min}
        max={SCENE_STEP_RANGE.max}
        step={SCENE_STEP_RANGE.step}
        aria-label={words.step.aria}
        data-shown={scene.step ?? ""}
        value={scene.step ?? ""}
        onchange={(event) => void typedStep(event)}
      />
    </InspectorRow>
    {#if says}
      <p class="hint">{says}</p>
    {/if}
  {/if}
  <InspectorRow label={words.enter.label}>
    <InspectorSegmented
      ariaLabel={words.enter.aria}
      options={ENTER_KIND_OPTIONS}
      columns={ANIMATE_COLUMNS}
      value={scene.enter}
      onPick={(v) => run((e) => e.setSceneTiming({ enter: v as EnterKind }))}
    />
  </InspectorRow>
  <p class="hint">{words.enter.hint}</p>
{/if}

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

  /* « La caméra glisse » is three times « Coupe »: each as wide as its words. */
  .next :global(.seg button) {
    flex: 1 1 auto;
  }

  .hint {
    margin: 0 0 12px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }
</style>
