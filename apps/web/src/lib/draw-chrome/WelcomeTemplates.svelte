<script lang="ts">
  /**
   * The one thing to press on an empty board: the templates. Shown with the welcome
   * (`welcomeHints.ts`) and gone with it, and not a part of it: that is a picture that
   * takes no clicks and is not read out, and this is a button. Nothing but the button takes
   * the pointer: all round it is the board.
   *
   * A capsule of the chrome's own sheet, as the drawing's name in the header is: words are
   * read on it, so it is no glass. Under the middle of the welcome and over what stands at
   * the bottom. On a board too low for both it is not there; the main menu has the
   * templates as well. The board's own box is asked and not the window: in somebody else's
   * page it is as low as they made it.
   */
  import { TEMPLATE_WORDS as words } from "./templateWords.ts";

  let { phone = false, onOpen }: { phone?: boolean; onOpen: () => void } = $props();
</script>

<div class="room">
  <!-- Nothing between the picture and the words: the button is found by its words alone. -->
  <button type="button" class="start" class:phone onclick={onOpen}
    ><svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linejoin="round"
      aria-hidden="true"
      ><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect
        x="14"
        y="3"
        width="7"
        height="7"
        rx="1.5"
      /><rect x="14" y="14" width="7" height="7" rx="1.5" /><rect
        x="3"
        y="14"
        width="7"
        height="7"
        rx="1.5"
      /></svg
    >{words.start}</button
  >
</div>

<style>
  /* As large as the board, for the rule below to ask. */
  .room {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    container-type: size;
  }

  /* As wide as its words and in the middle, with nothing of its own round it: beside it is
     the board. */
  .start {
    position: absolute;
    bottom: calc(92px + var(--chrome-bottom, 0px));
    left: 0;
    right: 0;
    box-sizing: border-box;
    width: max-content;
    height: var(--h-bar);
    margin: 0 auto;
    padding: 0 20px 0 16px;
    display: flex;
    align-items: center;
    gap: 8px;
    pointer-events: auto;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-full);
    background: var(--glass-sheen), var(--chrome);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--glass-shadow);
    color: var(--ink);
    font-size: 14px;
    font-weight: 600;
    white-space: nowrap;
  }

  .start:hover {
    background: var(--bg);
  }

  .start:active {
    transform: scale(0.97);
  }

  .start:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .start {
      transition: none;
    }
  }

  /* As every sheet of the chrome is edged for who asked for more contrast. */
  @media (prefers-contrast: more) {
    .start {
      border-color: var(--ink);
    }
  }

  /* Over the dock, which a phone has at the bottom (`draw-chrome.css` › `.mobile-dock`). */
  .start.phone {
    bottom: calc(134px + env(safe-area-inset-bottom));
  }

  /* On a narrow one the rows of the welcome take more lines. `WelcomeHints.svelte` gives
     its middle the room by the same question: the two are changed together. */
  @container (max-height: 560px) or ((max-width: 360px) and (max-height: 630px)) {
    .start {
      display: none;
    }
  }

  /* A phone's dock and header take more of a board than a desktop's bars do. */
  @container (max-height: 590px) {
    .start.phone {
      display: none;
    }
  }
</style>
