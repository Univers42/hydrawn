<script lang="ts">
  import { onMount } from "svelte";
  import { browserScreen, holdScreenOn } from "../export/wakeLock.ts";
  import { RemotePhone, type PhoneState } from "./remotePhone.ts";
  import { REMOTE_WORDS, clockText, phoneSays, remoteLine } from "./remoteSays.ts";

  /**
   * The phone's screen: the remote of a show on another screen (`docs/reference/remote.md`).
   *
   * It draws what `remotePhone.ts` says and passes on what was pressed. Next and Previous
   * are for a thumb that nobody is looking at: they stay where they are, the size they are,
   * in every state of a show.
   */
  let {
    screen,
    relay,
  }: {
    /** The big screen's key, out of the code; null when the page was opened without one. */
    screen: string | null;
    relay: string;
  } = $props();

  const words = REMOTE_WORDS.phone;
  const canSeal = crypto.subtle !== undefined;

  let current = $state.raw<PhoneState>({ at: "connecting" });
  /** The code holds 64 bytes that are no key. */
  let badCode = $state(false);
  let now = $state(Date.now());
  let asking = $state(false);
  let phone: RemotePhone | null = null;

  function tabStorage(): Storage | null {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  }

  // An iPhone shows `:active` under a finger only where something listens for the touch.
  onMount(() => {
    const listens = (): void => {};
    document.addEventListener("touchstart", listens, { passive: true });
    return () => document.removeEventListener("touchstart", listens);
  });

  onMount(() => {
    if (!screen || !canSeal) return;
    phone = new RemotePhone({
      relay,
      screen,
      storage: tabStorage(),
      visible: () => document.visibilityState === "visible",
      onState: (state) => {
        current = state;
        now = Date.now();
      },
      // Only an extra: some browsers have no vibration, and some phones have it off.
      onBuzz: (what) => navigator.vibrate?.(what === "moved" ? 40 : [40, 70, 40]),
    });
    phone.start().catch(() => (badCode = true));
    const clock = setInterval(() => (now = Date.now()), 1_000);
    return () => {
      clearInterval(clock);
      phone?.stop();
    };
  });

  function onVisibility(): void {
    if (document.visibilityState === "visible") phone?.front();
  }

  const awake = $derived(current.at === "remote" && current.awake);
  $effect(() => {
    if (!awake) return;
    const letGo = holdScreenOn(browserScreen());
    return () => void letGo();
  });
  const canHold = "wakeLock" in navigator;

  // Asked about once per press of End, and not of a show that ended meanwhile.
  $effect(() => {
    if (current.at !== "remote" || current.show !== "on") asking = false;
  });
</script>

<svelte:document onvisibilitychange={onVisibility} />

<div class="remote-page">
  {#if !screen || badCode || !canSeal}
    <div class="alone">
      <p>{canSeal ? words.noCode : words.cannotSeal}</p>
    </div>
  {:else if current.at === "remote" && current.show !== "off"}
    {@const slide = words.slide(current.index + 1, current.count)}
    {@const line = remoteLine(current, REMOTE_WORDS, now)}
    <div class="show">
      <div class="top">
        <p class="link" class:off={current.link !== "on"} role="status">
          <span class="dot" aria-hidden="true"></span>
          {current.link === "on" ? words.on : words.lost}
        </p>
        <p class="time" role="timer" aria-label={words.time}>
          {clockText(now - current.startedAt)}
        </p>
        <button type="button" class="end" disabled={!current.ready} onclick={() => (asking = true)}>
          {words.end}
        </button>
      </div>

      <div class="middle">
        <p class="count" class:dim={!current.ready} aria-live="polite">
          <span aria-hidden="true">{current.index + 1} / {current.count}</span>
          <span class="heard">{slide}</span>
        </p>
        <!-- "Reconnecting" is beside the dot already. -->
        <p class="line" role="status">{line === words.lost ? "" : (line ?? "")}</p>
        {#if asking}
          <div class="ask" role="group" aria-label={words.endAsk}>
            <p>{words.endAsk}</p>
            <button
              type="button"
              class="sure"
              disabled={!current.ready}
              onclick={() => {
                asking = false;
                phone?.press("exit");
              }}
            >
              {words.end}
            </button>
            <button type="button" onclick={() => (asking = false)}>{words.keepGoing}</button>
          </div>
        {:else}
          <!-- A new slide's notes start at their top. -->
          {#key current.index}
            <section class="notes" aria-label={words.notes}>
              {#if current.note}
                <p>{current.note}</p>
              {:else}
                <p class="none">{words.noNotes}</p>
              {/if}
              {#if !canHold}<p class="none">{words.keepOn}</p>{/if}
            </section>
          {/key}
        {/if}
      </div>

      <button
        type="button"
        class="prev"
        disabled={!current.ready}
        onclick={() => phone?.press("prev")}>{words.prev}</button
      >
      <button
        type="button"
        class="next"
        disabled={!current.ready}
        onclick={() => phone?.press("next")}
        >{current.index + 1 >= current.count ? words.last : words.next}</button
      >
    </div>
  {:else}
    <div class="alone" role="status">
      {#if current.at === "number"}
        <p>{words.type}</p>
        <p class="digits">{current.digits}</p>
      {:else if current.at === "remote"}
        <p>{remoteLine(current, REMOTE_WORDS, now)}</p>
      {:else}
        <p>{phoneSays(current, REMOTE_WORDS)}</p>
        {#if current.at === "over"}<p class="again">{words.scanAgain}</p>{/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  /* No pull to refresh: a thumb that slides on Next is not asking for the page again. */
  :global(html:has(.remote-page)) {
    overscroll-behavior: none;
  }

  .remote-page {
    position: fixed;
    inset: 0;
    height: 100dvh;
    padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right))
      max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
    background: var(--canvas);
    color: var(--ink);
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
    touch-action: manipulation;
  }

  p {
    margin: 0;
  }

  .alone {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 16px;
    height: 100%;
    max-width: 34rem;
    margin: 0 auto;
    padding: 0 12px;
    overflow-y: auto;
    text-align: center;
    font-size: 20px;
    line-height: 1.45;
  }

  .digits {
    font-size: min(46vw, 52vh);
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: var(--fg-strong);
  }

  .again {
    font-size: 16px;
    color: var(--muted);
  }

  .show {
    display: grid;
    grid-template:
      "top top" auto "middle middle" minmax(0, 1fr) "prev next" 40% / minmax(0, 1fr)
      minmax(0, 2fr);
    gap: 12px;
    height: 100%;
  }

  .top {
    grid-area: top;
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 44px;
    font-size: 16px;
  }

  .link {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
  }

  /* Filled while it is answered and a ring while it is not: never by colour alone. */
  .dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    border: 3px solid var(--accent);
    background: var(--accent);
  }

  .off .dot {
    border-color: var(--danger);
    background: transparent;
  }

  .time {
    margin-left: auto;
    font-variant-numeric: tabular-nums;
  }

  .remote-page button {
    min-width: 44px;
    min-height: 44px;
    font-weight: 600;
    color: var(--ink);
  }

  .middle {
    grid-area: middle;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
  }

  .count {
    position: relative;
    font-size: 56px;
    font-weight: 700;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
    color: var(--fg-strong);
  }

  .dim {
    opacity: 0.45;
  }

  .heard {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .line:empty {
    display: none;
  }

  .line {
    padding: 8px 12px;
    border-radius: var(--radius);
    background: var(--accent-subtle);
    font-size: 16px;
    line-height: 1.4;
  }

  .notes {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    font-size: 20px;
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .none {
    font-size: 16px;
    color: var(--muted);
  }

  .ask {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    font-size: 18px;
    font-weight: 600;
  }

  .ask p {
    flex: 1 1 100%;
  }

  .remote-page .sure {
    border-color: var(--danger);
    color: var(--danger);
  }

  .prev,
  .next {
    min-width: 0;
    padding: 8px;
    border-radius: 16px;
    font-size: 24px;
    overflow-wrap: anywhere;
    touch-action: manipulation;
  }

  .prev {
    grid-area: prev;
    font-size: clamp(16px, 4.6vw, 22px);
  }

  .remote-page .next {
    grid-area: next;
    border-color: var(--accent);
    background: var(--accent);
    color: #ffffff;
    font-size: 30px;
  }

  .prev:active:not(:disabled),
  .next:active:not(:disabled) {
    filter: brightness(0.82);
  }

  /* On its side: each thumb has an edge, and the notes are between them. */
  @media (orientation: landscape) {
    .show {
      grid-template:
        "prev top next" auto "prev middle next" minmax(0, 1fr) / 24% minmax(0, 1fr)
        30%;
    }

    .count {
      font-size: 40px;
    }
  }
</style>
