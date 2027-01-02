<script lang="ts">
  /**
   * Mermaid to diagram — the oracle's "Mermaid to Excalidraw"
   * (`TTDDialog/MermaidToExcalidraw.tsx@1118751f`): the definition on the left, what Insert
   * places on the right, redrawn as it is typed, and Insert or Ctrl/Cmd+Enter puts it in
   * the middle of the view. The definition is kept for next time, as the oracle keeps it.
   *
   * The preview is a second engine, drawn by the same renderer through the same
   * `insertJson` as the board, so what it shows is what lands — labels laid out in the
   * board's fonts included. It takes no input.
   */
  import type { DrawElementDto } from "@drawnosaurus/contract";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import { DrawCanvas } from "@osionos/draw-engine/svelte";
  import { onMount } from "svelte";
  import { getBoardHost } from "../board/host.ts";
  import { mermaidToElements, sceneJson } from "../mermaid/importMermaid.ts";
  import { troubleWith, type Trouble } from "../host/feature.ts";
  import { takeFocus } from "./focusHandback.ts";
  import ReloadOffer from "./ReloadOffer.svelte";

  let {
    onInsert,
    onClose,
  }: {
    onInsert: (elements: DrawElementDto[]) => void;
    onClose: () => void;
  } = $props();

  const host = getBoardHost();

  /** The oracle's own example (`MermaidToExcalidraw.tsx@1118751f:27-28`). */
  const EXAMPLE =
    "flowchart TD\n A[Christmas] -->|Get money| B(Go shopping)\n B --> C{Let me think}\n C -->|One| D[Laptop]\n C -->|Two| E[iPhone]\n C -->|Three| F[Car]";
  const STORAGE_KEY = "drawnosaurus:mermaid-definition";
  /** How long typing rests before the preview is redrawn. */
  const SETTLE_MS = 200;

  function stored(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  function store(definition: string): void {
    try {
      localStorage.setItem(STORAGE_KEY, definition);
    } catch {
      // Private mode or no storage: the definition is simply not remembered.
    }
  }

  let definition = $state(stored() ?? EXAMPLE);
  let elements = $state.raw<DrawElementDto[]>([]);
  let error = $state<Trouble | null>(null);
  let preview = $state.raw<DrawEngine | null>(null);
  let syntax: HTMLTextAreaElement | undefined = $state();

  // Not `autofocus`, which a browser honours only for what was in the page as it loaded:
  // Svelte honours that itself, in a microtask that only fires when nothing in the
  // document is focused (`svelte@5.57.0/src/internal/client/dom/elements/misc.js:11`).
  // The dialog takes the focus and hands it back on close — `takeFocus`, and why it is
  // two things and not one, in `focusHandback.ts`.
  onMount(() => takeFocus(syntax));

  // Converted once typing settles; a result that arrives after a newer one started is dropped.
  let latest = 0;
  $effect(() => {
    const source = definition;
    const run = ++latest;
    const timer = setTimeout(async () => {
      if (!source.trim()) {
        elements = [];
        error = null;
        return;
      }
      // First, so that it is there after the Reload a missing parser offers.
      store(source);
      try {
        const converted = await mermaidToElements(source);
        if (run !== latest) return;
        elements = converted;
        error = null;
      } catch (cause) {
        const trouble = await troubleWith(cause, host.reload !== undefined);
        if (run !== latest) return;
        elements = [];
        error = trouble;
      }
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (!preview) return;
    preview.clear();
    if (elements.length === 0) return;
    preview.insertJson(sceneJson(elements));
    preview.zoomToFitSelection();
    preview.clearSelection();
  });

  function insert(): void {
    if (elements.length === 0) return;
    onInsert(elements);
    onClose();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      insert();
    }
  }
</script>

<div class="modal-backdrop">
  <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="mermaid-title">
    <div class="modal-header">
      <h3 id="mermaid-title">Mermaid to diagram</h3>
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
    <p class="description">
      Flowchart, sequence, class, entity relationship and state diagrams become shapes you can edit.
      Every other type is placed as a picture.
    </p>

    <div class="panels">
      <label class="panel">
        <span class="panel-title">Mermaid syntax</span>
        <textarea
          bind:this={syntax}
          bind:value={definition}
          onkeydown={onKeydown}
          spellcheck="false"
          placeholder="Write a Mermaid diagram definition here…"
        ></textarea>
      </label>
      <div class="panel">
        <span class="panel-title">Preview</span>
        <div class="preview" class:failed={error !== null}>
          <DrawCanvas ariaLabel="Mermaid preview" onReady={(engine) => (preview = engine)} />
          {#if error}
            <p class="error" role="alert"><ReloadOffer trouble={error} reload={host.reload} /></p>
          {/if}
        </div>
      </div>
    </div>

    <div class="actions">
      <span class="hint">Ctrl/Cmd+Enter</span>
      <button type="button" class="btn-primary" disabled={elements.length === 0} onclick={insert}>
        Insert ▸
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
    width: 960px;
    max-width: 94vw;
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
    justify-content: space-between;
    align-items: center;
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

  .description {
    margin: 8px 0 16px;
    font-size: 13px;
    line-height: 1.5;
    color: var(--muted);
  }

  .panels {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 16px;
  }

  .panel {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .panel-title {
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
  }

  textarea,
  .preview {
    height: 360px;
    box-sizing: border-box;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
  }

  textarea {
    width: 100%;
    font-family: var(--font-mono);
    font-size: 13px;
    line-height: 1.5;
    padding: 10px 12px;
    background: var(--chrome);
    color: var(--ink);
    resize: none;
  }

  textarea::placeholder {
    color: var(--muted);
  }

  textarea:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* The paper the drawing will be put on, not a sheet of the chrome. */
  .preview {
    position: relative;
    overflow: hidden;
    background: var(--surface);
  }

  /* A picture of the result, not a second board to draw on. */
  .preview :global(canvas) {
    pointer-events: none;
  }

  .preview.failed :global(canvas) {
    opacity: 0.25;
  }

  .error {
    position: absolute;
    inset: auto 0 0 0;
    margin: 0;
    padding: 10px 12px;
    font-family: var(--font-mono);
    font-size: 12px;
    white-space: pre-wrap;
    color: var(--danger);
    background: var(--chrome);
    border-top: 1px solid var(--line);
    max-height: 50%;
    overflow: auto;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 12px;
    margin-top: 16px;
  }

  /* The keys that do what the button does, drawn as keys. */
  .hint {
    padding: 3px 6px;
    border: 1px solid var(--keycap-edge);
    border-radius: 5px;
    background: var(--keycap);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    line-height: 1.2;
    color: var(--muted);
  }

  /* The one filled button of the sheet. */
  .btn-primary {
    height: 36px;
    padding: 0 18px;
    border: none;
    border-radius: var(--r-full);
    background: var(--fill);
    color: #ffffff;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .btn-primary:hover:not(:disabled) {
    filter: brightness(0.94);
  }

  .btn-primary:disabled {
    cursor: default;
  }

  /* A finger needs more than a pointer does, and has no keys to be told of. */
  @media (pointer: coarse) {
    .close-btn {
      width: 40px;
      height: 40px;
    }

    .btn-primary {
      height: 44px;
    }

    .hint {
      display: none;
    }
  }

  /*
    A phone: the two panels are one under the other, and shorter, and the button that puts
    the drawing on the board stays at the foot of the sheet whatever is rolled above it.
  */
  :global(.draw-chrome.phone) .modal-card {
    padding: 16px 16px 0;
  }

  :global(.draw-chrome.phone) textarea,
  :global(.draw-chrome.phone) .preview {
    height: min(200px, 24dvh);
  }

  :global(.draw-chrome.phone) .actions {
    position: sticky;
    bottom: 0;
    margin: 14px -16px 0;
    padding: 10px 16px 14px;
    border-top: 1px solid var(--line);
    background: var(--chrome);
  }
</style>
