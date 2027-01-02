<script lang="ts">
  import { presentingNotice } from "./presentation.ts";

  /**
   * "<name> is presenting — Follow", while someone else is — and while this page is not
   * presenting itself. One button: press it to start tracking their slide, press it
   * again (it becomes "Stop following") to let go. See `DrawSurface.svelte`'s
   * `following` state and `docs/collaboration.md`.
   */
  let {
    name,
    following,
    onToggle,
  }: {
    name: string | undefined;
    following: boolean;
    onToggle: () => void;
  } = $props();
</script>

<div class="follow-notice" role="status">
  <span>{following ? "Following — press Esc to stop" : presentingNotice(name)}</span>
  {#if !following}
    <button type="button" onclick={onToggle}>Follow</button>
  {/if}
</div>

<style>
  /* A notice over the board: a small opaque capsule of the chrome, with the lit lip and the
     shadow of what floats. Opaque, for its words are read over any drawing. */
  .follow-notice {
    position: absolute;
    top: 64px;
    /* In the middle, and as wide as its words up to the board less a margin: placed from
       `left: 50%` it would wrap at half the board (`PickHint.svelte`). */
    left: 12px;
    right: 12px;
    z-index: 95;
    display: flex;
    align-items: center;
    gap: 10px;
    box-sizing: border-box;
    width: fit-content;
    min-height: var(--h-bar);
    max-width: calc(100% - 24px);
    margin: 0 auto;
    padding: 4px 4px 4px 16px;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-full);
    background: var(--chrome);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--glass-shadow-float);
    font-size: 13px;
    font-weight: 500;
    color: var(--ink);
  }

  /* With no button in it, the words are as far from one end as from the other. */
  .follow-notice:not(:has(button)) {
    padding-right: 16px;
  }

  /* The one filled button of the capsule. */
  .follow-notice button {
    flex: none;
    height: var(--h-item);
    padding: 0 16px;
    border: none;
    border-radius: var(--r-full);
    background: var(--fill);
    color: #ffffff;
    font-size: 13px;
    font-weight: 600;
  }

  .follow-notice button:hover {
    filter: brightness(0.94);
  }

  /* A finger needs more than a pointer does: the capsule grows round its button. */
  @media (pointer: coarse) {
    .follow-notice button {
      height: 40px;
    }
  }

  :global(.draw-chrome.phone) .follow-notice button {
    height: 40px;
  }
</style>
