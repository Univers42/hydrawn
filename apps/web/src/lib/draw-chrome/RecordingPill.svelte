<script lang="ts">
  import { formatElapsed } from "../recording/recorder.ts";

  /**
   * "Recording 0:12 · Stop", on screen for as long as the board is being recorded.
   *
   * The panel that started a recording can be closed, and presenting hides it, so the
   * one thing that must never be hidden — that a recording, perhaps with the microphone,
   * is running — has a place of its own, with the way to end it. It is DOM above the
   * canvas, so it is not in the picture it reports on.
   */
  let { elapsedMs, onStop }: { elapsedMs: number; onStop: () => void } = $props();

  const clock = $derived(formatElapsed(elapsedMs));
</script>

<div class="pill" role="status" aria-label={`Recording, ${clock}`}>
  <span class="dot" aria-hidden="true"></span>
  <span class="clock" aria-hidden="true">{clock}</span>
  <button type="button" aria-label="Stop recording" onclick={onStop}>Stop</button>
</div>

<style>
  .pill {
    position: absolute;
    /* Under the top bar, in the middle: the bottom is the presentation bar's, and a
       phone's dock's. The same line the panel hangs from (`--chrome-panel-top`). */
    left: 50%;
    top: var(--chrome-panel-top, 66px);
    z-index: 70;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 4px 0 12px;
    border: 1px solid var(--danger);
    border-radius: 17px;
    background: var(--surface);
    box-shadow: var(--shadow-md);
    color: var(--fg-strong);
    font-size: 12px;
    font-weight: 600;
  }

  .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--danger);
    animation: pulse 1.2s ease-in-out infinite;
  }

  .clock {
    font-variant-numeric: tabular-nums;
  }

  button {
    height: 26px;
    padding: 0 12px;
    border: none;
    border-radius: 13px;
    background: var(--danger-fill);
    color: #fff;
    font: inherit;
    cursor: pointer;
  }

  button:hover {
    filter: brightness(0.92);
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  @keyframes pulse {
    50% {
      opacity: 0.35;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .dot {
      animation: none;
    }
  }
</style>
