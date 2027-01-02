<script lang="ts">
  /**
   * Draw with your AI.
   *
   * There is no AI in this app, and no server it could run on. A person asks the AI of
   * their choice — in a browser tab or a terminal — with the prompt this dialog hands
   * them, and pastes the answer back here: a Mermaid diagram or a sketch
   * (`ai/reply.ts`). What Insert will place is drawn beside it as it is pasted, by a
   * second engine through the same `insertJson` as the board, exactly as the Mermaid
   * dialog previews (`DrawMermaidModal.svelte`), so what it shows is what lands.
   *
   * Nothing typed or pasted here leaves the browser. The only thing this dialog sends
   * anywhere is nothing at all: the prompt goes to the clipboard, and the answer comes
   * from it.
   */
  import type { DrawElementDto } from "@drawnosaurus/contract";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import { DrawCanvas } from "@osionos/draw-engine/svelte";
  import { onMount } from "svelte";
  import { mermaidToElements, sceneJson } from "../mermaid/importMermaid.ts";
  import { replyElements } from "../ai/place.ts";
  import { TERMINAL_AGENTS, aiPrompt } from "../ai/prompt.ts";
  import { getBoardHost } from "../board/host.ts";
  import { readAiReply } from "../ai/reply.ts";
  import { keepAnswer, takeAnswer } from "../ai/keptAnswer.ts";
  import { troubleWith, type Trouble } from "../host/feature.ts";
  import { tabStorage } from "../reloadGate.ts";
  import { takeFocus } from "./focusHandback.ts";
  import ReloadOffer from "./ReloadOffer.svelte";

  let {
    onInsert,
    onClose,
  }: {
    onInsert: (elements: DrawElementDto[]) => void;
    onClose: () => void;
  } = $props();

  /** How long pasting rests before the preview is redrawn. */
  const SETTLE_MS = 200;

  // The guide's address is the host page's to give; in someone else's page there is none.
  const host = getBoardHost();
  const { aiGuideHref } = host;
  const guideUrl = aiGuideHref ? new URL(aiGuideHref, location.href).href : null;
  const prompt = aiPrompt(guideUrl);
  /** Skills from Hydrawn, in the gallery beside the guide (`gallery/SkillsSection.svelte`). */
  const skillsUrl = guideUrl ? new URL("gallery#skills", guideUrl).href : null;

  let answer = $state(takeAnswer(tabStorage()));
  let elements = $state.raw<DrawElementDto[]>([]);
  let error = $state<Trouble | null>(null);
  let preview = $state.raw<DrawEngine | null>(null);
  let copyButton: HTMLButtonElement | undefined = $state();
  let promptBox: HTMLTextAreaElement | undefined = $state();
  /** What the copy button last did: nothing yet, copied, or could not and showed the text. */
  let copied = $state<"idle" | "copied" | "manual">("idle");

  onMount(() => takeFocus(copyButton));

  async function copyPrompt(): Promise<void> {
    try {
      await navigator.clipboard.writeText(prompt);
      copied = "copied";
    } catch {
      // No clipboard permission, or plain http: show the prompt, selected, to copy by hand.
      copied = "manual";
      queueMicrotask(() => promptBox?.select());
    }
  }

  // As it is written: a tab that stops shuts this dialog without asking it. Forgotten when
  // she closes it herself (`DrawModals.svelte` › `closeAi`).
  $effect(() => {
    if (host.reload) keepAnswer(tabStorage(), answer);
  });

  // Read once pasting settles; a result that arrives after a newer one started is dropped.
  let latest = 0;
  $effect(() => {
    const source = answer;
    const run = ++latest;
    const timer = setTimeout(async () => {
      const reply = readAiReply(source);
      if (reply.kind === "empty") {
        elements = [];
        error = null;
        return;
      }
      try {
        const placed = await replyElements(reply, { mermaid: mermaidToElements });
        if (run !== latest) return;
        elements = placed;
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
    // A reply whose JSON the engine itself refuses is said so, not shown as an empty box.
    if (!preview.insertJson(sceneJson(elements))) {
      error = {
        said: "The board could not read these shapes. Ask the AI to follow the guide's format.",
        missed: false,
        reload: null,
      };
      elements = [];
      return;
    }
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
  <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="ai-title">
    <div class="modal-header">
      <h3 id="ai-title">Draw with your AI</h3>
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
      Use any AI you like. Hydrawn has none built in and sends your drawing nowhere: you give the AI
      a prompt, and paste its answer back here.
    </p>

    <section class="step" aria-labelledby="ai-step-1">
      <h4 id="ai-step-1"><span class="num" aria-hidden="true">1</span> Give your AI the prompt</h4>
      <div class="row">
        <button type="button" class="btn-primary" bind:this={copyButton} onclick={copyPrompt}>
          {copied === "copied" ? "Copied ✓" : "Copy the prompt"}
        </button>
        <!-- Spread: a file beside the app, which no-navigation-without-resolve cannot tell
             from a route without resolve(). -->
        {#if guideUrl}
          <a class="link" {...{ href: guideUrl }} target="_blank" rel="noopener noreferrer"
            >Read the full guide</a
          >
        {/if}
        {#if skillsUrl}
          <a class="link" {...{ href: skillsUrl }} target="_blank" rel="noopener noreferrer"
            >Skills to make a film</a
          >
        {/if}
        <span class="said" role="status" aria-live="polite">
          {#if copied === "copied"}
            Paste it into your AI, then describe what you want drawn.
          {:else if copied === "manual"}
            Your browser kept the clipboard closed. Copy the text below by hand.
          {/if}
        </span>
      </div>
      {#if copied === "manual"}
        <textarea
          class="prompt"
          bind:this={promptBox}
          readonly
          aria-label="The prompt to copy"
          value={prompt}
        ></textarea>
      {/if}
      <details>
        <summary>Using an AI in your terminal</summary>
        <p class="note">
          Any of these works, and so does any other. Install one, start it in a terminal, and paste
          the same prompt.
        </p>
        <ul class="agents">
          {#each TERMINAL_AGENTS as agent (agent.name)}
            <li>
              <!-- Spread: an address outside the app, as `GitHubLink.svelte`'s is. -->
              <a {...{ href: agent.docs }} target="_blank" rel="noopener noreferrer">{agent.name}</a
              >
              <code>{agent.install}</code>
              <span>then run <code>{agent.run}</code></span>
            </li>
          {/each}
        </ul>
      </details>
    </section>

    <section class="step" aria-labelledby="ai-step-2">
      <h4 id="ai-step-2"><span class="num" aria-hidden="true">2</span> Paste its answer</h4>
      <div class="panels">
        <label class="panel">
          <span class="panel-title">The AI's answer</span>
          <textarea
            bind:value={answer}
            onkeydown={onKeydown}
            spellcheck="false"
            placeholder="Paste the code block your AI answered with: a Mermaid diagram or a sketch."
          ></textarea>
        </label>
        <div class="panel">
          <span class="panel-title">What will be placed</span>
          <div class="preview" class:failed={error !== null}>
            <DrawCanvas
              ariaLabel="Preview of the AI's drawing"
              onReady={(engine) => (preview = engine)}
            />
            {#if error}
              <p class="error" role="alert"><ReloadOffer trouble={error} reload={host.reload} /></p>
            {/if}
          </div>
        </div>
      </div>
    </section>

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
    max-height: 92vh;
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

  .step {
    margin-bottom: 16px;
  }

  h4 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 10px;
    font-size: 13px;
    font-weight: 600;
    color: var(--fg-strong);
  }

  /* Which step it is: a quiet mark, for the filled thing on this sheet is its one button. */
  .num {
    flex: none;
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--track);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  .link,
  .agents a {
    font-size: 13px;
    color: var(--accent-text);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .said {
    font-size: 12px;
    color: var(--muted);
  }

  details {
    margin-top: 10px;
    font-size: 13px;
  }

  summary {
    cursor: pointer;
    color: var(--fg-strong);
    font-weight: 600;
  }

  .note {
    margin: 8px 0;
    font-size: 12px;
    color: var(--muted);
  }

  .agents {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .agents li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
    font-size: 12px;
    color: var(--muted);
  }

  code {
    padding: 2px 6px;
    border-radius: 5px;
    background: var(--track);
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: 12px;
    overflow-wrap: anywhere;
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
    height: 280px;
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

  textarea.prompt {
    height: 160px;
    margin-top: 10px;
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
    font-size: 12px;
    line-height: 1.4;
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

  .btn-primary {
    height: 36px;
    padding: 0 18px;
    border: none;
    border-radius: var(--r-full);
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }

  /* The one filled button of the sheet: what the dialog is for. */
  .actions .btn-primary {
    background: var(--fill);
    color: #ffffff;
  }

  .actions .btn-primary:hover:not(:disabled) {
    filter: brightness(0.94);
  }

  /* The first step's own button is a quiet one: it is on the way, not the end of it. */
  .row .btn-primary {
    padding: 0 16px;
    background: var(--track);
    color: var(--ink);
  }

  .row .btn-primary:hover {
    background: var(--bg-hover);
  }

  .btn-primary:disabled {
    cursor: default;
  }

  .btn-primary:focus-visible,
  .close-btn:focus-visible,
  summary:focus-visible,
  a:focus-visible,
  textarea:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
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

    /* A row to open: a line of sixteen and twelve each side of it, forty in all. */
    summary {
      min-height: 40px;
      padding: 12px 0;
      line-height: 16px;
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
    height: min(180px, 22dvh);
  }

  :global(.draw-chrome.phone) .actions {
    position: sticky;
    bottom: 0;
    margin: 0 -16px;
    padding: 10px 16px 14px;
    border-top: 1px solid var(--line);
    background: var(--chrome);
  }
</style>
