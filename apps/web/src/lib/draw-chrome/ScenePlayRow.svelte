<script lang="ts">
  import { momentOf } from "../video/scrub.ts";
  import { BACK_WORDS } from "./backWords.ts";
  import { VIDEO_WORDS } from "../video/words.ts";

  /**
   * Play, and a slider over the scene's length, at the top of a scene's rows: the scene
   * the selection is — a frame — or is in. One component, so the desktop's Scene and
   * Animate sections, a phone's sheet and a tablet's popover are the same row.
   *
   * It forwards and shows. Playing is the surface's player, a moment is the engine's
   * (`video/scrub.ts`), and how long the scene is comes from the engine's plan. At rest
   * the slider stands at the end, which is the scene as it is drawn; dragged back, the
   * board shows that moment until the next thing she does to it.
   */
  let {
    frameId,
    lengthMs,
    playing,
    at,
    onPlay,
    onScrub,
    turned = false,
    onTurn,
  }: {
    frameId: string;
    /** How long the scene lasts: its drawing and its hold. */
    lengthMs: number;
    /** Whether a scene is being played where it stands. */
    playing: boolean;
    /** The moment of this scene on the board, or `null` at rest. */
    at: number | null;
    /** Plays the scene from its start, or stops it. */
    onPlay: (frameId: string) => void;
    /** Looks at a moment; `null` lets it go. */
    onScrub: (frameId: string, tMs: number | null) => void;
    /** The scene is turned over to what is said. */
    turned?: boolean;
    /** Turns it over, or back. Unset — the rows of something in it — there is no such button. */
    onTurn?: (frameId: string) => void;
  } = $props();

  const words = VIDEO_WORDS.scene;
  const length = $derived(Math.max(0, Math.round(lengthMs)));
  const shown = $derived(at === null ? length : momentOf(at, length));
  const seconds = (ms: number): string => VIDEO_WORDS.seconds(ms / 1000);

  function scrub(value: string): void {
    const moment = momentOf(Number(value), length);
    // The end of the slider is the scene as it is drawn: nothing left to look at.
    onScrub(frameId, moment >= length ? null : moment);
  }
</script>

<div class="play">
  <button
    type="button"
    class:on={playing}
    aria-pressed={playing}
    onmousedown={(event) => event.preventDefault()}
    onclick={() => onPlay(frameId)}
  >
    <span aria-hidden="true">{playing ? "■" : "▶"}</span>
    {playing ? words.stop : words.play}
  </button>
  <input
    type="range"
    min="0"
    max={length}
    step="10"
    value={shown}
    disabled={length === 0}
    aria-label={words.scrub}
    aria-valuetext={words.at(seconds(shown), seconds(length))}
    oninput={(event) => scrub(event.currentTarget.value)}
  />
  <span class="at">{words.at(seconds(shown), seconds(length))}</span>
  {#if onTurn}
    <button
      type="button"
      onmousedown={(event) => event.preventDefault()}
      onclick={() => onTurn(frameId)}
    >
      {turned ? BACK_WORDS.front : BACK_WORDS.back}
    </button>
  {/if}
</div>

<style>
  .play {
    display: grid;
    gap: 6px;
    margin-bottom: 12px;
  }

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    height: 28px;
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

  button.on {
    border-color: var(--accent);
    color: var(--accent-text);
  }

  input {
    width: 100%;
    height: 20px;
    margin: 0;
    accent-color: var(--accent);
  }

  .at {
    font-size: 10px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* Reduced motion: nothing of this row eases, as nothing of the panel's does. */
  @media (prefers-reduced-motion: reduce) {
    button,
    input {
      transition: none;
    }
  }
</style>
