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
  .notice {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    margin: 0;
    padding: 6px 8px;
    border: 1px solid var(--danger);
    border-radius: var(--r-sm);
    font-size: 11px;
    line-height: 1.4;
    color: var(--fg-strong);
  }

  button {
    flex: none;
    margin-left: auto;
    padding: 2px 8px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    button {
      min-width: 40px;
      min-height: 40px;
    }
  }
</style>
