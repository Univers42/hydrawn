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
  .confirm-backdrop {
    position: fixed;
    inset: 0;
    z-index: 110;
    display: grid;
    place-items: center;
    padding: 1rem;
    background: color-mix(in srgb, var(--canvas, #fff) 45%, transparent);
    backdrop-filter: blur(5px);
  }

  .confirm-card {
    width: min(22rem, 100%);
    padding: 1.25rem 1.25rem 1rem;
    border: 1px solid var(--line);
    border-radius: 0.875rem;
    background: var(--surface);
    color: var(--text);
    box-shadow:
      0 1px 2px rgb(0 0 0 / 8%),
      0 18px 48px rgb(0 0 0 / 18%);
    outline: none;
  }

  h3 {
    margin: 0 0 0.375rem;
    font-size: 0.9375rem;
    font-weight: 600;
  }

  p {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.5;
    color: var(--muted);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    margin-top: 1.125rem;
  }

  .actions button {
    min-width: 5rem;
    padding: 0.4375rem 0.875rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 0.8125rem;
    cursor: pointer;
  }

  .actions button:hover {
    background: color-mix(in srgb, var(--text) 6%, var(--surface));
  }

  .actions button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .actions .danger {
    border-color: var(--danger-fill);
    background: var(--danger-fill);
    color: #fff;
  }

  .actions .danger:hover {
    border-color: #c92a2a;
    background: #c92a2a;
  }
</style>
