<script lang="ts">
  import { tick } from "svelte";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { EnterKind, SceneFacts, SceneTransition } from "@osionos/draw-engine/types";
  import InspectorRow from "./InspectorRow.svelte";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import {
    CUT_OUT_WORDS,
    DRAWS_WITH_COLUMNS,
    DRAWS_WITH_OPTIONS,
    DRAWS_WITH_WORDS,
    ENTER_COLUMNS,
    ENTER_KIND_OPTIONS,
    SCENE_HOLD_RANGE,
    SCENE_RHYTHM_OPTIONS,
    SCENE_SHOWS_OPTIONS,
    SCENE_STEP_RANGE,
    SCENE_TRANSITION_OPTIONS,
    drawsWithChoice,
    drawsWithFor,
    holdSeconds,
    readHold,
    readStep,
    rhythmStep,
    sceneRhythm,
    sceneShows,
    stepSays,
    type DrawsWithChoice,
    type SceneRhythm,
  } from "./inspector.ts";
  import { IN_SCENE_WORDS } from "./animateRows.ts";

  /**
   * A scene's own timing: how long it stays once it is drawn, how it gives way to the
   * next, and whether what it holds is drawn in at all (`docs/reference/playback.md`).
   * And what it says of everything in it: its rhythm — smooth, or a step at a time — and
   * how its things enter when they do not say (`playback.md` › "The rhythm"). And one row
   * that is the whole film's, whichever scenes are selected: what it is seen drawn with
   * (`docs/reference/hand.md`).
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

{#if scene.empty}
  <p class="hint note" role="note">{IN_SCENE_WORDS.empty}</p>
{/if}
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
<!--
  What the scene says of everything in it. Not for a scene whose things are all there at
  once — a flipbook's cel — where nothing comes in, on a beat or otherwise.
-->
{#if scene.instant !== true}
  <InspectorRow label={CUT_OUT_WORDS.rhythm.label}>
    <InspectorSegmented
      ariaLabel={CUT_OUT_WORDS.rhythm.aria}
      options={SCENE_RHYTHM_OPTIONS}
      value={sceneRhythm(scene.step)}
      onPick={(v) =>
        run((e) => e.setSceneTiming({ step: rhythmStep(v as SceneRhythm, scene.step) }))}
    />
  </InspectorRow>
  {#if stepped}
    <InspectorRow label={CUT_OUT_WORDS.step.label}>
      <input
        type="number"
        class="hold"
        min={SCENE_STEP_RANGE.min}
        max={SCENE_STEP_RANGE.max}
        step={SCENE_STEP_RANGE.step}
        aria-label={CUT_OUT_WORDS.step.aria}
        data-shown={scene.step ?? ""}
        value={scene.step ?? ""}
        onchange={(event) => void typedStep(event)}
      />
    </InspectorRow>
    {#if says}
      <p class="hint">{says}</p>
    {/if}
  {/if}
  <InspectorRow label={CUT_OUT_WORDS.enters.label}>
    <InspectorSegmented
      ariaLabel={CUT_OUT_WORDS.enters.aria}
      options={ENTER_KIND_OPTIONS}
      columns={ENTER_COLUMNS}
      value={scene.enter}
      onPick={(v) => run((e) => e.setSceneTiming({ enter: v as EnterKind }))}
    />
  </InspectorRow>
  <p class="hint">{CUT_OUT_WORDS.enters.hint}</p>
{/if}
<InspectorRow label={DRAWS_WITH_WORDS.label}>
  <InspectorSegmented
    ariaLabel={DRAWS_WITH_WORDS.aria}
    options={DRAWS_WITH_OPTIONS}
    columns={DRAWS_WITH_COLUMNS}
    value={drawsWithChoice(scene.pen)}
    onPick={(v) => run((e) => e.setDrawsWith(drawsWithFor(v as DrawsWithChoice)))}
  />
</InspectorRow>
<p class="hint">{DRAWS_WITH_WORDS.hint}</p>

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

  .hint {
    margin: 0 0 12px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  /* What stands in the way of everything below it: said first, and not in grey. */
  .note {
    padding: 6px 8px;
    border-radius: 6px;
    background: var(--accent-subtle);
    color: var(--ink);
  }
</style>
