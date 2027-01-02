<script lang="ts">
  import { filmControls } from "./filmUi.ts";
  import { FILMS_WORDS as fw } from "./filmsWords.ts";
  const ui = filmControls();
  import { tick } from "svelte";
  import { BACK_WORDS } from "./backWords.ts";
  import { moveStop, type Slide } from "./presentation.ts";
  import { rootOf } from "./shadowRoot.ts";

  /**
   * The scenes of a board: every frame, in the order Present visits them. Prezi's path
   * sidebar — numbered scenes, a click flies the camera to one, a drag or Alt+↑/↓ moves it
   * — as a section of the one panel rather than a panel of its own. Each reorder is one
   * `onReorder` with the whole order, which the host commits as one step
   * (`engine.setPresentationPath`).
   */
  let {
    stops,
    onVisit,
    onReorder,
    onPresent,
    onPlay,
    allTurned = false,
    onTurnAll,
  }: {
    stops: Slide[];
    onVisit: (frameId: string) => void;
    onReorder: (frameIds: string[]) => void;
    onPresent: () => void;
    /** Plays the scenes as a video, each drawn in and held. Unset: there is no such button. */
    onPlay?: (() => void) | undefined;
    /** Every scene is turned over to what is said, and the button that turns them all. */
    allTurned?: boolean;
    onTurnAll: () => void;
  } = $props();

  let list = $state<HTMLOListElement>();
  let dragged = $state<number | null>(null);
  let over = $state<number | null>(null);

  const ids = $derived(stops.flatMap((stop) => (stop.frameId ? [stop.frameId] : [])));

  /**
   * Moves the scene at `from` to `to`; a focus that was in the list goes with it to its new
   * place. Dragged there by somebody whose keys are the board's, it takes none.
   */
  async function move(from: number, to: number): Promise<void> {
    const next = moveStop(ids, from, to);
    if (next.every((id, i) => id === ids[i])) return;
    const moved = ids[from]!;
    const held = list?.contains(rootOf(list).activeElement) === true;
    onReorder(next);
    await tick();
    if (!held) return;
    list?.querySelectorAll<HTMLButtonElement>(".stop")[next.indexOf(moved)]?.focus();
  }

  function onStopKeydown(event: KeyboardEvent, index: number): void {
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    event.stopPropagation();
    void move(index, event.key === "ArrowUp" ? index - 1 : index + 1);
  }

  function drop(index: number): void {
    if (dragged !== null) void move(dragged, index);
    dragged = null;
    over = null;
  }
</script>

{#if ids.length === 0}
  <p class="empty">No scenes yet. Each frame you draw (F) becomes a scene.</p>
{:else}
  <p class="hint">Drag a scene, or Alt+↑/↓, to change the order.</p>
  <ol bind:this={list}>
    {#each stops as stop, index (stop.frameId)}
      <li
        draggable="true"
        class:dragging={dragged === index}
        class:over={over === index && dragged !== index}
        ondragstart={(event) => {
          dragged = index;
          event.dataTransfer?.setData("text/plain", stop.frameId ?? "");
        }}
        ondragover={(event) => {
          event.preventDefault();
          over = index;
        }}
        ondragleave={() => {
          if (over === index) over = null;
        }}
        ondrop={(event) => {
          event.preventDefault();
          drop(index);
        }}
        ondragend={() => {
          dragged = null;
          over = null;
        }}
      >
        <button
          type="button"
          class="stop"
          aria-label={`Scene ${index + 1}: ${stop.name}`}
          onclick={() => stop.frameId && onVisit(stop.frameId)}
          onkeydown={(event) => onStopKeydown(event, index)}
        >
          <span class="step" aria-hidden="true">{index + 1}</span>
          <span class="name">{stop.name}</span>
        </button>
        <button
          type="button"
          class="nudge"
          aria-label={`Move ${stop.name} earlier`}
          disabled={index === 0}
          onclick={() => move(index, index - 1)}>↑</button
        >
        <button
          type="button"
          class="nudge"
          aria-label={`Move ${stop.name} later`}
          disabled={index === ids.length - 1}
          onclick={() => move(index, index + 1)}>↓</button
        >
      </li>
    {/each}
  </ol>
  {#if ui?.chip?.name && ui.names.length === 1 && ui.names[0] === null}<button
      type="button"
      class="turn-all"
      onclick={() => ui.put(ui.chip?.name ?? null)}
      >{fw.addSelected(ui.meant.ids.length, ui.chip.name)}</button
    >{/if}
  <div class="go">
    {#if onPlay}
      <button type="button" class="present" onclick={onPlay}>▶ Play</button>
    {/if}
    <button type="button" class="present" class:quiet={onPlay !== undefined} onclick={onPresent}
      >Present</button
    >
  </div>
  <button
    type="button"
    class="turn-all"
    onmousedown={(event) => event.preventDefault()}
    onclick={onTurnAll}>{allTurned ? BACK_WORDS.allFronts : BACK_WORDS.allBacks}</button
  >
{/if}

<style>
  .hint,
  .empty {
    margin: 0 0 8px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  ol {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0 0 8px;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 2px;
    border-radius: var(--r-sm);
    border-top: 2px solid transparent;
  }

  li.dragging {
    opacity: 0.4;
  }

  li.over {
    border-top-color: var(--accent);
  }

  button {
    height: 28px;
    border: none;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--ink);
    font: inherit;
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
    opacity: 0.35;
    cursor: default;
  }

  .stop {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 6px;
    text-align: left;
    cursor: grab;
  }

  .step {
    flex: none;
    width: 20px;
    height: 20px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--fill);
    color: #fff;
    font-size: 11px;
    font-weight: 700;
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
  }

  .nudge {
    width: 24px;
    flex: none;
    padding: 0;
    font-size: 13px;
  }

  :global(.draw-chrome.phone) .nudge {
    width: 40px;
    height: 40px;
  }

  @media (pointer: coarse) {
    .nudge {
      width: 40px;
      height: 40px;
    }
  }

  .go {
    display: flex;
    gap: 4px;
  }

  .present.quiet {
    border: 1px solid transparent;
    background: var(--track);
    color: var(--fg-strong);
  }

  .present.quiet:hover:not(:disabled) {
    background: var(--bg-hover);
    filter: none;
  }

  .present {
    flex: 1;
    width: 100%;
    font-size: 12px;
    font-weight: 600;
    background: var(--fill);
    color: #fff;
  }

  .present:hover:not(:disabled) {
    background: var(--fill);
    filter: brightness(0.92);
  }

  .turn-all {
    width: 100%;
    margin-top: 4px;
    border: 1px solid transparent;
    background: var(--track);
    color: var(--fg-strong);
    font-size: 12px;
    font-weight: 600;
  }

  .turn-all:hover {
    background: var(--bg-hover);
  }

  @media (pointer: coarse) {
    .turn-all {
      height: 40px;
    }
  }
</style>
