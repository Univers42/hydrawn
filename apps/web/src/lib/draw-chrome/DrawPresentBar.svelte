<script lang="ts">
  import { filmControls } from "./filmUi.ts";
  import { FILMS_WORDS as fw } from "./filmsWords.ts";
  const ui = filmControls();
  import { flushSync, onDestroy, onMount, tick } from "svelte";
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
   * **While a film plays**, it is out of the picture two seconds after the pointer last
   * moved, whether it has the keys or not, and back at a move, a touch, a key the show
   * answers, a pause and the end. Away, it is away for everyone: no press lands on it, no
   * screen reader meets it, and the keys it had are the board's, which the show hears the
   * same, until it is back. Presented by hand, it stays as long as it has the keys.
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
    onYieldKeys,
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
    /** The bar leaves the picture with the keys: whoever hears them for the show has them. */
    onYieldKeys: () => void;
  } = $props();

  const FADE_AFTER_MS = 2000;

  /** A tap's own click comes after it: this long, a bar brought back by one hears none. */
  const TAP_MS = 350;

  let root: HTMLDivElement | undefined;
  let visible = $state(true);
  /** Seen again, and not yet to be pressed: the tap that brought it back is not over. */
  let deaf = $state(false);
  let focused = false;
  /** It had the keys when it left, and takes them again when it is back. */
  let keysAreOwed = false;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let tapTimer: ReturnType<typeof setTimeout> | undefined;

  function scheduleHide(): void {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, FADE_AFTER_MS);
  }

  function hide(): void {
    if (!visible || (focused && !onItsOwn)) return;
    keysAreOwed = focused;
    // First: what is not shown can hold no focus, and the browser would give it to nobody.
    if (focused) onYieldKeys();
    visible = false;
  }

  function takeKeys(): void {
    if (keysAreOwed) root?.focus();
    keysAreOwed = false;
  }

  /** Back in the picture, for two seconds more. At once: Tab looks for its next stop now. */
  export function wake(): void {
    if (!visible) {
      visible = true;
      flushSync();
      takeKeys();
    }
    scheduleHide();
  }

  /** {@link wake}, from an effect, which cannot wait for what it changes to be drawn. */
  function comeBack(): void {
    visible = true;
    void tick().then(takeKeys);
    scheduleHide();
  }

  /** Where the pointer last was: a browser says it moved when the page did, under it. */
  let pointer = "";
  function onPointerMove(event: PointerEvent): void {
    const at = `${event.clientX},${event.clientY}`;
    if (at !== pointer) wake();
    pointer = at;
  }

  /** A finger moves nothing before it presses. */
  function onPointerDown(event: PointerEvent): void {
    if (!visible && event.pointerType !== "mouse") deaf = true;
    wake();
  }

  function onPointerUp(): void {
    if (!deaf) return;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => (deaf = false), TAP_MS);
  }

  // A play that begins counts its two seconds from there, and one that waits or is over has
  // its controls up. Derived, so that it is the answer that is heard and not each time it is
  // given: the player says "playing" again at every scene.
  const onItsOwn = $derived(playing === "playing");
  $effect(() => {
    void onItsOwn;
    comeBack();
  });

  /** The keys are heard on what holds the focus: the bar takes it back from the card. */
  export function focus(): void {
    wake();
    root?.focus();
  }

  /** Seen for its two seconds when a phone is chosen; one that is lost says so itself. */
  let had = false;
  $effect(() => {
    if (phone !== null && !had) comeBack();
    had = phone !== null;
  });

  const phoneLabel = $derived(phone === null ? REMOTE_WORDS.open : REMOTE_WORDS.bar[phone]);

  onMount(() => root?.focus());

  onDestroy(() => {
    clearTimeout(hideTimer);
    clearTimeout(tapTimer);
  });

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

<svelte:window
  onpointermovecapture={onPointerMove}
  onpointerdowncapture={onPointerDown}
  onpointerupcapture={onPointerUp}
  onpointercancelcapture={onPointerUp}
/>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="present-bar"
  class:away={!visible}
  class:deaf
  role="group"
  aria-label="Presentation controls"
  tabindex="-1"
  bind:this={root}
  onmousedown={hold}
  onfocusin={() => {
    focused = true;
    wake();
  }}
  onfocusout={() => {
    focused = false;
    scheduleHide();
  }}
>
  <button type="button" aria-label="Previous slide" title="Previous — ←" onclick={onPrev}>‹</button>
  <span
    class="counter"
    title={ui?.chip ? fw.slide(ui.chip.name ?? fw.rest, index + 1, count) : undefined}
    aria-label={ui?.chip ? fw.slide(ui.chip.name ?? fw.rest, index + 1, count) : undefined}
    aria-live="polite">{slideCounterText(index, count)}</span
  >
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
  /* The bar of a show: a small opaque capsule of the chrome, with the lit lip and the shadow
     of what floats. No blur under it: it is on screen while slides fly, where a blur is
     paid for on every frame (`e2e/flightBudget.spec.ts`). */
  .present-bar {
    position: absolute;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 90;
    display: flex;
    align-items: center;
    gap: 2px;
    box-sizing: border-box;
    height: var(--h-bar);
    padding: 0 4px;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-full);
    background: var(--chrome);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--glass-shadow-float);
    transition: opacity 0.15s ease;
  }

  .present-bar:focus {
    outline: none;
  }

  /* Faded, and then not there: to the eye, to a press and to a screen reader alike. */
  .present-bar.away {
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transition:
      opacity 0.25s ease,
      visibility 0s 0.25s;
  }

  .present-bar.deaf {
    pointer-events: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .present-bar,
    .present-bar.away {
      transition: none;
    }
  }

  /* A button in a bar: no ground of its own until it is under the pointer. */
  .present-bar button {
    flex: none;
    height: var(--h-item);
    min-width: var(--h-item);
    padding: 0 10px;
    border: none;
    border-radius: var(--r-full);
    background: transparent;
    font-size: 16px;
    font-weight: 600;
    line-height: 1;
    color: var(--ink);
  }

  .present-bar button:hover {
    background: var(--track);
  }

  .counter {
    min-width: 52px;
    text-align: center;
    font-family: var(--font-mono);
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--fg-strong);
  }

  .rule {
    flex: none;
    width: 1px;
    height: 18px;
    margin: 0 5px;
    background: var(--glass-ring);
  }

  .present-bar .exit {
    padding: 0 14px;
    font-size: 13px;
    color: var(--danger);
  }

  .record {
    display: grid;
    place-items: center;
  }

  .present-bar .play {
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
    background: var(--danger);
  }

  /* Recording: the dot becomes the square every recorder stops with. */
  .record.on .record-dot {
    border-radius: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .present-bar {
      transition: none;
    }
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    .present-bar {
      height: 48px;
    }

    .present-bar button {
      height: 40px;
      min-width: 40px;
    }
  }
</style>
