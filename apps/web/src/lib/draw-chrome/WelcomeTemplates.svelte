<script lang="ts">
  /**
   * The one thing to press on an empty board: the templates. Shown with the hints
   * (`welcomeHints.ts`) and gone with them, and not one of them: those are a picture that
   * takes no clicks and is not read out, and this is a button. Nothing but the button takes
   * the pointer: all round it is the board. The oracle's welcome screen has a menu of its own
   * in this place (`WelcomeScreen.Center.tsx@1118751f`).
   *
   * Under the words in the middle and over the bars at the bottom. In a window too low for
   * both it is not there; the main menu has the templates as well.
   */
  import { TEMPLATE_WORDS as words } from "./templateWords.ts";

  let { phone = false, onOpen }: { phone?: boolean; onOpen: () => void } = $props();
</script>

<button type="button" class="start" class:phone onclick={onOpen}>{words.start}</button>

<style>
  .start {
    position: absolute;
    bottom: 92px;
    left: 50%;
    z-index: 1;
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

  @media (max-height: 560px) {
    .start {
      display: none;
    }
  }
</style>
