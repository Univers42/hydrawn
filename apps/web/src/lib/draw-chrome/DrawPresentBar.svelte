<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { REMOTE_WORDS } from "../remote/remoteSays.ts";
  import MainMenuIcon from "./MainMenuIcon.svelte";
  import { slideCounterText, type FilmStatus } from "./presentation.ts";
  import { PRESENT_WORDS } from "./presentWords.ts";

  /**
   * Prev / Next / counter / Exit, while presenting.
   *
   * Focused on mount, the way `DrawMainMenu` focuses itself: the presentation's own
   * keys are caught on `.draw-chrome`'s capture phase, which only sees a keydown whose
   * target is *inside* it, so something in here has to hold focus for the arrow keys to
   * reach that handler at all rather than the window a click never touched.
   *
   * Fades after two seconds with no pointer movement, and comes back on the next move —
   * `pointer-events: none` while faded, so a hidden bar never swallows a click meant for
   * the canvas under it. That is cosmetic only: every control stays a real, focusable
   * element the whole time, so Tab reaches all of them whether or not the mouse has
   * moved recently.
   */
  let {
    index,
    count,
    onPrev,
    onNext,
    onExit,
    recording = false,
    onToggleRecord,
    playing = "idle",
    onTogglePlay,
    onRemote,
    phone = null,
  }: {
    index: number;
    count: number;
    onPrev: () => void;
    onNext: () => void;
    onExit: () => void;
    /** Whether the board is being recorded, and the button that starts and stops it. */
    recording?: boolean;
    onToggleRecord?: (() => void) | undefined;
    /** Whether the scenes are being played as a video, and the button that plays and pauses. */
    playing?: FilmStatus;
    onTogglePlay?: (() => void) | undefined;
    /** Opens the phone remote's card. Without it there is no phone button. */
    onRemote?: (() => void) | undefined;
    /** The phone that is the remote: heard from lately, not heard from, or none. */
    phone?: "here" | "quiet" | null;
  } = $props();

  const FADE_AFTER_MS = 2000;

  let root: HTMLDivElement | undefined;
  let visible = $state(true);
  let focused = false;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  function scheduleHide(): void {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!focused) visible = false;
    }, FADE_AFTER_MS);
  }

  function wake(): void {
    visible = true;
    scheduleHide();
  }

  /** The keys are heard on what holds the focus: the bar takes it back from the card. */
  export function focus(): void {
    root?.focus();
  }

  /** Seen for its two seconds when a phone is chosen; one that is lost says so itself. */
  let had = false;
  $effect(() => {
    if (phone !== null && !had) wake();
    had = phone !== null;
  });

  const phoneLabel = $derived(phone === null ? REMOTE_WORDS.open : REMOTE_WORDS.bar[phone]);

  onMount(() => {
    root?.focus();
    scheduleHide();
  });

  onDestroy(() => clearTimeout(hideTimer));

  /** A press leaves the focus on the bar: Space is the show's, not the pressed button's. */
  function hold(event: MouseEvent): void {
    event.preventDefault();
    root?.focus();
  }

  const playTip = $derived.by(() => {
    if (playing === "playing") return PRESENT_WORDS.pauseTip;
    return playing === "idle" ? PRESENT_WORDS.startTip : PRESENT_WORDS.playOnTip;
  });
</script>

<svelte:window onpointermove={wake} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="present-bar"
  class:faded={!visible}
  role="group"
  aria-label="Presentation controls"
  tabindex="-1"
  bind:this={root}
  onmousedown={hold}
  onfocusin={() => {
    focused = true;
    visible = true;
  }}
  onfocusout={() => {
    focused = false;
    scheduleHide();
  }}
>
  <button type="button" aria-label="Previous slide" title="Previous — ←" onclick={onPrev}>‹</button>
  <span class="counter" aria-live="polite">{slideCounterText(index, count)}</span>
  <button type="button" aria-label="Next slide" title="Next — →" onclick={onNext}>›</button>
  <span class="rule" aria-hidden="true"></span>
  {#if onTogglePlay}
    <button
      type="button"
      class="play"
      aria-label={playing === "playing" ? PRESENT_WORDS.pause : PRESENT_WORDS.play}
      title={playTip}
      onclick={onTogglePlay}
    >
      {playing === "playing" ? "❚❚" : "▶"}
    </button>
  {/if}
  {#if onToggleRecord}
    <button
      type="button"
      class="record"
      class:on={recording}
      aria-pressed={recording}
      aria-label={recording ? "Stop recording" : "Record the presentation"}
      title={recording ? "Stop recording" : "Record"}
      onclick={onToggleRecord}
    >
      <span class="record-dot" aria-hidden="true"></span>
    </button>
    <span class="rule" aria-hidden="true"></span>
  {/if}
  {#if onRemote}
    <button
      type="button"
      class="remote"
      data-remote-open
      aria-label={phoneLabel}
      title={phoneLabel}
      onclick={onRemote}
    >
      <MainMenuIcon name="phone" />
      {#if phone !== null}
        <span class="phone-dot" class:quiet={phone === "quiet"} aria-hidden="true"></span>
      {/if}
    </button>
    <span class="rule" aria-hidden="true"></span>
  {/if}
  <button
    type="button"
    class="exit"
    aria-label="Exit presentation"
    title="Exit — Esc"
    onclick={onExit}
  >
    Exit
  </button>
</div>

<style>
  .present-bar {
    position: absolute;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    z-index: 90;
    background: var(--surface);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-md);
    border-radius: var(--radius);
    backdrop-filter: blur(12px);
    transition: opacity 0.25s ease;
  }

  .present-bar.faded {
    opacity: 0;
    pointer-events: none;
  }

  .present-bar button {
    height: 30px;
    min-width: 30px;
    padding: 0 10px;
    border-radius: var(--r-sm);
    font-size: 14px;
    font-weight: 600;
    color: var(--ink);
  }

  .present-bar button:hover {
    background: var(--bg-hover);
  }

  .counter {
    min-width: 52px;
    text-align: center;
    font-family: ui-monospace, SFMono-Regular, monospace;
    font-size: 12px;
    color: var(--fg-strong);
  }

  .rule {
    width: 1px;
    height: 18px;
    background: var(--line);
  }

  .exit {
    color: var(--danger, #e03131);
  }

  .record {
    display: grid;
    place-items: center;
  }

  .play {
    font-size: 11px;
  }

  .remote {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  /* Filled while the phone is heard, a ring while it is not. */
  .phone-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 2px solid var(--accent);
    background: var(--accent);
  }

  .phone-dot.quiet {
    border-color: var(--muted);
    background: transparent;
  }

  .record-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--danger, #e03131);
  }

  /* Recording: the dot becomes the square every recorder stops with. */
  .record.on .record-dot {
    border-radius: 2px;
  }
</style>
