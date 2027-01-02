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
  /* The notices' own look (`DrawFollowNotice.svelte`), over everything the board draws: a
     small opaque sheet with the lit lip and the shadow of what floats. Every part of a
     button is said here: this is drawn outside the board's chrome, whose reset does not
     reach it. */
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
    padding: 10px 10px 10px 16px;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-lg);
    background: var(--chrome);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--glass-shadow-float);
    font-size: 13px;
    line-height: 1.45;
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
    font-size: 12px;
    color: var(--muted);
  }

  /* The one filled button of the sheet: what ends it. */
  .reload-notice button {
    height: 36px;
    padding: 0 18px;
    border: none;
    border-radius: var(--r-full);
    background: var(--fill);
    color: #ffffff;
    font-size: 13px;
    font-weight: 600;
  }

  .reload-notice button.second {
    padding: 0 16px;
    background: var(--track);
    color: var(--ink);
  }

  .reload-notice button:hover:enabled {
    filter: brightness(0.94);
  }

  .reload-notice button.second:hover:enabled {
    background: var(--bg-hover);
    filter: none;
  }

  .reload-notice button:disabled {
    opacity: 0.5;
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    .reload-notice button {
      height: 44px;
    }
  }
</style>
