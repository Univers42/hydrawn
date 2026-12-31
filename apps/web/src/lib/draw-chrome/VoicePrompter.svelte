<script lang="ts">
  import { formatElapsed } from "../recording/recorder.ts";
  import type { VoiceState } from "../sound/voiceSession.ts";
  import { SOUND_WORDS } from "../sound/words.ts";

  /**
   * The prompter: on screen for as long as a voice is being recorded — the scene's
   * sentence to read, how long the take has run, how loud the microphone hears her, and
   * the two ways to end it.
   *
   * It has a place of its own, above the board and not in the panel, for the reason the
   * recording pill has one: the panel that started the take can be closed, a phone's
   * sheet covers the board, and the one thing that must never be hidden is that the
   * microphone is on. It is DOM above the canvas, so it is in no picture of the board.
   * On a phone it is as wide as the screen and its buttons a finger tall.
   */
  let {
    state: take,
    title,
    sentence,
    onStop,
    onCancel,
  }: {
    state: VoiceState;
    /** "Scene 3: Opening". */
    title: string;
    /** What the scene's script says; empty when nothing is written for it. */
    sentence: string;
    onStop: () => void;
    onCancel: () => void;
  } = $props();

  const words = SOUND_WORDS;
  const clock = $derived(formatElapsed(take.ms));
</script>

<div class="prompter" role="status" aria-label={words.recording(clock)}>
  <div class="head">
    <span class="dot" class:live={take.status === "recording"} aria-hidden="true"></span>
    <span class="clock">
      {take.status === "asking" ? words.asking : words.recording(clock)}
    </span>
    <span class="scene">{title}</span>
  </div>
  <p class="sentence" class:none={sentence === ""}>
    {#if sentence === ""}
      {words.nothingWritten}
    {:else}
      <span class="say">{words.say}</span>
      {sentence}
    {/if}
  </p>
  {#if take.status === "recording"}
    <div
      class="level"
      role="meter"
      aria-label={words.level}
      aria-valuenow={take.level}
      aria-valuemin="0"
      aria-valuemax="1"
    >
      <span style:width={`${Math.round(take.level * 100)}%`}></span>
    </div>
  {/if}
  <div class="buttons">
    <!--
      The press is kept from taking the focus, as the panel's buttons' is: this bar goes
      when the take ends, and the focus it had taken would go nowhere with it — Escape
      would then no longer close the panel she started from.
    -->
    {#if take.status === "recording"}
      <button
        type="button"
        class="keep"
        onmousedown={(event) => event.preventDefault()}
        onclick={onStop}>{words.stopKeep}</button
      >
    {/if}
    <button type="button" onmousedown={(event) => event.preventDefault()} onclick={onCancel}
      >{words.cancel}</button
    >
  </div>
</div>

<style>
  .prompter {
    position: absolute;
    /* Under the top bar, in the middle, where the recording pill goes: the two are never
       on screen together (a take is not recorded while the board is). */
    left: 50%;
    top: var(--chrome-panel-top, 66px);
    /* Above the name chip, which sits in this corner on a phone: while the microphone is
       on, nothing is drawn over the bar that says so and ends it. */
    z-index: 95;
    transform: translateX(-50%);
    display: grid;
    gap: 8px;
    width: min(520px, calc(100vw - 24px));
    box-sizing: border-box;
    padding: 12px 14px;
    border: 1px solid var(--danger);
    border-radius: 12px;
    background: var(--surface);
    box-shadow: var(--shadow-md);
    color: var(--fg-strong);
  }

  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    font-weight: 600;
  }

  .dot {
    flex: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--muted);
  }

  .dot.live {
    background: var(--danger);
    animation: pulse 1.2s ease-in-out infinite;
  }

  .clock {
    font-variant-numeric: tabular-nums;
  }

  .scene {
    margin-left: auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 400;
    color: var(--muted);
  }

  /* What she reads: larger than anything else in the chrome, and never cut short. */
  .sentence {
    margin: 0;
    font-size: 18px;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .sentence.none {
    font-size: 13px;
    color: var(--muted);
  }

  .say {
    display: block;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
  }

  .level {
    height: 6px;
    border-radius: 3px;
    background: var(--bg-hover);
    overflow: hidden;
  }

  .level span {
    display: block;
    height: 100%;
    background: var(--accent);
  }

  .buttons {
    display: flex;
    gap: 8px;
  }

  button {
    flex: 1;
    min-height: 34px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  button.keep {
    flex: 2;
    border-color: var(--danger-fill);
    background: var(--danger-fill);
    color: #fff;
  }

  button:hover {
    filter: brightness(0.95);
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
  }

  @keyframes pulse {
    50% {
      opacity: 0.35;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .dot.live {
      animation: none;
    }
  }
</style>
