<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { renderSVG } from "uqr";
  import type { ShareInfo } from "@drawnosaurus/contract";
  import { readableOn } from "../board/contrast.ts";
  import { getShareInfo, startTunnel, stopTunnel } from "../api/client.ts";
  import type { ConnectionStatus, PeerCursor } from "../realtime/realtimeClient.ts";
  import { copyText, describeLink, internetPrompt, shareLinks, type ShareLink } from "./share.ts";
  import type { ChosenProfile } from "../realtime/collabProfile.ts";
  import { takeFocus } from "./focusHandback.ts";
  import OwnProfileRow from "./OwnProfileRow.svelte";
  import { CHAT_WORDS } from "../chat/words.ts";

  let {
    slug,
    peers = [],
    connectionStatus = "disconnected",
    profile = null,
    named = true,
    onProfile,
    writable = [],
    onWrite,
    onClose,
  }: {
    slug: string;
    peers: PeerCursor[];
    connectionStatus?: ConnectionStatus;
    /** Who the person looking at this is to the others; null before the live link is up. */
    profile?: ChosenProfile | null;
    /** Whether they have ever chosen a name; until then their row asks for one. */
    named?: boolean;
    /** They changed their name, colour or cursor. Without it, their row cannot be edited. */
    onProfile?: (chosen: ChosenProfile) => void;
    /** Which of the peers can be written to privately, by id. */
    writable?: readonly string[];
    /** Leaves for the private conversation with one of them. */
    onWrite?: ((id: string) => void) | undefined;
    onClose: () => void;
  } = $props();

  /** What the server says about where others can reach it; null until it answers. */
  let info = $state<ShareInfo | null>(null);
  /** The link last copied, for its button's "Copied" — or one that did not copy. */
  let copied = $state<string | null>(null);
  let copyFailed = $state<string | null>(null);
  /** The link whose QR code is showing. */
  let qrFor = $state<string | null>(null);
  /** An internet-link request in flight, and what went wrong with the last one. */
  let busy = $state(false);
  let requestError = $state<string | null>(null);

  let card: HTMLDivElement | undefined;

  async function refresh(): Promise<void> {
    try {
      info = await getShareInfo();
    } catch {
      // Keep what was there: the links do not stop working because one answer failed.
    }
  }

  onMount(() => {
    // An open dialog takes the focus and hands it back on close — `takeFocus`, and why it
    // is two things and not one, in `focusHandback.ts`. A board still holding the focus
    // answers every key pressed over this one — and this dialog is the one with the most
    // to lose, a link copied by a key meant for the board.
    const handBack = takeFocus(card);
    void refresh();
    return handBack;
  });

  // While the internet link opens, ask again every second until it is on or failed.
  let poll: ReturnType<typeof setInterval> | null = null;
  $effect(() => {
    const opening = info?.tunnel.state === "starting";
    if (opening && !poll) poll = setInterval(() => void refresh(), 1000);
    if (!opening && poll) {
      clearInterval(poll);
      poll = null;
    }
  });
  onDestroy(() => {
    if (poll) clearInterval(poll);
  });

  // From the live location, so the fragment room key travels with each link. The server
  // never receives that fragment; without it, a peer cannot decrypt live frames.
  const links = $derived(
    typeof window === "undefined"
      ? []
      : shareLinks(
          {
            origin: window.location.origin,
            pathname: window.location.pathname || `/boards/${slug}`,
            search: window.location.search,
            hash: window.location.hash,
          },
          info,
        ),
  );
  const primary = $derived(links[0]);
  /**
   * The internet link, shown where it was opened — in its own section, for the computer
   * that opened it — rather than filed under "Other links", where pressing the button
   * seemed to do nothing.
   */
  const internetLink = $derived(
    info?.canManage
      ? links.find((link) => link.kind === "internet" && link !== primary)
      : undefined,
  );
  const others = $derived(links.slice(1).filter((link) => link !== internetLink));
  const tunnelState = $derived(info?.tunnel.state ?? "unavailable");

  const statusLabel = $derived(
    connectionStatus === "connected"
      ? "Live"
      : connectionStatus === "connecting"
        ? "Connecting…"
        : "Offline",
  );

  async function copyLink(url: string): Promise<void> {
    if (await copyText(url)) {
      copied = url;
      copyFailed = null;
      setTimeout(() => {
        if (copied === url) copied = null;
      }, 2000);
    } else {
      // Nothing reached the clipboard: say so, and leave the text to copy by hand.
      copyFailed = url;
    }
  }

  const qrSource = (url: string): string =>
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderSVG(url, { pixelSize: 4, border: 2 }))}`;

  async function openInternet(): Promise<void> {
    busy = true;
    requestError = null;
    try {
      info = await startTunnel();
    } catch (error) {
      requestError = error instanceof Error ? error.message : "the internet link did not open";
    } finally {
      busy = false;
    }
  }

  async function closeInternet(): Promise<void> {
    busy = true;
    requestError = null;
    try {
      info = await stopTunnel();
      if (qrFor && !links.some((link) => link.url === qrFor)) qrFor = null;
    } catch (error) {
      requestError = error instanceof Error ? error.message : "the internet link did not close";
    } finally {
      busy = false;
    }
  }
</script>

{#snippet linkRow(link: ShareLink, main: boolean)}
  {@const about = describeLink(link)}
  <div class="link-row" class:link-row--primary={main} data-kind={link.kind}>
    <div class="link-label">
      <span class="link-title">{about.title}</span>
      <span class="link-hint">{about.hint}</span>
    </div>
    <div class="link-box">
      <input
        readonly
        value={link.url}
        aria-label={`Share link — ${about.title}`}
        onfocus={(event) => (event.currentTarget as HTMLInputElement).select()}
      />
      <button type="button" class="copy-btn" onclick={() => copyLink(link.url)}>
        {copied === link.url ? "Copied! ✓" : "Copy link"}
      </button>
      <button
        type="button"
        class="qr-btn"
        aria-label="Show a QR code of this link"
        aria-pressed={qrFor === link.url}
        onclick={() => (qrFor = qrFor === link.url ? null : link.url)}>QR</button
      >
    </div>
    {#if copyFailed === link.url}
      <p class="copy-failed" role="alert">Could not copy — select the link and press Ctrl+C.</p>
    {/if}
    {#if qrFor === link.url}
      <div class="qr">
        <img src={qrSource(link.url)} alt="QR code of the link" />
        <span>Scan it with a phone or tablet's camera to open the board there.</span>
      </div>
    {/if}
  </div>
{/snippet}

<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="share-title">
  <div class="modal-card pop-in" tabindex="-1" bind:this={card}>
    <div class="modal-header">
      <div class="title-with-status">
        <h3 id="share-title">Live Collaboration</h3>
        <span
          class="live-pill"
          class:live-pill--offline={connectionStatus !== "connected"}
          class:live-pill--connecting={connectionStatus === "connecting"}
        >
          <span class="pulse-dot"></span>
          {statusLabel}
        </span>
      </div>
      <button type="button" class="close-btn" onclick={onClose} aria-label="Close dialog">
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path
            d="M3 3 L13 13 M13 3 L3 13"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </div>

    <p class="lead">Send this link. Whoever opens it draws on this board with you, live.</p>

    {#if primary}
      {@render linkRow(primary, true)}
    {/if}

    {#if others.length > 0}
      <details class="more">
        <summary>Other links ({others.length})</summary>
        {#each others as link (link.url)}
          {@render linkRow(link, false)}
        {/each}
      </details>
    {/if}

    {#if info?.canManage && tunnelState !== "unavailable"}
      <section class="internet" aria-label="Internet link">
        {#if tunnelState === "starting"}
          <p>Opening a public link… it takes about ten seconds.</p>
        {:else if tunnelState === "on"}
          {#if internetLink}
            {@render linkRow(internetLink, false)}
          {/if}
          <p>
            Open until you stop it, or restart Hydrawn.
            <button type="button" class="text-btn" onclick={closeInternet} disabled={busy}
              >Stop sharing on the internet</button
            >
          </p>
        {:else}
          <p>{internetPrompt(links)}</p>
          <button type="button" class="internet-btn" onclick={openInternet} disabled={busy}
            >Share on the internet</button
          >
          {#if tunnelState === "failed" && info?.tunnel.message}
            <p class="tunnel-error" role="alert">It did not open: {info.tunnel.message}.</p>
          {/if}
        {/if}
        {#if requestError}
          <p class="tunnel-error" role="alert">{requestError}</p>
        {/if}
      </section>
    {/if}

    <details class="help">
      <summary>How does this work?</summary>
      <ol>
        <li>
          Copy the link and send it — chat, email — or show its QR code to someone with a phone.
        </li>
        <li>They open it in any browser. Nothing to install, no account.</li>
        <li>
          If it does not open for them, try one of the other links. If none do, their network cannot
          reach this computer: use <strong>Share on the internet</strong>.
        </li>
      </ol>
      <p>
        The part after <code>#</code> is the room's secret key. It never reaches the server, so live changes
        stay end-to-end encrypted — and anyone who has the link can edit this board.
      </p>
    </details>

    <div class="peers-section">
      <div class="peers-header">
        <h4>Active Collaborators</h4>
        <span class="count-badge">{peers.length + 1} online</span>
      </div>
      <div class="peers-list">
        {#if profile}
          <OwnProfileRow {profile} {named} {onProfile} />
        {:else}
          <div class="peer-item me">
            <div class="avatar" style:background="var(--fill)">You</div>
            <span class="name">You</span>
          </div>
        {/if}
        {#each peers as peer (peer.clientId)}
          <div class="peer-item">
            <div class="avatar" style:background={peer.color} style:color={readableOn(peer.color)}>
              {peer.name.slice(0, 2).toUpperCase()}
            </div>
            <span class="name">{peer.name}</span>
            {#if onWrite && writable.includes(peer.clientId)}
              <button
                type="button"
                class="text-btn write"
                aria-label={CHAT_WORDS.messagePrivately(peer.name)}
                onclick={() => onWrite(peer.clientId)}>{CHAT_WORDS.message}</button
              >
            {/if}
          </div>
        {/each}
      </div>
    </div>
  </div>
</div>

<style>
  /* The window every dialog of the board is drawn as (`DrawShortcutsDialog.svelte`). */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    place-items: center;
    background: var(--scrim);
  }

  .modal-card {
    box-sizing: border-box;
    width: 460px;
    max-width: 90vw;
    /* Taller than a small screen once its sections are open: it scrolls, not the page. */
    max-height: calc(100dvh - 32px);
    overflow-y: auto;
    padding: 20px 24px 24px;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-xl);
    background: var(--chrome);
    color: var(--ink);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--shadow-lg);
  }

  /* The card is focused only so the dialog keeps the keys; a ring round the whole card
     would say the dialog is a control, which it is not (`VectorizeDialog.svelte`). */
  .modal-card:focus {
    outline: none;
  }

  .modal-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
  }

  .title-with-status {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 10px;
    min-width: 0;
  }

  .modal-header h3 {
    margin: 0;
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--fg-strong);
  }

  /* Whether the board is live: in the chrome's green while it is, and in its greys while not. */
  .live-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 22px;
    padding: 0 9px;
    border-radius: var(--r-full);
    background: var(--accent-subtle);
    color: var(--accent-text);
    font-size: 11px;
    font-weight: 600;
  }

  .live-pill--connecting {
    color: var(--warn);
    background: var(--track);
  }

  .live-pill--connecting .pulse-dot {
    background: var(--warn);
  }

  .live-pill--offline {
    color: var(--muted);
    background: var(--track);
  }

  .live-pill--offline .pulse-dot {
    background: var(--muted);
    animation: none;
  }

  .pulse-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent);
    animation: pulse 1.2s infinite alternate;
  }

  @keyframes pulse {
    from {
      opacity: 0.4;
    }
    to {
      opacity: 1;
    }
  }

  .close-btn {
    flex: none;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--track);
    color: var(--ink);
  }

  .close-btn:hover {
    background: var(--bg-hover);
  }

  .lead {
    margin: 0 0 14px;
    font-size: 13px;
    line-height: 1.5;
    color: var(--muted);
  }

  .link-row {
    margin-bottom: 14px;
  }

  .link-label {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-bottom: 6px;
  }

  .link-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--fg-strong);
  }

  .link-hint {
    font-size: 12px;
    line-height: 1.45;
    color: var(--muted);
  }

  .copy-failed {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--danger);
  }

  .link-box {
    display: flex;
    gap: 8px;
  }

  .link-box input {
    box-sizing: border-box;
    flex: 1;
    min-width: 0;
    height: 36px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--chrome);
    color: var(--ink);
    font-size: 13px;
  }

  .link-row--primary .link-box input {
    font-weight: 600;
  }

  /* A quiet button: the link of a row that is not the one to send, and its code. */
  .copy-btn,
  .qr-btn,
  .internet-btn {
    flex: none;
    height: 36px;
    padding: 0 16px;
    border: 1px solid transparent;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .copy-btn:hover,
  .qr-btn:hover:not([aria-pressed="true"]),
  .internet-btn:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  /* The one filled button of the sheet: the link to send. */
  .link-row--primary .copy-btn {
    padding: 0 18px;
    background: var(--fill);
    color: #ffffff;
  }

  .link-row--primary .copy-btn:hover {
    background: var(--fill);
    filter: brightness(0.94);
  }

  .qr-btn {
    padding: 0 12px;
    font-size: 12px;
  }

  .qr-btn[aria-pressed="true"] {
    border-color: var(--accent);
    background: var(--accent-subtle);
    color: var(--accent-text);
  }

  .qr {
    margin-top: 10px;
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--muted);
  }

  .qr img {
    flex: none;
    width: 148px;
    height: 148px;
    background: #ffffff;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-md);
    padding: 6px;
    image-rendering: pixelated;
  }

  details.more,
  details.help {
    margin: 0 0 14px;
    font-size: 13px;
  }

  details summary {
    cursor: pointer;
    color: var(--ink);
    font-weight: 600;
    margin-bottom: 8px;
  }

  details.help ol {
    margin: 0 0 8px;
    padding-left: 18px;
    color: var(--ink);
    line-height: 1.5;
  }

  details.help p {
    margin: 0;
    color: var(--muted);
    line-height: 1.5;
  }

  details.help code {
    font-family: var(--font-mono);
  }

  .internet {
    border-top: 1px solid var(--line);
    padding-top: 12px;
    margin: 4px 0 14px;
    font-size: 13px;
    color: var(--ink);
  }

  .internet p {
    margin: 0 0 8px;
    line-height: 1.5;
  }

  .internet-btn:disabled {
    cursor: progress;
  }

  .text-btn {
    border: none;
    background: none;
    padding: 0;
    color: var(--accent-text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .tunnel-error {
    color: var(--danger);
  }

  .peers-section {
    border-top: 1px solid var(--line);
    padding-top: 14px;
  }

  .peers-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 8px;
  }

  .peers-section h4 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--fg-strong);
  }

  .count-badge {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }

  .peers-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 150px;
    overflow-y: auto;
    padding: 2px;
  }

  /* Open, the editor is taller than the list's cap: the dialog scrolls, not the list. */
  .peers-list:has(:global(.me-edit)) {
    max-height: none;
  }

  .peer-item {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 32px;
    font-size: 13px;
    padding: 2px 6px;
    border-radius: var(--r-sm);
  }

  .write {
    margin-left: auto;
  }

  .avatar {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    color: #ffffff;
    font-size: 11px;
    font-weight: 700;
    display: grid;
    place-items: center;
    flex-shrink: 0;
  }

  .name {
    color: var(--ink);
    font-weight: 500;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (prefers-reduced-motion: reduce) {
    .modal-card,
    .pulse-dot {
      animation: none;
    }
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    .close-btn {
      width: 40px;
      height: 40px;
    }

    .link-box input,
    .copy-btn,
    .qr-btn,
    .internet-btn {
      height: 44px;
    }

    /* A row to open: a line of sixteen and twelve each side of it, forty in all. */
    details summary {
      min-height: 40px;
      padding: 12px 0;
      margin-bottom: 0;
      line-height: 16px;
    }

    /* Words to press keep their look, and are a finger tall round it. */
    .text-btn {
      display: inline-flex;
      align-items: center;
      min-height: 40px;
    }

    /* The row is as tall as the button in it, and no taller for its own padding. */
    .peer-item {
      min-height: 40px;
      padding-block: 0;
    }
  }

  :global(.draw-chrome.phone) .modal-card {
    padding: 16px 16px 20px;
  }

  /* On a phone the code is under its words, not beside them: there is no room beside. */
  :global(.draw-chrome.phone) .qr {
    flex-direction: column;
    align-items: flex-start;
  }
</style>
