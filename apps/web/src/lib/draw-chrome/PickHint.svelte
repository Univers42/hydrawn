<script lang="ts">
  /**
   * The bar over the board while the next click there is the panel's (`canvasPick.ts`):
   * what the click is for, and that Esc leaves. It reports and nothing else — it takes no
   * pointer, or it would eat the very click it asks for when that click is under it; and
   * it is no part of what the viewport's reveal and fit keep clear of
   * (`viewportOffsets.ts`), or picking would shift the board under the pointer.
   *
   * A phone and a tablet have no Esc. There the bar carries one button, `leave`, and the
   * button alone takes the pointer: the words on either side of it still let a tap through.
   */
  let {
    text,
    lower = false,
    leave,
    onLeave,
  }: {
    text: string;
    lower?: boolean;
    /** What the button that leaves says. Unset: no button, and Esc is the way out. */
    leave?: string | undefined;
    onLeave?: (() => void) | undefined;
  } = $props();
</script>

<p class="pick-hint" class:lower class:leaving={leave !== undefined} role="status">
  <span>{text}</span>
  {#if leave !== undefined}
    <button type="button" onclick={() => onLeave?.()}>{leave}</button>
  {/if}
</p>

<style>
  .pick-hint {
    position: absolute;
    /* Under the top bar, in the middle: the line the panel hangs from. */
    top: calc(var(--chrome-panel-top, 66px) + 6px);
    /* In the middle, and as wide as its words up to the board less a margin: placed from
       `left: 50%` it would wrap at half the board, which on a phone is two words. */
    left: 12px;
    right: 12px;
    z-index: 60;
    box-sizing: border-box;
    width: fit-content;
    max-width: calc(100% - 24px);
    margin: 0 auto;
    padding: 7px 14px;
    border: 1px solid var(--accent);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-md);
    color: var(--ink);
    font-size: 13px;
    line-height: 1.35;
    text-align: center;
    pointer-events: none;
  }

  .pick-hint.leaving {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 5px 5px 5px 14px;
    text-align: left;
  }

  .pick-hint button {
    flex: none;
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    pointer-events: auto;
  }

  .pick-hint button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* A recording's pill and the notice of someone presenting hang from the same line. */
  .pick-hint.lower {
    top: calc(var(--chrome-panel-top, 66px) + 46px);
  }
</style>
