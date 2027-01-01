<script lang="ts">
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { SceneFacts } from "@osionos/draw-engine/types";
  import { VIDEO_WORDS } from "../video/words.ts";

  /**
   * How long the selected scene lasts and what that comes from — a time she typed, its
   * voice, the words of its sentence, or nothing said — above the rows that set it
   * (`SceneRows.svelte`). Where a typed time hides a voice or a sentence, one button lets
   * it go.
   *
   * It shows what the engine says (`selectionStyle().scene`): the one length rule is the
   * engine's (`docs/reference/playback.md` › "How long a scene lasts").
   */
  let {
    scene,
    run,
  }: {
    scene: SceneFacts;
    /** Runs an engine action and reads the panel back. */
    run: (action: (engine: DrawEngine) => void) => void;
  } = $props();

  const words = VIDEO_WORDS.scene;
  const under = $derived(
    scene.withoutHold === "voice" || scene.withoutHold === "words" ? scene.withoutHold : null,
  );
</script>

{#if scene.length !== null && scene.from !== null}
  <p class="lasts">
    <strong>{words.lasts(VIDEO_WORDS.seconds(scene.length / 1000))}</strong>
    <span>{words.from[scene.from]}</span>
  </p>
{/if}
{#if under}
  <button
    type="button"
    onmousedown={(event) => event.preventDefault()}
    onclick={() => run((engine) => engine.clearSceneHold())}
  >
    {words.letGo[under]}
  </button>
{/if}

<style>
  .lasts {
    display: grid;
    gap: 1px;
    margin: 0 0 10px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  strong {
    font-size: 12px;
    color: var(--fg-strong);
    font-variant-numeric: tabular-nums;
  }

  button {
    width: 100%;
    height: 28px;
    margin-bottom: 12px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  button:hover {
    background: var(--bg-hover);
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* Reduced motion: nothing of this row eases, as nothing of the panel's does. */
  @media (prefers-reduced-motion: reduce) {
    button {
      transition: none;
    }
  }
</style>
