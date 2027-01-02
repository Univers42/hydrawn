<script lang="ts">
  /**
   * Asking for a link to embed.
   *
   * Whether a link *can* be embedded, and what it rewrites to, are the engine's — see
   * `resolveEmbed`. This asks the question before anything is placed, so someone pasting
   * a link that will not work is told so here rather than left with an empty box on the
   * board to delete.
   */
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import { onMount } from "svelte";
  import { ALLOWED_EMBED_HOSTS } from "./embed.ts";

  let {
    engine,
    initial = "",
    onInsert,
    onClose,
  }: {
    engine: DrawEngine | null;
    /** The link an embed already has, when this changes it rather than adding one. */
    initial?: string;
    onInsert: (url: string) => void;
    onClose: () => void;
  } = $props();

  // The starting value only: from here on it is what is typed.
  // svelte-ignore state_referenced_locally
  let link = $state(initial);
  const editing = $derived(initial !== "");

  /** What the engine makes of what has been typed so far. */
  const resolved = $derived(link.trim() ? (engine?.resolveEmbed(link.trim()) ?? null) : null);
  const rejected = $derived(link.trim().length > 0 && resolved === null);

  function handleInsert(): void {
    const url = link.trim();
    if (!url || rejected) return;
    onInsert(url);
    onClose();
  }

  function handleKeydown(event: KeyboardEvent): void {
    // A one-field dialog: Enter is the button.
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleInsert();
    }
  }

  /**
   * Escape closes it, as it closes every other dialog here.
   *
   * It did not: this one is drawn by the surface rather than by the dialogs' own
   * layer, so it missed the Escape handling that layer does — and a dialog that can
   * only be left with the mouse is a dialog a keyboard cannot use.
   */
  function handleWindowKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    event.preventDefault();
    onClose();
  }

  let field: HTMLInputElement | undefined = $state();

  // Not `autofocus`: Svelte honours that itself, in a microtask that only fires when
  // nothing in the document is focused
  // (`svelte@5.57.0/src/internal/client/dom/elements/misc.js:11`), and two of the four
  // paths that open this — the palette and the engine's own `W` — leave the board
  // focused, so the field never took it and a keypress meant for the link drew.
  onMount(() => field?.focus());
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="embed-title">
  <div class="modal-card">
    <div class="modal-header">
      <h3 id="embed-title">{editing ? "Change the embedded link" : "Embed a web page"}</h3>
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

    <input
      bind:this={field}
      bind:value={link}
      onkeydown={handleKeydown}
      type="url"
      placeholder="https://www.youtube.com/watch?v=…"
      aria-label="Link to embed"
      aria-invalid={rejected}
    />

    {#if rejected}
      <p class="error-msg" role="alert">
        That link cannot be embedded. Only these sites are allowed:
        {ALLOWED_EMBED_HOSTS.join(", ")}.
      </p>
    {:else if resolved}
      <p class="resolved" role="status">
        {resolved.kind === "video" ? "Video" : "Page"} · embeds as
        <code>{resolved.url}</code>
      </p>
    {:else}
      <p class="hint">
        Paste a link — a video, a post, a song, a map, a document or a sandbox — or the embed code a
        site gives you. It is framed on the board and stays live; click its middle to use it.
      </p>
    {/if}

    <div class="actions">
      <button type="button" class="btn-cancel" onclick={onClose}>Cancel</button>
      <button type="button" class="btn-primary" disabled={!resolved} onclick={handleInsert}>
        {editing ? "Save" : "Embed"}
      </button>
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
    width: min(34rem, calc(100vw - 2rem));
    padding: 20px 24px 24px;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-xl);
    background: var(--chrome);
    color: var(--ink);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--shadow-lg);
  }

  .modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 14px;
  }

  h3 {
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

  input {
    box-sizing: border-box;
    width: 100%;
    height: 36px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--chrome);
    color: var(--ink);
    font-size: 13px;
  }

  input::placeholder {
    color: var(--muted);
  }

  input[aria-invalid="true"] {
    border-color: var(--danger);
  }

  .hint,
  .resolved,
  .error-msg {
    margin: 10px 0 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--muted);
  }

  .error-msg {
    color: var(--danger);
  }

  /* The resolved URL is often long, and wrapping it is better than a scrollbar in a
     line of prose. */
  .resolved code {
    font-family: var(--font-mono);
    overflow-wrap: anywhere;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 20px;
  }

  /* A quiet button; and the one filled one, which is what the dialog is for. */
  .actions button {
    height: 36px;
    padding: 0 16px;
    border: none;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .actions button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .actions .btn-primary {
    padding: 0 18px;
    background: var(--fill);
    color: #ffffff;
  }

  .actions .btn-primary:hover:not(:disabled) {
    background: var(--fill);
    filter: brightness(0.94);
  }

  .actions .btn-primary:disabled {
    cursor: not-allowed;
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    .close-btn {
      width: 40px;
      height: 40px;
    }

    input,
    .actions button {
      height: 44px;
    }
  }

  :global(.draw-chrome.phone) .modal-card {
    padding: 16px 16px 20px;
  }
</style>
