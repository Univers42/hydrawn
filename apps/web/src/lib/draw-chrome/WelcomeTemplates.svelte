<script lang="ts">
  /**
   * The one thing to press on an empty board: the templates. Shown with the hints
   * (`welcomeHints.ts`) and gone with them, and not one of them: those are a picture that
   * takes no clicks and is not read out, and this is a button. Nothing but the button takes
   * the pointer: all round it is the board. The oracle's welcome screen has a menu of its own
   * in this place (`WelcomeScreen.Center.tsx@1118751f`).
   *
   * Under the words in the middle and over the bars at the bottom. On a board too low for
   * both it is not there; the main menu has the templates as well. The board's own box is
   * asked and not the window: in somebody else's page it is as low as they made it.
   */
  import { TEMPLATE_WORDS as words } from "./templateWords.ts";

  let { phone = false, onOpen }: { phone?: boolean; onOpen: () => void } = $props();
</script>

<div class="room">
  <button type="button" class="start" class:phone onclick={onOpen}>{words.start}</button>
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

  .start {
    position: absolute;
    bottom: 92px;
    left: 50%;
    pointer-events: auto;
    transform: translateX(-50%);
    min-height: 44px;
    padding: 8px 20px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--accent-text);
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
  }

  .start:hover {
    border-color: var(--accent);
  }

  .start:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* Over the tools and the bar under them, which a phone has at the bottom. */
  .start.phone {
    bottom: calc(118px + env(safe-area-inset-bottom));
  }

  /* On a narrow one the words in the middle take more lines. */
  @container (max-height: 560px) or ((max-width: 360px) and (max-height: 630px)) {
    .start {
      display: none;
    }
  }
</style>
