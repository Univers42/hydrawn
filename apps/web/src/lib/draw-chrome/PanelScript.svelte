<script lang="ts">
  import { tick } from "svelte";
  import { clock, scriptTotal, type ScriptRow } from "../video/script.ts";
  import { VIDEO_WORDS } from "../video/words.ts";
  import { rootOf } from "./shadowRoot.ts";
  import { historyKey } from "./shortcuts.ts";
  import { giveKeysBack } from "./textEditor.ts";

  /**
   * The board tab's Script section: what is said over each scene, in the order the
   * scenes are played, each with how long it lasts, and the length of all of them.
   *
   * A view. The sentences are the frames' own (`scene.note`), the lengths are the
   * engine's (`scenePlan`), and a sentence changed here goes back through the engine,
   * which works the scene's new length out of its words (`engine.setSceneNote`).
   */
  let {
    rows,
    flies,
    onNote,
    onVisit,
    onNewVideo,
    onHistory,
  }: {
    rows: readonly ScriptRow[];
    /** Whether any scene gives way by flying: the camera's flights are then not in the total. */
    flies: boolean;
    onNote: (frameId: string, note: string) => void;
    onVisit: (frameId: string) => void;
    /** Opens "New video"; unset where there is nothing to make scenes with. */
    onNewVideo?: (() => void) | undefined;
    /** The board's own undo and redo, for a sentence with nothing typed since it was kept. */
    onHistory: (step: "undo" | "redo") => void;
  } = $props();

  const words = VIDEO_WORDS.script;
  const total = $derived(scriptTotal(rows));

  /**
   * A board of frames nobody wrote a sentence for is not a script: its scenes are listed
   * once, in the Scenes section, and this one stays a line and two buttons until she asks
   * for a field on each scene — or until one of them has a sentence.
   */
  let writing = $state(false);
  const listed = $derived(writing || rows.some((row) => row.note !== ""));

  /** As tall as what is written in it, so a long sentence is read without scrolling. */
  function fit(field: HTMLTextAreaElement): void {
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }

  /** The field typed in since its sentence was last kept: its undo and redo are its own. */
  let typedIn: HTMLTextAreaElement | null = null;

  /**
   * Ctrl+Z in a sentence takes back what is being typed; once there is nothing of that
   * left, it is the board's, as everywhere else in the panel — a sentence kept by mistake
   * could not be taken back without leaving it.
   */
  function boardsHistory(event: KeyboardEvent, row: ScriptRow): "undo" | "redo" | null {
    const field = event.currentTarget as HTMLTextAreaElement;
    const step = field.value === row.note ? historyKey(event) : null;
    // Typing undone to its beginning can still be redone, by the field.
    return step === "redo" && typedIn === field ? null : step;
  }

  /** Kept, when it says something else than what is kept already. */
  function keep(row: ScriptRow, field: HTMLTextAreaElement): void {
    typedIn = null;
    if (field.value !== row.note) onNote(row.frameId, field.value);
  }

  /**
   * Does `change` and leaves the cursor at the end of the sentence it was in. Another
   * sentence is another field (`{#key}` below), so the one typed in may be gone by then.
   */
  function stayIn(field: HTMLTextAreaElement, index: number, change: () => void): void {
    const list = field.closest("ol");
    change();
    void tick().then(() => {
      const now = field.isConnected ? field : list?.querySelectorAll("textarea")[index];
      now?.focus();
      now?.setSelectionRange(now.value.length, now.value.length);
    });
  }

  /**
   * Enter keeps the sentence and stays in it, at its end: a sentence has no line breaks,
   * and the next thing is often another word. Escape is the one that leaves — the sentence
   * as it was kept, and the keys to the board.
   */
  function onKeydown(event: KeyboardEvent, row: ScriptRow, index: number): void {
    const field = event.currentTarget as HTMLTextAreaElement;
    // Enter and Escape are an accent's or a character's own while one is being composed.
    if (event.isComposing) return;
    const history = boardsHistory(event, row);
    if (history !== null) {
      event.preventDefault();
      event.stopPropagation();
      if (history === "undo") typedIn = null;
      stayIn(field, index, () => onHistory(history));
    } else if (event.key === "Enter") {
      event.preventDefault();
      stayIn(field, index, () => keep(row, field));
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      field.value = row.note;
      fit(field);
      giveKeysBack(rootOf(field));
    } else if (event.altKey && (event.key === "PageUp" || event.key === "PageDown")) {
      event.preventDefault();
      toSentence(field, index + (event.key === "PageUp" ? -1 : 1));
    }
  }

  /**
   * Alt+Page Up and Page Down, in a sentence: the scene before's, or the next one's, with
   * the cursor at its end. The board goes from scene to scene with the same two keys.
   */
  function toSentence(field: HTMLTextAreaElement, index: number): void {
    const next = field.closest("ol")?.querySelectorAll("textarea")[index];
    if (!next) return;
    // Leaving a field that says something else keeps it, as Tab does.
    next.focus();
    next.setSelectionRange(next.value.length, next.value.length);
  }

  function sized(field: HTMLTextAreaElement, _note: string): { update: (note: string) => void } {
    fit(field);
    return { update: () => fit(field) };
  }
</script>

{#if !listed}
  <p class="empty">{words.empty}</p>
  {#if rows.length > 0}
    <button
      type="button"
      class="new"
      onmousedown={(event) => event.preventDefault()}
      onclick={() => (writing = true)}
    >
      {words.write}
    </button>
  {/if}
{:else}
  <ol>
    {#each rows as row, index (row.frameId)}
      <li>
        <button
          type="button"
          class="step"
          aria-label={words.visit(index + 1, row.name)}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => onVisit(row.frameId)}>{index + 1}</button
        >
        <!--
          A field for each sentence it has held, not one whose words are changed under it: a
          field keeps its own list of what was typed, and once the board's undo had put
          another sentence in it, its next undo laid old words over the new (Safari).
        -->
        {#key row.note}
          <textarea
            rows="1"
            aria-label={words.sentence(index + 1)}
            placeholder={words.unsaid}
            value={row.note}
            use:sized={row.note}
            oninput={(event) => {
              typedIn = event.currentTarget;
              fit(event.currentTarget);
            }}
            onchange={(event) => keep(row, event.currentTarget)}
            onkeydown={(event) => onKeydown(event, row, index)}
          ></textarea>
        {/key}
        <span class="time">{VIDEO_WORDS.seconds(row.lengthMs / 1000)}</span>
      </li>
    {/each}
  </ol>
  <p class="total">{words.total(rows.length, clock(total))}</p>
  {#if flies && rows.length > 1}
    <p class="hint">{words.flights}</p>
  {/if}
{/if}
{#if onNewVideo}
  <button
    type="button"
    class="new"
    onmousedown={(event) => event.preventDefault()}
    onclick={onNewVideo}
  >
    {listed ? words.more : VIDEO_WORDS.newVideo.menu}
  </button>
{/if}

<style>
  .empty,
  .hint {
    margin: 0 0 8px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  ol {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0 0 8px;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: flex-start;
    gap: 4px;
  }

  .step {
    flex: none;
    width: 20px;
    height: 20px;
    margin-top: 4px;
    padding: 0;
    display: grid;
    place-items: center;
    border: none;
    border-radius: 50%;
    background: var(--fill);
    color: #fff;
    font: inherit;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
  }

  textarea {
    flex: 1;
    min-width: 0;
    box-sizing: border-box;
    min-height: 28px;
    padding: 5px 6px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 12px;
    line-height: 1.35;
    resize: none;
    overflow: hidden;
  }

  textarea:hover {
    border-color: var(--line);
  }

  textarea:focus {
    border-color: var(--line);
    background: var(--surface);
  }

  .time {
    flex: none;
    margin-top: 7px;
    font-size: 10px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .total {
    margin: 0 0 4px;
    font-size: 12px;
    font-weight: 600;
    color: var(--fg-strong);
    font-variant-numeric: tabular-nums;
  }

  .new {
    width: 100%;
    height: 28px;
    margin-bottom: 8px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .new:hover {
    background: var(--bg-hover);
  }

  .step:focus-visible,
  .new:focus-visible,
  textarea:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* A finger's size, on the screens that are touched. */
  @media (pointer: coarse) {
    .step {
      width: 36px;
      height: 36px;
      font-size: 13px;
    }

    .new {
      height: 40px;
    }

    textarea {
      min-height: 36px;
    }

    .time {
      margin-top: 12px;
    }
  }

  /* Reduced motion: nothing of this row eases, as nothing of the panel's does. */
  @media (prefers-reduced-motion: reduce) {
    button,
    textarea {
      transition: none;
    }
  }
</style>
