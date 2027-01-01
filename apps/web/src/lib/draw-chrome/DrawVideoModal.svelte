<script lang="ts">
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
    onMake: (sentences: Sentence[], answers: VideoAnswers) => void;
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

  function make(): void {
    if (sentences.length === 0) return;
    onMake(sentences, answers);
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
      <h3 id="video-title">{words.title}</h3>
      <button type="button" class="close-btn" onclick={onClose} aria-label={words.close}>✕</button>
    </div>
    <p class="description">{words.lead}</p>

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
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.45);
    display: grid;
    place-items: center;
    z-index: 100;
    backdrop-filter: blur(3px);
  }

  .modal-card {
    box-sizing: border-box;
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 14px;
    padding: 24px;
    width: 860px;
    max-width: 94vw;
    max-height: calc(100dvh - 2rem);
    overflow-y: auto;
    box-shadow: var(--shadow-lg);
  }

  .modal-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .modal-header h3 {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
  }

  .close-btn {
    border: none;
    background: transparent;
    font-size: 16px;
    cursor: pointer;
    color: var(--muted);
    padding: 4px 8px;
    border-radius: var(--r-sm);
  }

  .description {
    margin: 8px 0 16px;
    font-size: 13px;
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
    font-weight: 600;
    color: var(--muted);
  }

  textarea,
  .scenes {
    box-sizing: border-box;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--bg);
  }

  textarea {
    width: 100%;
    height: 200px;
    padding: 10px 12px;
    font: inherit;
    font-size: 14px;
    line-height: 1.45;
    color: var(--ink);
    resize: vertical;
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

  .answer {
    flex: 1 1 96px;
    min-width: 0;
    display: grid;
    justify-items: center;
    gap: 2px;
    padding: 8px 6px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
    font-size: 13px;
    text-align: center;
    cursor: pointer;
  }

  .answer.on {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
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

  .scenes {
    flex: 1;
    min-height: 120px;
    max-height: 340px;
    margin: 0;
    padding: 6px;
    overflow-y: auto;
    list-style: none;
  }

  .scenes li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 5px 4px;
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
    font-weight: 700;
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
    margin-top: 14px;
  }

  .btn-primary,
  .btn-secondary {
    padding: 8px 16px;
    border-radius: 8px;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .btn-primary {
    background: var(--fill);
    color: #ffffff;
    border: none;
  }

  .btn-secondary {
    background: var(--surface);
    color: var(--fg-strong);
    border: 1px solid var(--line);
  }

  .btn-primary:disabled {
    opacity: 0.5;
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
  }

  .btn-primary:focus-visible,
  .btn-secondary:focus-visible,
  .close-btn:focus-visible,
  textarea:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
</style>
