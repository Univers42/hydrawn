<script lang="ts">
  import { filmControls } from "./filmUi.ts";
  import { FILMS_WORDS as fw } from "./filmsWords.ts";
  const ui = filmControls();
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { EnterKind, SceneFacts, SceneTransition } from "@osionos/draw-engine/types";
  import InspectorRow from "./InspectorRow.svelte";
  import { numberField } from "./numberField.ts";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import { ANIMATE_WORDS } from "./animateWords.ts";
  import {
    ANIMATE_COLUMNS,
    DRAWS_WITH_COLUMNS,
    DRAWS_WITH_OPTIONS,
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

  const words = ANIMATE_WORDS.scene;
  const stepped = $derived(sceneRhythm(scene.step) === "steps");
  const says = $derived(stepSays(scene.step, scene.stepMs));

  function typedStep(event: Event & { currentTarget: HTMLInputElement }): void {
    const step = readStep(event.currentTarget.value);
    if (step !== null) run((e) => e.setSceneTiming({ step }));
  }
</script>

{#if ui?.chip}
  {@const shown = ui.names.length > 1 ? fw.several : (ui.names[0] ?? fw.none)}
  <InspectorRow label={fw.in.label}
    ><button
      type="button"
      data-place="sceneFilm"
      class="membership"
      aria-label={fw.in.aria(ui.meant.ids.length)}
      title={shown}
      onclick={(e) => ui.openMenu("put", e.currentTarget.getBoundingClientRect())}
      ><span class="membership-text">{shown}</span><span class="chevron" aria-hidden="true">⌄</span
      ></button
    ></InspectorRow
  >{/if}
{#if scene.empty}
  <p class="hint note" role="note">{words.empty}</p>
{/if}
<InspectorRow label={words.hold.label}>
  <input
    type="text"
    class="hold"
    use:numberField={{ ...SCENE_HOLD_RANGE, shown: holdSeconds(scene.hold) ?? "" }}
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
        type="text"
        class="hold"
        use:numberField={{ ...SCENE_STEP_RANGE, shown: scene.step ?? "" }}
        aria-label={words.step.aria}
        value={scene.step ?? ""}
        onchange={typedStep}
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
<InspectorRow label={words.pen.label}>
  <InspectorSegmented
    ariaLabel={words.pen.aria}
    options={DRAWS_WITH_OPTIONS}
    columns={DRAWS_WITH_COLUMNS}
    value={drawsWithChoice(scene.pen)}
    onPick={(v) => run((e) => e.setDrawsWith(drawsWithFor(v as DrawsWithChoice)))}
  />
</InspectorRow>
<p class="hint">{ui && ui.list.length > 1 ? fw.penShared : words.pen.hint}</p>

<style>
  .membership {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    width: 100%;
    min-height: 30px;
    padding: 0 8px;
    box-sizing: border-box;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }
  .membership-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chevron {
    flex: none;
    color: var(--muted);
  }
  .membership:hover {
    background: var(--bg-hover);
  }
  .membership:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
  :global(.draw-chrome.phone) .membership {
    min-height: 44px;
  }
  @media (pointer: coarse) {
    .membership {
      min-height: 44px;
    }
  }
  .hold {
    height: 28px;
    width: 100%;
    box-sizing: border-box;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
  }

  .hold:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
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

  /* What stands in the way of everything below it: said first, and not in grey. */
  .note {
    padding: 6px 8px;
    border-radius: var(--r-sm);
    background: var(--accent-subtle);
    color: var(--ink);
  }
</style>
