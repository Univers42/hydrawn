<script lang="ts">
  import { onMount } from "svelte";
  import { shareLink } from "../sharing/secret.ts";
  import { copyText } from "./share.ts";
  import { takeFocus } from "./focusHandback.ts";
  import { qrSource } from "./qr.ts";
  import type { ChosenProfile } from "../realtime/collabProfile.ts";
  import OwnProfileRow from "./OwnProfileRow.svelte";

  let {
    slug,
    secret = null,
    onShare,
    profile = null,
    named = true,
    onProfile,
    onClose,
  }: {
    slug: string;
    /** The drawing's secret, when it is shared: the link is then already known. */
    secret?: Uint8Array | null;
    /** Mints the secret, writes the first copy, goes live, and answers with the link. */
    onShare?: () => Promise<string>;
    /** Who the person sharing is to the others, once the drawing is live; and whether they
     *  ever chose it. Until they have, their row asks (`OwnProfileRow.svelte`). */
    profile?: ChosenProfile | null;
    named?: boolean;
    onProfile?: ((chosen: ChosenProfile) => void) | undefined;
    onClose: () => void;
  } = $props();

  /** The link, once the drawing is shared. */
  let link = $state<string | null>(null);
  /** The link last copied, for its button's word — or one that did not copy. */
  let copied = $state(false);
  let copyFailed = $state(false);
  /** A share under way, and what went wrong with the last one. */
  let busy = $state(false);
  let failure = $state<string | null>(null);

  let card: HTMLDivElement | undefined;

  /**
   * The link of a drawing that is already shared: the one the page put in the address
   * bar, with the secret in its fragment. Opening the dialog again shows the same link.
   */
  const known = $derived(
    secret && typeof window !== "undefined"
      ? shareLink(window.location.origin, slug, secret)
      : null,
  );

  const shown = $derived(link ?? known);

  onMount(() => {
    // An open dialog takes the focus and hands it back on close — `takeFocus`, and why it
    // is two things and not one, in `focusHandback.ts`.
    const handBack = takeFocus(card);
    return handBack;
  });

  /**
   * The first control of the dialog takes the focus, as the oracle's does: it focuses the
   * first focusable element that is not the close button (`Dialog.tsx@1118751f:61-68`).
   * The link's own field is where a person would then read the link from.
   */
  $effect(() => {
    // Read what is on screen, so the effect runs again when the view changes.
    const view = shown;
    if (!card || !view) return;
    const control = card.querySelector<HTMLElement>("[data-first]");
    control?.focus();
  });

  async function share(): Promise<void> {
    if (!onShare) return;
    busy = true;
    failure = null;
    try {
      link = await onShare();
    } catch (error) {
      failure = error instanceof Error ? error.message : "the drawing could not be shared";
    } finally {
      busy = false;
    }
  }

  async function copy(): Promise<void> {
    if (!shown) return;
    if (await copyText(shown)) {
      copied = true;
      copyFailed = false;
      setTimeout(() => {
        copied = false;
      }, 2000);
    } else {
      // Nothing reached the clipboard: say so, and leave the text to copy by hand.
      copyFailed = true;
    }
  }
</script>

<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="public-share-title">
  <div class="modal-card pop-in" tabindex="-1" bind:this={card}>
    <div class="modal-header">
      <h3 id="public-share-title">Live collaboration</h3>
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

    {#if shown}
      <p class="lead">Send this link. Whoever opens it draws on this drawing with you, live.</p>
      <div class="link-row">
        <input
          readonly
          value={shown}
          aria-label="Share link"
          data-first
          onfocus={(event) => (event.currentTarget as HTMLInputElement).select()}
        />
        <button type="button" class="copy-btn" data-first onclick={() => void copy()}>
          {copied ? "Copied!" : "Copy link"}
        </button>
      </div>
      {#if copyFailed}
        <p class="copy-failed" role="alert">Could not copy — select the link and press Ctrl+C.</p>
      {/if}
      <div class="qr" role="img" aria-label="QR code for collaboration link">
        <img src={qrSource(shown)} alt="QR code of the share link" />
      </div>
      {#if profile}
        <section class="me" aria-label="You">
          <h4>You appear as</h4>
          <OwnProfileRow {profile} {named} {onProfile} />
        </section>
      {/if}
      <p class="note">
        The link carries the drawing's secret, and it is never sent to a server: whoever has it can
        draw on this drawing, and nobody else can read what is there.
      </p>
    {:else}
      <p class="lead">Invite people to draw on this drawing with you, live.</p>
      <button
        type="button"
        class="start-btn"
        data-first
        disabled={busy || !onShare}
        onclick={() => void share()}
      >
        {busy ? "Sharing…" : "Share live"}
      </button>
      {#if failure}
        <p class="copy-failed" role="alert">{failure}</p>
      {/if}
      <p class="note">
        The drawing is kept online as well, so the people you share it with still find it after you
        close the tab. The secret stays in the link: no server can read it.
      </p>
    {/if}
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
    width: min(460px, calc(100vw - 32px));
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

  .lead {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--muted);
  }

  .link-row {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 8px;
  }

  .link-row input {
    box-sizing: border-box;
    flex: 1;
    min-width: 0;
    height: 36px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--chrome);
    color: var(--ink);
    font-size: 12px;
    font-family: var(--font-mono);
  }

  /* The one filled button of the sheet: the drawing is shared, and then its link is taken. */
  .copy-btn,
  .start-btn {
    flex: none;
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

  .start-btn {
    height: 40px;
  }

  .copy-btn:hover,
  .start-btn:hover:not(:disabled) {
    filter: brightness(0.94);
  }

  .start-btn:disabled {
    cursor: default;
  }

  .copy-failed {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--danger);
  }

  /* The QR code's own box: white, so the code reads on a dark theme too
     (`ShareDialog.scss@1118751f:143-166`). */
  .qr {
    display: flex;
    justify-content: center;
    align-items: center;
    align-self: center;
    padding: 16px;
    background: #fff;
    border-radius: var(--r-md);
    border: 1px solid var(--glass-ring);
    width: 150px;
    height: 150px;
  }

  .qr img {
    width: 150px;
    height: 150px;
  }

  .me {
    padding-top: 12px;
    border-top: 1px solid var(--line);
  }

  .me h4 {
    margin: 0 0 6px;
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
  }

  .note {
    margin: 0;
    border-top: 1px solid var(--line);
    padding-top: 12px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .modal-card {
      animation: none;
    }
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    .close-btn {
      width: 40px;
      height: 40px;
    }

    .link-row input,
    .copy-btn,
    .start-btn {
      height: 44px;
    }
  }

  :global(.draw-chrome.phone) .modal-card {
    padding: 16px 16px 20px;
  }
</style>
