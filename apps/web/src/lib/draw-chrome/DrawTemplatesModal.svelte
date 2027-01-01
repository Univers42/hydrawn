<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import type { OsidrawFile } from "@drawnosaurus/contract";
  import { getBoardHost } from "../board/host.ts";
  import type { Look } from "../templates/find.ts";
  import { firstLook, forgetFirst } from "../templates/first.ts";
  import { TEMPLATES, type Template } from "../templates/index.ts";
  import { openAsNew } from "../templates/open.ts";
  import { openWhole } from "../templates/whole.ts";
  import { tabStaysIn, takeFocus } from "./focusHandback.ts";
  import TemplateGallery from "./TemplateGallery.svelte";
  import { TEMPLATE_WORDS as words } from "./templateWords.ts";

  /**
   * The window round the templates' gallery, and what its two choices do here: a new drawing,
   * which is then gone to, or into the one that is open. Somebody who may not make a drawing
   * (a guest of the Docker build) has it added instead, and is told. A page that has no other
   * drawing to open (`mountBoard`) offers only the second.
   */
  let {
    onInsert,
    onClose,
  }: {
    /**
     * Puts a template's scene into the open drawing, unless `stands` is false by the time it can;
     * false when it did not go in.
     */
    onInsert: (file: OsidrawFile, template: Template, stands: () => boolean) => Promise<boolean>;
    onClose: () => void;
  } = $props();

  const host = getBoardHost();

  /** The cards, unless the one she pressed in the library was named (`templates/first.ts`). */
  let looking = $state<Look | null>(firstLook(TEMPLATES));
  let card: HTMLDivElement | undefined;
  let gallery = $state<ReturnType<typeof TemplateGallery>>();

  /**
   * An open dialog takes the focus and hands it back on close — `takeFocus`, and why it
   * is two things and not one, in `focusHandback.ts`. The card and not the search box: on a
   * phone that would bring up the keyboard, over the templates. Opened on a template, the
   * keys are that one's, as after Enter on its card: the arrows turn to the next.
   */
  onMount(() => {
    const handBack = takeFocus(card);
    if (looking) gallery?.takeKeys();
    return handBack;
  });
  onDestroy(forgetFirst);

  /** Escape: from a large template to the cards. False when there is nothing to go back from. */
  export function back(): boolean {
    if (looking === null) return false;
    looking = null;
    return true;
  }

  /** A press beside the card keeps the keys in it: with the focus on nothing, the next chord
   *  is the board's, and opens the chat behind this window. */
  function pressedBeside(event: MouseEvent): void {
    if (event.target === event.currentTarget) event.preventDefault();
  }

  async function openNew(template: Template, stands: () => boolean): Promise<string | void> {
    const { openBoard } = host;
    if (!openBoard) return;
    const made = await openAsNew(host.store, template);
    // She has gone back or shut the window while it was being made: it is among her drawings,
    // and she is not taken away from this one.
    if (!stands()) return;
    if (made === null) {
      const added = await onInsert(await template.load(), template, stands);
      return added ? words.addedInstead : words.notAdded;
    }
    onClose();
    openWhole(made.slug, template);
    await openBoard(made.slug);
  }

  async function add(template: Template, stands: () => boolean): Promise<string | void> {
    if (!(await onInsert(await template.load(), template, stands))) return words.notAdded;
    onClose();
  }
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div
  class="modal-backdrop"
  role="dialog"
  aria-modal="true"
  aria-labelledby="templates-title"
  onmousedown={pressedBeside}
>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="modal-card"
    class:large={looking}
    tabindex="-1"
    bind:this={card}
    onkeydown={(event) => card && tabStaysIn(card, event)}
  >
    <div class="modal-header">
      <h3 id="templates-title">{words.title}</h3>
      <button type="button" class="close-btn" onclick={onClose} aria-label={words.close}>
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path
            d="M3 3 L13 13 M13 3 L3 13"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </div>
    <TemplateGallery
      bind:this={gallery}
      templates={TEMPLATES}
      pictures={host.templatePicturesHref}
      reload={host.reload}
      bind:looking
      onOpenNew={host.openBoard && openNew}
      onAdd={add}
    />
  </div>
</div>

<style>
  /*
    The window every dialog of the board is drawn as (`DrawShortcutsDialog.svelte`): a scrim
    with no blur, which a phone pays for in frames, and an opaque sheet with the chrome's edge
    and lit lip. Its sizes are its own.
  */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: var(--scrim);
    display: grid;
    place-items: center;
    z-index: 100;
  }

  .modal-card {
    display: flex;
    flex-direction: column;
    width: min(1040px, 94vw);
    max-height: 90dvh;
    padding: 20px 24px 24px;
    background: var(--chrome);
    color: var(--ink);
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-xl);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--shadow-lg);
  }

  .modal-card.large {
    width: min(1240px, 96vw);
    height: 94dvh;
    max-height: none;
  }

  /* The card is focused only so the dialog keeps the keys; a ring round the whole card
     would say the dialog is a control, which it is not (`VectorizeDialog.svelte`). */
  .modal-card:focus {
    outline: none;
  }

  .modal-header {
    flex: none;
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
  }

  .modal-header h3 {
    margin: 0;
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--fg-strong);
  }

  .close-btn {
    flex: none;
    display: grid;
    place-items: center;
    min-width: 32px;
    min-height: 32px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--track);
    color: var(--ink);
  }

  .close-btn:hover {
    background: var(--bg-hover);
  }

  .close-btn:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  @media (pointer: coarse) {
    .close-btn {
      min-width: 44px;
      min-height: 44px;
    }
  }

  /* A phone, upright or on its side: the whole screen. */
  @media (max-width: 599px), (max-height: 500px) {
    .modal-card,
    .modal-card.large {
      width: 100%;
      /* The least as well: a dialog on a phone has a most (`draw-chrome.css`), and gives way. */
      height: 100%;
      min-height: 100%;
      padding: max(8px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right))
        max(12px, env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left));
      border: none;
      border-radius: 0;
      /* The whole screen has no edge to light, and nothing under it to shade. */
      box-shadow: none;
    }

    .modal-header {
      margin-bottom: 6px;
    }
  }
</style>
