<script lang="ts">
  import { SOUND_WORDS } from "../sound/words.ts";

  /**
   * What just went wrong with a scene's voice — a microphone refused, a file that is no
   * sound — and the button that puts it away. Said aloud as it appears, and drawn on the
   * row she pressed, so it is never above the part of a long list she has scrolled to.
   */
  let { notice, onDismiss }: { notice: string; onDismiss: () => void } = $props();

  /** Whole on the screen as it appears: a list is moved no further than that takes. */
  function shown(node: HTMLElement): void {
    node.scrollIntoView({ block: "nearest" });
  }
</script>

<p class="notice" role="alert" use:shown>
  {notice}
  <button type="button" onmousedown={(event) => event.preventDefault()} onclick={onDismiss}
    >{SOUND_WORDS.dismiss}</button
  >
</p>

<style>
  /* What went wrong, on the row it went wrong on: a small sheet with the edge of a fault. */
  .notice {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    margin: 0;
    padding: 6px 6px 6px 10px;
    border: 1px solid var(--danger);
    border-radius: var(--r-sm);
    background: var(--chrome);
    font-size: 11px;
    line-height: 1.4;
    color: var(--fg-strong);
  }

  button {
    flex: none;
    margin-left: auto;
    height: 22px;
    padding: 0 8px;
    border: none;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font: inherit;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
  }

  button:hover {
    background: var(--bg-hover);
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    button {
      min-width: 40px;
      height: 40px;
    }
  }
</style>
