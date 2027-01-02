<script lang="ts">
  import { onMount } from "svelte";
  import type { AiLinkState } from "../ai/aiLink.ts";
  import { getBoardHost } from "../board/host.ts";
  import type { Trouble } from "../host/feature.ts";
  import {
    AI_CLIENTS,
    AI_CONNECT_LABEL,
    aiStatus,
    clientSetup,
    downloadCommand,
    pairCommand,
    osOf,
    type AiClientId,
  } from "./aiConnect.ts";
  import { takeFocus } from "./focusHandback.ts";
  import ReloadOffer from "./ReloadOffer.svelte";
  import { copyText } from "./share.ts";

  /**
   * How a person connects the AI they already use to the board they have open, and the
   * one place the link is turned on and off.
   *
   * The dialog shows and asks; it decides nothing. What each client has to be told is
   * `aiConnect.ts`'s, the link's state is `aiLink.ts`'s, and what the AI may then do is
   * `aiTools.ts`'s.
   */
  let {
    link,
    code,
    trouble = null,
    onTurnOn,
    onTurnOff,
    onAllow,
    onDeny,
    onNewCode,
    webTools = null,
    onWebTools = () => {},
    onClose,
  }: {
    /** The link as it stands. */
    link: AiLinkState;
    /** This browser's pairing code; empty until it is known. */
    code: string;
    /** What the link or the browser's switch is made of did not come (`host/feature.ts`). */
    trouble?: Trouble | null;
    onTurnOn: () => void;
    onTurnOff: () => void;
    /** The owner's yes and no to the AI client now asking. */
    onAllow: () => void;
    onDeny: () => void;
    /** Replaces the pairing: every AI set up with the old code stops reaching this browser. */
    onNewCode: () => void;
    /**
     * Whether the board's tools are offered to this browser's own agent (WebMCP,
     * `ai/webTools.ts`) — or null where the browser has no such thing to offer them to,
     * and nothing of it is shown.
     */
    webTools?: { on: boolean } | null;
    onWebTools?: (on: boolean) => void;
    onClose: () => void;
  } = $props();

  const host = getBoardHost();

  let card: HTMLDivElement | undefined;

  const os = osOf(typeof navigator === "undefined" ? "" : navigator.platform);
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  let client = $state<AiClientId>("claude-code");
  /** Which block was copied last, for its button's word — or that one did not copy. */
  let copied = $state<"download" | "pair" | "setup" | null>(null);
  let copyFailed = $state(false);
  /** "New code" is asking whether to. */
  let confirmingCode = $state(false);

  const status = $derived(aiStatus(link));
  const download = $derived(downloadCommand(origin, os));
  const pair = $derived(pairCommand(code, os));
  const setup = $derived(clientSetup(client, os));
  const on = $derived(link.status !== "off");

  onMount(() => {
    // An open dialog takes the focus and hands it back on close (`focusHandback.ts`).
    const handBack = takeFocus(card);
    card?.querySelector<HTMLElement>("[data-first]")?.focus();
    return handBack;
  });

  async function copy(which: "download" | "pair" | "setup", text: string): Promise<void> {
    if (await copyText(text)) {
      copied = which;
      copyFailed = false;
      setTimeout(() => {
        if (copied === which) copied = null;
      }, 2000);
    } else {
      // Nothing reached the clipboard: say so, and leave the text to copy by hand.
      copyFailed = true;
    }
  }
</script>

<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ai-connect-title">
  <div class="modal-card pop-in" tabindex="-1" bind:this={card}>
    <div class="modal-header">
      <h3 id="ai-connect-title">{AI_CONNECT_LABEL}</h3>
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

    <p class="lead">
      Let the AI you already use — in your terminal, your editor or a desktop app — read this board
      and draw on it. Nothing leaves this browser until you turn the link on.
    </p>

    <section class="link" aria-label="The link">
      <span class="pill" data-tone={status.tone} role="status" aria-live="polite">
        <span class="dot"></span>
        {status.text}
      </span>
      {#if link.status === "asking"}
        <button type="button" class="primary" data-first onclick={onAllow}>Allow</button>
        <button type="button" class="quiet" onclick={onDeny}>Decline</button>
      {:else if on}
        <button type="button" class="quiet" data-first onclick={onTurnOff}>Turn off</button>
      {:else}
        <button type="button" class="primary" data-first disabled={!code} onclick={onTurnOn}>
          Turn on
        </button>
      {/if}
    </section>
    {#if trouble}
      <p class="ask" role="alert">
        {#if trouble.missed}
          <ReloadOffer {trouble} reload={host.reload} />
        {:else}
          This part of the app could not load. Close this and open it to try again.
        {/if}
      </p>
    {/if}
    {#if link.status === "asking"}
      <p class="ask" role="alert">
        An AI client that has this browser's code wants to read and draw on this board. Allow it
        only if you just asked your AI to.
      </p>
    {/if}

    <ol class="steps">
      <li>
        <h4>Get the bridge <span class="once">once</span></h4>
        <p>
          A small program your AI client starts when it needs the board. Run this in a terminal; it
          needs <a href="https://nodejs.org" target="_blank" rel="noreferrer">Node.js</a> 22 or newer.
        </p>
        <div class="cmd">
          <pre><code>{download}</code></pre>
          <button type="button" class="copy-btn" onclick={() => void copy("download", download)}>
            {copied === "download" ? "Copied!" : "Copy"}
          </button>
        </div>
      </li>
      <li>
        <h4>Pair this computer <span class="once">once, and after a new code</span></h4>
        <p>
          Saves this browser's code on your computer, in a file only you can read. Your AI's own
          settings never hold it.
        </p>
        <div class="cmd">
          <pre><code>{pair}</code></pre>
          <button type="button" class="copy-btn" onclick={() => void copy("pair", pair)}>
            {copied === "pair" ? "Copied!" : "Copy"}
          </button>
        </div>
      </li>
      <li>
        <h4>Tell your AI about it <span class="once">once per AI</span></h4>
        <div class="clients" role="group" aria-label="Your AI">
          {#each AI_CLIENTS as option (option.id)}
            <button
              type="button"
              class="client"
              aria-pressed={client === option.id}
              onclick={() => (client = option.id)}
            >
              {option.name}
            </button>
          {/each}
        </div>
        {#if setup.where}
          <p>{setup.where}</p>
        {:else}
          <p>Run this in a terminal, then restart the AI client if it was open.</p>
        {/if}
        <div class="cmd" class:tall={setup.kind === "json"}>
          <pre><code>{setup.text}</code></pre>
          <button type="button" class="copy-btn" onclick={() => void copy("setup", setup.text)}>
            {copied === "setup" ? "Copied!" : "Copy"}
          </button>
        </div>
      </li>
      <li>
        <h4>Turn the link on, and ask</h4>
        <p>
          Then ask your AI for a drawing — “draw the architecture of this project on my Hydrawn
          board”. The first time, this dialog asks you to allow it.
        </p>
      </li>
    </ol>
    {#if copyFailed}
      <p class="copy-failed" role="alert">Could not copy — select the text and press Ctrl+C.</p>
    {/if}

    <p class="note">
      The code in the second command is this browser's key to the link: keep it to yourself. What
      your AI reads goes to whoever runs that AI; the relay in between carries only sealed data it
      cannot read. Everything the AI draws is yours to undo, one Ctrl+Z a step.
    </p>
    {#if webTools}
      <section class="browser-ai" aria-label="This browser's own AI">
        <div>
          <h4>This browser's own AI</h4>
          <p>
            Your browser can let its built-in assistant use this board directly, with nothing to
            install and no code. It reads and draws through the same tools, and what it reads goes
            to whoever runs it.
          </p>
        </div>
        <button
          type="button"
          class="switch"
          role="switch"
          aria-checked={webTools.on}
          aria-label="Let this browser's own AI use the board"
          onclick={() => onWebTools(!webTools.on)}
        >
          {webTools.on ? "On" : "Off"}
        </button>
      </section>
    {/if}
    <div class="recode">
      {#if confirmingCode}
        <span
          >Every paired AI client stops reaching this browser until you pair this computer again.{#if webTools?.on}
            This browser's own AI is a separate switch, above.{/if}</span
        >
        <button
          type="button"
          class="quiet danger"
          onclick={() => {
            confirmingCode = false;
            onNewCode();
          }}
        >
          Make a new code
        </button>
        <button type="button" class="quiet" onclick={() => (confirmingCode = false)}>Keep it</button
        >
      {:else}
        <button
          type="button"
          class="quiet"
          disabled={!code}
          onclick={() => (confirmingCode = true)}
        >
          New code…
        </button>
      {/if}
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
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: min(560px, calc(100vw - 32px));
    max-height: calc(100dvh - 2rem);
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

  .modal-card:focus {
    outline: none;
  }

  .modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .modal-header h3 {
    margin: 0;
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--fg-strong);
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

  .lead,
  .steps p {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--muted);
  }

  /* The link itself: what it is doing, and the button that changes that. */
  .link {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    padding: 10px 10px 10px 14px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
  }

  .pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-right: auto;
    font-size: 13px;
    font-weight: 600;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--muted);
  }

  .pill[data-tone="waiting"] .dot,
  .pill[data-tone="asking"] .dot {
    background: var(--warn);
  }

  .pill[data-tone="live"] .dot {
    background: var(--accent);
  }

  /* The one filled button of the sheet: the link is turned on, or an AI is let in. */
  .primary {
    height: 36px;
    padding: 0 18px;
    border: none;
    border-radius: var(--r-full);
    background: var(--fill);
    color: #ffffff;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .primary:hover:not(:disabled) {
    filter: brightness(0.94);
  }

  .primary:disabled,
  .quiet:disabled {
    cursor: default;
  }

  .quiet,
  .copy-btn {
    height: 36px;
    padding: 0 16px;
    border: none;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .quiet:hover:not(:disabled),
  .copy-btn:hover {
    background: var(--bg-hover);
  }

  .quiet.danger {
    color: var(--danger);
  }

  .ask,
  .copy-failed {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--danger);
  }

  .browser-ai {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 10px 10px 10px 14px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
  }

  .browser-ai h4 {
    margin: 0 0 2px;
    font-size: 13px;
    font-weight: 600;
    color: var(--fg-strong);
  }

  .browser-ai p {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.45;
  }

  /* It says On or Off in words; on, it is the chrome's one chosen state. */
  .switch {
    flex: none;
    min-width: 56px;
    height: 32px;
    padding: 0 12px;
    border: 1px solid transparent;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .switch[aria-checked="true"] {
    border-color: var(--accent);
    background: var(--accent-subtle);
    color: var(--accent-text);
  }

  .steps {
    margin: 0;
    padding: 0 0 0 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .steps li {
    min-width: 0;
  }

  .steps li::marker {
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
  }

  .steps li > * + * {
    margin-top: 8px;
  }

  .steps h4 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--fg-strong);
  }

  .once {
    margin-left: 6px;
    padding: 2px 8px;
    border-radius: var(--r-full);
    background: var(--track);
    font-size: 11px;
    font-weight: 500;
    color: var(--muted);
  }

  .steps a {
    color: var(--accent-text);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .clients {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .client {
    height: 28px;
    padding: 0 12px;
    border: 1px solid transparent;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
  }

  .client:hover:not([aria-pressed="true"]) {
    background: var(--bg-hover);
  }

  .client[aria-pressed="true"] {
    border-color: var(--accent);
    background: var(--accent-subtle);
    color: var(--accent-text);
    font-weight: 600;
  }

  .cmd {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }

  /* What is typed in a terminal: sunk, and in the terminal's own letters. */
  .cmd pre {
    flex: 1;
    min-width: 0;
    min-height: 36px;
    box-sizing: border-box;
    margin: 0;
    padding: 9px 12px;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--ink);
    font-size: 12px;
    font-family: var(--font-mono);
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    user-select: all;
  }

  .cmd.tall pre {
    max-height: 190px;
    overflow: auto;
    white-space: pre;
    overflow-wrap: normal;
  }

  .note {
    margin: 0;
    border-top: 1px solid var(--line);
    padding-top: 12px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--muted);
  }

  .recode {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .modal-card {
      animation: none;
    }
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    .close-btn,
    .client,
    .switch {
      height: 40px;
    }

    .close-btn {
      width: 40px;
    }

    .primary,
    .quiet,
    .copy-btn {
      height: 44px;
    }
  }

  :global(.draw-chrome.phone) .modal-card {
    padding: 16px 16px 20px;
  }
</style>
