<script lang="ts">
  /**
   * The tracing picture's rows (`docs/reference/tracing.md`), one component for the three
   * places they are in, so that no two of them can come to say different things:
   *
   * - `scene`: under a selected scene's own rows — choose one, or its strength, move it,
   *   take it away;
   * - `draw`: beside the pen's rows, while a drawing tool is held and the scene she draws
   *   in has one — show or hide it, which is the act she repeats most, its strength, and
   *   the same rows under them, since a scene that fills the screen is hard to select;
   * - `board`: the board tab, for all of them at once.
   *
   * Every value is the engine's (`selectionStyle().tracing`). The strength has its own
   * setter and never goes through a style: the pen is not made faint with it.
   */
  import { getContext } from "svelte";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { TracingFacts } from "@osionos/draw-engine/types";
  import InspectorRow from "./InspectorRow.svelte";
  import { BOARD_ASKS, type BoardAsks } from "./boardAsks.ts";
  import { TRACE_WORDS as words } from "./traceWords.ts";

  let {
    place,
    tracing,
    run,
    strength = true,
    toggle = true,
  }: {
    place: "scene" | "draw" | "board";
    tracing: TracingFacts;
    run: (action: (engine: DrawEngine) => void) => void;
    /** Whether the strength slider is here: not on a phone, where there is no room for one. */
    strength?: boolean;
    /** Whether Show and Hide are: not where they are a button of the column already. */
    toggle?: boolean;
  } = $props();

  const asks = getContext<BoardAsks | undefined>(BOARD_ASKS);
  const picture = $derived(tracing.picture);
  const percent = $derived(Math.round(picture?.strength ?? 0));

  /** A press here leaves the keys with the board, as every button of the panel does. */
  function holdFocus(event: MouseEvent): void {
    event.preventDefault();
  }

  /**
   * Whether the slider has previewed since it last committed, as the Opacity row's has: a
   * release commits whatever the value, once.
   */
  let previewing = false;
  function commit(value: string): void {
    const id = picture?.id;
    if (!previewing || !id) return;
    previewing = false;
    run((e) => e.setUnderlayStrength(id, Number(value)));
  }
</script>

{#snippet showing()}
  <button
    type="button"
    disabled={tracing.hushed}
    onmousedown={holdFocus}
    onclick={() => run((e) => e.setUnderlaysShown(!tracing.shown))}
    >{tracing.shown ? words.hide : words.show}</button
  >
{/snippet}

{#snippet acts()}
  {#if picture}
    {@const { id } = picture}
    <div class="buttons">
      <button type="button" onmousedown={holdFocus} onclick={() => run((e) => e.adjustUnderlay(id))}
        >{words.adjust}</button
      >
      <button type="button" onmousedown={holdFocus} onclick={() => run((e) => e.removeUnderlay(id))}
        >{words.remove}</button
      >
      {#if asks}
        <button type="button" onmousedown={holdFocus} onclick={() => asks.untrace(id)}
          >{words.ordinary}</button
        >
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet slider()}
  {#if picture}
    <label class="strength">
      <span>{words.strength(percent)}</span>
      <input
        type="range"
        min={10}
        max={100}
        step={5}
        value={percent}
        disabled={!tracing.shown || tracing.hushed}
        aria-label={words.strengthName}
        aria-valuetext={`${percent} %`}
        oninput={(event) => {
          const { id } = picture;
          const value = Number(event.currentTarget.value);
          previewing = true;
          run((e) => e.previewUnderlayStrength(id, value));
        }}
        onchange={(event) => commit(event.currentTarget.value)}
        onpointerup={(event) => commit(event.currentTarget.value)}
      />
    </label>
  {/if}
{/snippet}

{#if place === "board"}
  {#if tracing.count > 0}
    <!-- Clear of the Play and Present it follows. -->
    <div class="apart">
      <InspectorRow label={words.all(tracing.count)}>
        <div class="buttons">
          {@render showing()}
          <button
            type="button"
            onmousedown={holdFocus}
            onclick={() => run((e) => e.removeUnderlays())}>{words.removeAll}</button
          >
        </div>
      </InspectorRow>
    </div>
  {/if}
{:else if place === "draw"}
  {#if picture}
    <InspectorRow label={words.title}>
      {#if toggle}
        <div class="buttons">{@render showing()}</div>
      {/if}
      {#if strength}{@render slider()}{/if}
      {@render acts()}
      {#if tracing.hushed}<p>{words.hushed}</p>{/if}
    </InspectorRow>
  {/if}
{:else if picture}
  <InspectorRow label={words.title}>
    {#if strength}{@render slider()}{/if}
    {@render acts()}
    <p>{words.hint}</p>
  </InspectorRow>
{:else if asks && tracing.scene}
  {@const scene = tracing.scene}
  <InspectorRow label={words.title}>
    <div class="buttons">
      <button type="button" onclick={() => asks.traceOver(scene)}>{words.choose}</button>
    </div>
  </InspectorRow>
{/if}

<style>
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  button {
    flex: 1 1 auto;
    min-height: 28px;
    padding: 4px 10px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  /* Under a finger, not under a mouse: a tablet and a phone. */
  @media (pointer: coarse) {
    button {
      min-height: 40px;
    }
  }

  .apart {
    margin-top: 12px;
  }

  .strength {
    display: grid;
    gap: 2px;
    font-size: 11px;
    color: var(--muted);
  }

  input[type="range"] {
    width: 100%;
    margin: 0;
    accent-color: var(--accent);
  }

  p {
    margin: 0;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }
</style>
