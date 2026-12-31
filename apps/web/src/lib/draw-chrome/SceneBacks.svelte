<script lang="ts">
  import type { SceneBox } from "@osionos/draw-engine/types";
  import { VIDEO_WORDS } from "../video/words.ts";
  import { BACK_WORDS } from "./backWords.ts";
  import type { Card } from "./sceneBacks.ts";
  import { shortcutFor } from "./shortcutRegistry.ts";

  /**
   * The scenes as cards (`docs/reference/flip.md`): beside each one's name a button that
   * turns it over, and over the frame of each that is turned, the back — a sheet of paper
   * with what is said.
   *
   * Laid over the canvas where the engine says each frame is painted (`sceneBoxes`), and
   * taking no pointer: a press on a card is the board's to place (`sceneBacks.ts`), so the
   * wheel, a pan and two fingers go on under it.
   */
  let {
    scenes,
    buttons,
    cards,
    quiet,
    onTurn,
  }: {
    /** The scenes in sight, in the film's order. */
    scenes: readonly SceneBox[];
    /** Those with room for the button beside their name. */
    buttons: ReadonlySet<string>;
    /** Those that are turned over, by their id. */
    cards: ReadonlyMap<string, Card>;
    /** Something is being dragged or drawn: the buttons are not in its way. */
    quiet: boolean;
    onTurn: (id: string) => void;
  } = $props();

  const tip = (label: string): string => `${label} (${shortcutFor("video.turnScene")})`;
</script>

<div class="scene-backs">
  {#each scenes as scene (scene.id)}
    {@const card = cards.get(scene.id)}
    <div
      class="scene"
      style:transform={`translate(${scene.x}px, ${scene.y}px)`}
      style:width={`${scene.width}px`}
      style:height={`${scene.height}px`}
      style:z-index={scene.layer}
    >
      {#if buttons.has(scene.id)}
        <div class="over-name">
          <!-- As wide as the name the canvas paints here, and giving way before the button. -->
          <span class="name-room" style:width={`${scene.nameWidth}px`}></span>
          <button
            type="button"
            class="turn"
            class:quiet
            aria-label={BACK_WORDS.button(scene.name)}
            aria-pressed={card !== undefined}
            title={tip(card ? BACK_WORDS.back : BACK_WORDS.over)}
            data-turn={scene.id}
            onmousedown={(event) => event.preventDefault()}
            onclick={() => onTurn(scene.id)}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M8 1.5v13" stroke-dasharray="1.6 1.6" />
              <path d="M5.5 4H3.2A1.2 1.2 0 0 0 2 5.2v5.6A1.2 1.2 0 0 0 3.2 12h2.3" />
              <path d="M10.5 4h2.3A1.2 1.2 0 0 1 14 5.2v5.6a1.2 1.2 0 0 1-1.2 1.2h-2.3" />
            </svg>
          </button>
        </div>
      {/if}
      {#if card}
        <div
          class="back"
          role="group"
          aria-label={BACK_WORDS.card(scene.name)}
          data-back={scene.id}
        >
          <header>
            <span class="number">{scene.step}</span>
            <span class="name">{scene.name}</span>
            <span class="facts">
              {#if card.lengthMs !== null}
                <span>{VIDEO_WORDS.seconds(card.lengthMs / 1000)}</span>
              {/if}
              <span>{card.voiced ? BACK_WORDS.voice : BACK_WORDS.noVoice}</span>
            </span>
          </header>
          <textarea
            readonly
            aria-label={VIDEO_WORDS.script.sentence(scene.step)}
            placeholder={BACK_WORDS.empty}
            value={card.note}
          ></textarea>
        </div>
      {/if}
    </div>
  {/each}
</div>

<style>
  /* Over the pages on the board (1) and under everything of the chrome (5 and up). */
  .scene-backs {
    position: absolute;
    inset: 0;
    z-index: 2;
    overflow: hidden;
    pointer-events: none;
  }

  .scene {
    position: absolute;
    top: 0;
    left: 0;
  }

  .over-name {
    position: absolute;
    right: 0;
    bottom: 100%;
    left: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    padding-bottom: 2px;
  }

  .name-room {
    flex: 0 1 auto;
    min-width: 0;
  }

  .turn {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    color: var(--ink);
    pointer-events: auto;
  }

  .turn svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
  }

  .turn:hover {
    background: var(--bg-hover);
  }

  .turn[aria-pressed="true"] {
    border-color: var(--fill);
    background: var(--fill);
    color: #fff;
  }

  .turn.quiet {
    pointer-events: none;
  }

  .back {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 16px;
    overflow: hidden;
    border: 1px solid var(--paper-line);
    border-radius: 4px;
    background: var(--paper);
    color: var(--paper-ink);
    box-shadow: var(--shadow-sm);
  }

  header {
    flex: none;
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 13px;
    line-height: 1.3;
  }

  .number {
    flex: none;
    min-width: 20px;
    padding: 1px 6px;
    border-radius: 10px;
    background: var(--fill);
    color: #fff;
    font-weight: 700;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .name {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .facts {
    flex: none;
    display: flex;
    gap: 10px;
    margin-left: auto;
    color: var(--paper-muted);
    font-variant-numeric: tabular-nums;
  }

  textarea {
    flex: 1;
    min-height: 0;
    width: 100%;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 20px;
    line-height: 1.4;
    resize: none;
  }

  textarea::placeholder {
    color: var(--paper-muted);
    opacity: 1;
  }

  .turn:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* A finger's size: what is seen is 32 px, what is touched is 44. */
  @media (pointer: coarse) {
    .turn {
      width: 32px;
      height: 32px;
      border-radius: 8px;
    }

    .turn::after {
      content: "";
      position: absolute;
      inset: -7px;
    }
  }
</style>
