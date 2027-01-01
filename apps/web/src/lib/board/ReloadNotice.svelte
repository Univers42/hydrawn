<script lang="ts">
  import type { AutosaveStatus } from "../autosave/autosaver.ts";
  import { reloadWords } from "../draw-chrome/notices.ts";
  import { noteReload, reloadedInVain } from "../reloadGate.ts";
  import { reloadLine } from "./reloadLine.ts";

  /**
   * What a tab says once it has stopped editing (`Board.svelte`), being older than the site
   * (`lib/reloadGate.ts`) or on its way to load the page again: one sentence, what became of the last things she did when there is
   * something to say of them, and the button that ends it. The button waits while those are
   * being kept, because Reload is what would lose them.
   *
   * An alert, so it is read out as it appears, and the focus is left where it was. It is
   * the one thing in reach by then — Tab finds the button first — but it can appear between
   * two letters of a word, and a button given the focus there is pressed by the next space.
   */
  let {
    status,
    leaving,
    keeping,
    unkeptRecording,
    lost,
    voiceKept,
    onDownloadRecording,
  }: {
    /** The last save's. */
    status: AutosaveStatus;
    /** She pressed Reload on the board: that is why it stopped, and the site is no newer. */
    leaving: boolean;
    /** The last save, or the recording or the voice that was under way, is on its way. */
    keeping: boolean;
    unkeptRecording: boolean;
    /** Something she did never got as far as the save. */
    lost: boolean;
    /** A voice that is not on its scene, and that the scene is offered after the reload. */
    voiceKept: boolean;
    onDownloadRecording: () => void;
  } = $props();

  const words = reloadWords(typeof navigator === "undefined" ? undefined : navigator.language);
  /** Reload was pressed on this very build: the site has not brought the new one yet. */
  const inVain = reloadedInVain();
  const line = $derived(reloadLine({ status, keeping, unkeptRecording, lost }));

  function reload(): void {
    // Remembered of a tab the site is ahead of, which this one is not known to be.
    if (!leaving) noteReload();
    location.reload();
  }
</script>

<div class="reload-notice" role="alert">
  <div class="words">
    <span>{leaving ? words.stopped : inVain ? words.notYet : words.sentence}</span>
    {#if line}<span class="line">{words[line]}</span>{/if}
    {#if voiceKept}<span class="line">{words.voiceKept}</span>{/if}
  </div>
  <div class="buttons">
    {#if unkeptRecording}
      <button type="button" class="second" onclick={onDownloadRecording}>{words.download}</button>
    {/if}
    <button type="button" disabled={keeping} onclick={reload}>{words.button}</button>
  </div>
</div>

<style>
  /* The notices' own look (`DrawFollowNotice.svelte`), over everything the board draws. */
  .reload-notice {
    position: absolute;
    top: calc(72px + env(safe-area-inset-top, 0px));
    left: 50%;
    transform: translateX(-50%);
    z-index: 130;
    display: flex;
    /* On a phone, two buttons go under the words. */
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 8px 12px;
    box-sizing: border-box;
    width: max-content;
    max-width: min(34rem, calc(100% - 24px));
    padding: 10px 14px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow-md);
    font-size: 14px;
    color: var(--ink);
  }

  .words {
    flex: 1 1 12rem;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .buttons {
    flex: 0 0 auto;
    display: flex;
    gap: 8px;
  }

  .line {
    font-size: 13px;
    color: var(--muted);
  }

  .reload-notice button {
    padding: 6px 14px;
    border: 1px solid var(--fill);
    border-radius: var(--r-sm);
    background: var(--fill);
    color: #ffffff;
    font-size: 13px;
    font-weight: 600;
  }

  .reload-notice button.second {
    background: transparent;
    color: var(--accent-text);
  }

  .reload-notice button:hover:enabled {
    filter: brightness(1.08);
  }

  .reload-notice button:disabled {
    opacity: 0.5;
  }
</style>
