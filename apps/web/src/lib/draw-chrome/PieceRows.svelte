<script lang="ts">
  /**
   * The rows of a scene's pieces (`docs/reference/pieces.md`), one component for the places
   * they are in, so that no two of them can come to say different things:
   *
   * - `draw`: beside the pen's rows while a drawing tool is held — the next piece, the next
   *   after a pause, the pause of the one she is on, and the offer to play the scene in
   *   steps for as long as it is not taken. On a tablet and a phone the first two are of the
   *   column itself (`PieceButton.svelte`);
   * - `selection`: which piece what she selected is in, and the pause before it;
   * - `scene`: under a selected scene's own rows, to forget its pieces.
   *
   * Every value is the engine's (`selectionStyle().pieces`).
   */
  import { getContext, tick } from "svelte";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { PieceFacts } from "@osionos/draw-engine/types";
  import InspectorRow from "./InspectorRow.svelte";
  import { BOARD_ASKS, type BoardAsks } from "./boardAsks.ts";
  import { PAUSE_SLIDER, PIECE_WORDS as words, pauseSeconds, readPause } from "./pieces.ts";
  import { rootOf } from "./shadowRoot.ts";
  import { giveKeysBack } from "./textEditor.ts";

  let {
    place,
    pieces,
    run,
    buttons = true,
  }: {
    place: "draw" | "selection" | "scene";
    pieces: PieceFacts;
    run: (action: (engine: DrawEngine) => void) => void;
    /** Whether the two buttons are here: not where they are of the column already. */
    buttons?: boolean;
  } = $props();

  const asks = getContext<BoardAsks | undefined>(BOARD_ASKS);
  /** What the slider is at while it is dragged: the row says it, nothing is written. */
  let dragged = $state<number | null>(null);
  const seconds = $derived(pauseSeconds(dragged ?? pieces.wait));

  /** A press here leaves the keys with the board: Enter is the next piece. */
  function holdFocus(event: MouseEvent): void {
    event.preventDefault();
  }

  /** The drag let go of, once, whichever of its two events comes first. */
  function commit(): void {
    if (dragged === null) return;
    const wait = dragged;
    dragged = null;
    run((e) => e.setPieceWait(wait));
  }

  /** What was typed, written when it reads as a time; the field then shows what is held. */
  async function typed(event: Event): Promise<void> {
    const field = event.currentTarget as HTMLInputElement;
    const wait = readPause(field.value);
    if (wait !== null) run((e) => e.setPieceWait(wait));
    await tick();
    if (field.isConnected) field.value = field.dataset.shown ?? "";
  }

  /**
   * Enter takes what was typed, Escape puts back what was there, and both give the keys back
   * to the board, for the next piece.
   */
  function onFieldKey(event: KeyboardEvent): void {
    if (event.key !== "Enter" && event.key !== "Escape") return;
    event.preventDefault();
    const field = event.currentTarget as HTMLInputElement;
    if (event.key === "Escape") {
      event.stopPropagation();
      field.value = field.dataset.shown ?? "";
    }
    const root = rootOf(field);
    field.blur();
    giveKeysBack(root);
  }
</script>

{#snippet pause()}
  <div class="pause">
    <span>{words.pause(seconds)}</span>
    <div class="set">
      <input
        type="range"
        min={PAUSE_SLIDER.min}
        max={PAUSE_SLIDER.max}
        step={PAUSE_SLIDER.step}
        value={seconds}
        aria-label={words.pauseName}
        aria-valuetext={`${seconds} s`}
        oninput={(event) => (dragged = readPause(event.currentTarget.value))}
        onchange={commit}
        onpointerup={commit}
      />
      <!-- Text, and not a number: a number field drops the comma of "2,5" and reads 25. -->
      <input
        type="text"
        inputmode="decimal"
        autocomplete="off"
        aria-label={words.pauseTyped}
        data-shown={pauseSeconds(pieces.wait)}
        value={pauseSeconds(pieces.wait)}
        onchange={(event) => void typed(event)}
        onkeydown={onFieldKey}
      />
    </div>
  </div>
{/snippet}

{#if place === "scene"}
  {#if pieces.cut && pieces.scene}
    {@const scene = pieces.scene}
    <InspectorRow label={words.title}>
      <div class="buttons">
        <button
          type="button"
          onmousedown={holdFocus}
          onclick={() => run((e) => e.forgetPieces(scene))}>{words.forget}</button
        >
      </div>
    </InspectorRow>
  {/if}
{:else if pieces.current !== null}
  <InspectorRow label={words.title}>
    {#if place === "draw" && buttons && asks}
      <div class="buttons">
        <button type="button" onmousedown={holdFocus} onclick={() => asks.nextPiece(false)}
          >{words.next}</button
        >
        <button type="button" onmousedown={holdFocus} onclick={() => asks.nextPiece(true)}
          >{words.nextAfterPause}</button
        >
      </div>
    {/if}
    {#if place === "selection" || !buttons || pieces.wait !== null}{@render pause()}{/if}
    {#if place === "draw" && asks && pieces.scene && pieces.cut && !pieces.steps}
      {@const scene = pieces.scene}
      <div class="buttons">
        <button type="button" onmousedown={holdFocus} onclick={() => asks.playInSteps(scene)}
          >{words.inSteps}</button
        >
      </div>
    {/if}
    {#if place === "draw" && pieces.outside}
      <p>{words.outside}</p>
    {:else}
      <p>
        {words.which(pieces.current)}
        {#if place === "draw"}{words.joins}{#if buttons}&nbsp;{words.keys}{/if}{/if}
      </p>
    {/if}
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
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }

  button:hover {
    background: var(--bg-hover);
  }

  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  /* No wider than the panel, whatever a slider would have by itself. */
  .pause {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    font-size: 11px;
    color: var(--muted);
  }

  .set {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  input[type="range"] {
    flex: 1 1 0;
    width: 0;
    min-width: 0;
    margin: 0;
    accent-color: var(--accent);
  }

  input[type="text"] {
    flex: 0 0 64px;
    width: 64px;
    height: 28px;
    box-sizing: border-box;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
  }

  /* Under a finger, not under a mouse: a tablet and a phone. */
  @media (pointer: coarse) {
    button,
    input[type="text"] {
      min-height: 40px;
    }

    /* A field a phone types in at less than 16px is zoomed at, and the board with it. */
    input[type="text"] {
      font-size: 16px;
    }
  }

  p {
    margin: 0;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }
</style>
