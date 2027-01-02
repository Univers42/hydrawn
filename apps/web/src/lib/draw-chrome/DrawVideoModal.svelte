<script lang="ts">
  import { filmControls } from "./filmUi.ts";
  import { FILMS_WORDS as fw } from "./filmsWords.ts";
  import { freeName, cleanName } from "./films.ts";
  const ui = filmControls();
  /**
   * "New video": her script and a shape in, a scene for each sentence out
   * (`docs/reference/make-a-video.md`).
   *
   * **No oracle** — Excalidraw has no scenes. The dialog cuts the script as the browser
   * cuts sentences (`video/script.ts`), shows every scene it would make with the length
   * the engine gives its words (`engine.targetMs`), and hands the sentences and the
   * answers to its host, which asks the engine for the scenes in one step. It makes
   * nothing itself and works out no time.
   *
   * What it asks besides the script is a list (`video/newVideo.ts` › `VIDEO_QUESTIONS`),
   * drawn in order: a new question is an entry there and its words in `video/words.ts`.
   */
  import { onMount } from "svelte";
  import { MAX_SCRIPT_SCENES } from "@osionos/draw-engine/types";
  import { takeFocus } from "./focusHandback.ts";
  import {
    VIDEO_QUESTIONS,
    keepAnswers,
    keepDraft,
    readAnswers,
    readDraft,
    type VideoAnswers,
  } from "../video/newVideo.ts";
  import { browserSegments, clock, estimate, splitScript, type Sentence } from "../video/script.ts";
  import { VIDEO_WORDS } from "../video/words.ts";

  let {
    targetMs,
    onMake,
    onClose,
  }: {
    /** The engine's estimate for a sentence of so many words, in milliseconds. */
    targetMs: (words: number) => number;
    /** Makes the scenes. The dialog closes itself afterwards. */
    onMake: (sentences: Sentence[], answers: VideoAnswers, film: string | null) => void;
    onClose: () => void;
  } = $props();

  const words = VIDEO_WORDS.newVideo;
  const storage = typeof localStorage === "undefined" ? null : localStorage;
  const segments = browserSegments(
    typeof navigator === "undefined" ? undefined : navigator.language,
  );

  let script = $state(readDraft(storage));
  let answers = $state<VideoAnswers>(readAnswers(storage));
  let field: HTMLTextAreaElement | undefined = $state();

  /** The name of each question and of each of its answers, by the question's id. */
  const named = {
    shape: { name: words.shape, options: words.shapes as Record<string, string> },
    split: { name: words.split, options: words.splits as Record<string, string> },
  } as const;

  const all = $derived(splitScript(script, answers.split, segments));
  const sentences = $derived(all.slice(0, MAX_SCRIPT_SCENES));
  const total = $derived(estimate(sentences, targetMs));

  onMount(() => takeFocus(field));

  // What she was writing is kept as she writes it: a slip of the finger loses nothing.
  $effect(() => keepDraft(storage, script));

  function answer(id: keyof VideoAnswers, option: string): void {
    answers = { ...answers, [id]: option };
    keepAnswers(storage, answers);
  }

  let edited = $state<string | null>(null);
  const nameRow = $derived(ui?.list.length && (!ui.more || ui.chip));
  const proposed = $derived(
    ui?.more
      ? (ui.chip?.name ?? "")
      : freeName(sentences[0]?.name ?? "", ui?.list.flatMap((f) => f.name ?? []) ?? []),
  );
  const name = $derived(cleanName(edited ?? proposed));
  const existing = $derived(ui?.list.find((f) => f.name === name));
  const restCount = $derived(ui?.list.find((f) => f.name === null)?.scenes.length ?? 0);
  function make(): void {
    if (sentences.length === 0) return;
    onMake(sentences, answers, nameRow ? name : null);
    script = "";
    keepDraft(storage, "");
    onClose();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      make();
    }
  }
</script>

<div class="modal-backdrop">
  <!-- Ctrl/Cmd+Enter from anywhere in it: a shape is chosen after the script is written. -->
  <div
    class="modal-card"
    role="dialog"
    aria-modal="true"
    aria-labelledby="video-title"
    tabindex="-1"
    onkeydown={onKeydown}
  >
    <div class="modal-header">
      <h3 id="video-title">
        {ui?.more && ui.chip ? fw.dialog.more(ui.chip.name ?? fw.rest) : words.title}
      </h3>
      <button type="button" class="close-btn" onclick={onClose} aria-label={words.close}>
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
    <p class="description">{words.lead}</p>

    {#if nameRow && ui}<div class="membership">
        <label class="membership-field"
          ><span class="panel-title">{fw.dialog.name}</span><input
            type="text"
            aria-label={fw.dialog.nameAria}
            maxlength="64"
            autocapitalize="off"
            autocorrect="off"
            autocomplete="off"
            spellcheck="false"
            enterkeyhint="done"
            value={edited ?? proposed}
            oninput={(e) => (edited = e.currentTarget.value)}
          /></label
        >
        <div class="membership-chips">
          {#each ui.list as f (f.name)}<button
              type="button"
              class="membership-chip"
              class:on={(f.name ?? null) === name}
              title={f.name ?? (ui.chip ? fw.rest : fw.dialog.here(f.scenes.length))}
              onclick={() => (edited = f.name ?? "")}
              ><span class="chip-name"
                >{f.name ?? (ui.chip ? fw.rest : fw.dialog.here(f.scenes.length))}</span
              >{#if f.name !== null || ui.chip}<span class="chip-count">{f.scenes.length}</span
                >{/if}</button
            >{/each}
        </div>
        <p class="membership-status" role="status">
          {name
            ? existing
              ? fw.dialog.into(name, existing.scenes.length)
              : fw.dialog.own
            : ui.chip
              ? fw.dialog.intoRest
              : fw.dialog.after(restCount)}
        </p>
      </div>{/if}
    <div class="panels">
      <div class="panel">
        <label class="panel-title" for="video-script">{words.script}</label>
        <textarea
          id="video-script"
          bind:this={field}
          bind:value={script}
          placeholder={words.placeholder}
        ></textarea>
        {#each VIDEO_QUESTIONS as question (question.id)}
          <fieldset class="question">
            <legend class="panel-title">{named[question.id].name}</legend>
            <div class="answers">
              {#each question.options as option (option)}
                <label class="answer" class:on={answers[question.id] === option}>
                  <input
                    type="radio"
                    name={`video-${question.id}`}
                    value={option}
                    checked={answers[question.id] === option}
                    onchange={() => answer(question.id, option)}
                  />
                  {#if question.id === "shape"}
                    <span class={`shape ${option}`} aria-hidden="true"></span>
                  {/if}
                  <span class="word">{named[question.id].options[option]}</span>
                  {#if question.id === "shape"}
                    <span class="for">{words.shapeFor[option as keyof typeof words.shapeFor]}</span>
                  {/if}
                </label>
              {/each}
            </div>
          </fieldset>
        {/each}
      </div>

      <div class="panel">
        <span class="panel-title" id="video-preview">{words.preview}</span>
        <ol class="scenes" aria-labelledby="video-preview">
          {#each sentences as sentence, index (index)}
            <li>
              <span class="step" aria-hidden="true">{index + 1}</span>
              <span class="note">{sentence.note}</span>
              <span class="time">{VIDEO_WORDS.seconds(targetMs(sentence.words) / 1000)}</span>
            </li>
          {:else}
            <li class="none">{words.nothing}</li>
          {/each}
        </ol>
        <!-- Said as it changes: the count and the length are the answer to what she typed. -->
        <p class="summary" role="status" aria-live="polite">
          {#if sentences.length > 0}
            {words.summary(sentences.length, clock(total))}
          {/if}
          {#if all.length > MAX_SCRIPT_SCENES}
            <span class="most">{words.tooMany(MAX_SCRIPT_SCENES)}</span>
          {/if}
        </p>
      </div>
    </div>

    <p class="hint">{words.hint}</p>
    <div class="actions">
      <button type="button" class="btn-secondary" onclick={onClose}>{words.cancel}</button>
      <button type="button" class="btn-primary" disabled={sentences.length === 0} onclick={make}>
        {words.make}
      </button>
    </div>
  </div>
</div>

<style>
  .membership {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 14px;
  }
  .membership-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .membership input {
    box-sizing: border-box;
    width: 100%;
    max-width: 100%;
    min-height: 36px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 16px;
  }
  .membership input:focus-visible,
  .membership-chip:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
  .membership-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: 112px;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
  }
  .membership-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    max-width: 100%;
    padding: 0 12px;
    border: 1px solid transparent;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  .membership-chip:hover:not(.on) {
    background: var(--bg-hover);
  }
  .membership-chip.on {
    border-color: var(--accent);
    background: var(--accent-subtle);
    color: var(--accent-text);
  }
  .chip-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chip-count {
    flex: none;
    font-size: 11px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .membership-status {
    margin: 0;
    font-size: 12px;
    line-height: 1.4;
    color: var(--muted);
  }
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
    width: 860px;
    max-width: 94vw;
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

  /* Side by side where there is room, one under the other on a phone. */
  .panels {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
    gap: 16px;
  }

  .panel {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .panel-title {
    padding: 0;
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
  }

  textarea,
  .scenes {
    box-sizing: border-box;
    border-radius: var(--r-md);
  }

  textarea {
    width: 100%;
    height: 200px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    background: var(--chrome);
    font: inherit;
    font-size: 14px;
    line-height: 1.45;
    color: var(--ink);
    resize: vertical;
  }

  textarea::placeholder {
    color: var(--muted);
  }

  .question {
    margin: 8px 0 0;
    padding: 0;
    border: none;
    min-width: 0;
  }

  .answers {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 6px;
  }

  /* One answer of a few: a quiet card, and the chosen one tinted and edged. */
  .answer {
    flex: 1 1 96px;
    min-width: 0;
    display: grid;
    justify-items: center;
    gap: 2px;
    padding: 8px 6px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: var(--track);
    font-size: 13px;
    text-align: center;
    cursor: pointer;
  }

  .answer:hover:not(.on) {
    background: var(--bg-hover);
  }

  .answer.on {
    border-color: var(--accent);
    background: var(--accent-subtle);
    color: var(--accent-text);
  }

  /* The radio is the control; the card is what is seen. Kept in the tree for the keys. */
  .answer input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .answer:has(input:focus-visible) {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .word {
    font-weight: 600;
  }

  .for {
    font-size: 11px;
    color: var(--muted);
  }

  /* The shape itself, small: sixteen by nine, nine by sixteen, one by one. */
  .shape {
    display: block;
    border: 1.5px solid currentColor;
    border-radius: 2px;
    opacity: 0.7;
  }

  .shape.landscape {
    width: 32px;
    height: 18px;
    margin: 7px 0;
  }

  .shape.vertical {
    width: 18px;
    height: 32px;
  }

  .shape.square {
    width: 24px;
    height: 24px;
    margin: 4px 0;
  }

  /* What the words will be cut into: a list to read, sunk, not a field to type in. */
  .scenes {
    flex: 1;
    min-height: 120px;
    max-height: 340px;
    margin: 0;
    padding: 6px 10px;
    overflow-y: auto;
    list-style: none;
    background: var(--track);
  }

  .scenes li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 6px 0;
    font-size: 13px;
    line-height: 1.4;
  }

  .scenes li + li {
    border-top: 1px solid var(--line);
  }

  .scenes .none {
    color: var(--muted);
  }

  .step {
    flex: none;
    min-width: 18px;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .note {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .time {
    flex: none;
    font-size: 11px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .summary {
    min-height: 18px;
    margin: 2px 0 0;
    font-size: 13px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .most {
    display: block;
    font-weight: 400;
    color: var(--muted);
  }

  .hint {
    margin: 14px 0 0;
    font-size: 12px;
    line-height: 1.45;
    color: var(--muted);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 8px;
    margin-top: 16px;
  }

  .btn-primary,
  .btn-secondary {
    height: 36px;
    padding: 0 16px;
    border: none;
    border-radius: var(--r-full);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }

  /* The one filled button of the sheet. */
  .btn-primary {
    padding: 0 18px;
    background: var(--fill);
    color: #ffffff;
  }

  .btn-primary:hover:not(:disabled) {
    filter: brightness(0.94);
  }

  .btn-secondary {
    background: var(--track);
    color: var(--ink);
  }

  .btn-secondary:hover {
    background: var(--bg-hover);
  }

  .btn-primary:disabled {
    cursor: default;
  }

  /* A finger's size, on the screens that are touched. */
  @media (pointer: coarse) {
    .btn-primary,
    .btn-secondary {
      min-height: 44px;
    }

    .close-btn {
      min-width: 44px;
      min-height: 44px;
    }

    /* An answer of one word is a card as tall as a finger, its word in the middle of it. */
    .answer {
      min-height: 44px;
      align-content: center;
    }
  }

  .btn-primary:focus-visible,
  .btn-secondary:focus-visible,
  .close-btn:focus-visible,
  textarea:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /*
    A phone: the button that makes the scenes stays at the foot of the sheet, whatever is
    rolled above it, and the box to write in leaves room for the answers under it.
  */
  :global(.draw-chrome.phone) .modal-card {
    padding: 16px 16px 0;
  }

  :global(.draw-chrome.phone) textarea {
    height: 140px;
  }

  :global(.draw-chrome.phone) .actions {
    position: sticky;
    bottom: 0;
    margin: 12px -16px 0;
    padding: 10px 16px 14px;
    border-top: 1px solid var(--line);
    background: var(--chrome);
  }
</style>
