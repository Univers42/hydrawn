<script lang="ts">
  import { onMount } from "svelte";
  import { takeFocus } from "./focusHandback.ts";

  /**
   * A question with two answers, asked in the board's own chrome.
   *
   * Excalidraw's `ConfirmDialog.tsx@1118751f:21-78`: a small dialog, Cancel then a
   * danger-coloured Confirm, and closing it any other way is Cancel. It replaces the
   * browser's `confirm()`, which is unstyled, stops the page, and is answered "no" at once
   * by a host that suppresses dialogs — so the action behind it silently did nothing there.
   *
   * Escape and a click on the backdrop are Cancel. Keys pressed here stop here, so the
   * board behind does not answer them. Cancel takes the focus first: the safe answer is the
   * one a stray Enter gives.
   */
  let {
    title,
    message,
    confirmText = "Confirm",
    cancelText = "Cancel",
    onConfirm,
    onCancel,
  }: {
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    onConfirm: () => void;
    onCancel: () => void;
  } = $props();

  let cancel: HTMLButtonElement | undefined;
  onMount(() => takeFocus(cancel));

  function onKeyDown(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  }
</script>

<div
  class="confirm-backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) onCancel();
  }}
>
  <div
    class="confirm-card"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="confirm-title"
    aria-describedby="confirm-message"
    tabindex="-1"
    onkeydown={onKeyDown}
  >
    <h3 id="confirm-title">{title}</h3>
    <p id="confirm-message">{message}</p>
    <div class="actions">
      <button type="button" bind:this={cancel} onclick={onCancel}>{cancelText}</button>
      <button type="button" class="danger" onclick={onConfirm}>{confirmText}</button>
    </div>
  </div>
</div>

<style>
  /* The scrim and the sheet of every window of the board (`DrawShortcutsDialog.svelte`),
     over the other windows: a question is asked from inside one too. */
  .confirm-backdrop {
    position: fixed;
    inset: 0;
    z-index: 110;
    display: grid;
    place-items: center;
    padding: 1rem;
    background: var(--scrim);
  }

  .confirm-card {
    box-sizing: border-box;
    width: min(22rem, 100%);
    padding: 22px 24px 20px;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-xl);
    background: var(--chrome);
    color: var(--ink);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--shadow-lg);
    outline: none;
  }

  h3 {
    margin: 0 0 6px;
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--fg-strong);
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--muted);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 20px;
  }

  /* The quiet answer, and the safe one. */
  .actions button {
    min-width: 5rem;
    height: 36px;
    padding: 0 16px;
    border: none;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .actions button:hover {
    background: var(--bg-hover);
  }

  .actions button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* The one filled button of the sheet, and what it does cannot be undone from here. */
  .actions .danger {
    background: var(--danger-fill);
    color: #ffffff;
  }

  .actions .danger:hover {
    background: var(--danger-fill);
    filter: brightness(0.92);
  }

  /* A finger needs more than a pointer does; and on a phone each answer is half the row. */
  @media (pointer: coarse) {
    .actions button {
      height: 44px;
    }
  }

  :global(.draw-chrome.phone) .actions button {
    flex: 1;
  }
</style>
