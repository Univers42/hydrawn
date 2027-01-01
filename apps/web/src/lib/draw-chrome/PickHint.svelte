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
  /* A notice over the board: a small opaque capsule of the chrome, with the lit lip and the
     shadow of what floats. Opaque, for its words are read over any drawing; and edged in the
     accent, for the board is the panel's for one click. */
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
    padding: 8px 16px;
    border: 1px solid var(--accent);
    /* A capsule while it is one line, and still a rounded sheet when its words wrap. */
    border-radius: var(--r-lg);
    background: var(--chrome);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--glass-shadow-float);
    color: var(--ink);
    font-size: 13px;
    font-weight: 500;
    line-height: 1.35;
    text-align: center;
    pointer-events: none;
  }

  .pick-hint.leaving {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 4px 4px 16px;
    text-align: left;
  }

  .pick-hint button {
    flex: none;
    height: 32px;
    padding: 0 16px;
    border: none;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    pointer-events: auto;
  }

  .pick-hint button:hover {
    background: var(--bg-hover);
  }

  .pick-hint button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* A recording's pill and the notice of someone presenting hang from the same line. */
  .pick-hint.lower {
    top: calc(var(--chrome-panel-top, 66px) + 46px);
  }

  /* A finger needs more than a pointer does, and a phone and a tablet are where the button
     most often is. */
  @media (pointer: coarse) {
    .pick-hint button {
      height: 40px;
    }
  }

  :global(.draw-chrome:is(.phone, .tablet)) .pick-hint button {
    height: 40px;
  }
</style>
