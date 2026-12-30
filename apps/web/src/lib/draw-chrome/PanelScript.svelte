<script lang="ts">
  import { clock, scriptTotal, type ScriptRow } from "../video/script.ts";
  import { VIDEO_WORDS } from "../video/words.ts";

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
  }: {
    rows: readonly ScriptRow[];
    /** Whether any scene gives way by flying: the camera's flights are then not in the total. */
    flies: boolean;
    onNote: (frameId: string, note: string) => void;
    onVisit: (frameId: string) => void;
    /** Opens "New video"; unset where there is nothing to make scenes with. */
    onNewVideo?: (() => void) | undefined;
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
            oninput={(event) => fit(event.currentTarget)}
            onchange={(event) => onNote(row.frameId, event.currentTarget.value)}
            onkeydown={(event) => {
              // Enter is done, as in a field of one line; a sentence has no line breaks.
              if (event.key !== "Enter") return;
              event.preventDefault();
              event.currentTarget.blur();
            }}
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
    background: var(--accent);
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
    border-radius: 6px;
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
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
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
    outline: 2px solid var(--accent);
    outline-offset: 1px;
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
