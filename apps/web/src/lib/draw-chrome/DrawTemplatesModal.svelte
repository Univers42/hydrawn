<script lang="ts">
  import { onMount } from "svelte";
  import type { OsidrawFile } from "@drawnosaurus/contract";
  import { getBoardHost } from "../board/host.ts";
  import type { Look } from "../templates/find.ts";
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

  let looking = $state<Look | null>(null);
  let card: HTMLDivElement | undefined;

  /**
   * An open dialog takes the focus and hands it back on close — `takeFocus`, and why it
   * is two things and not one, in `focusHandback.ts`. The card and not the search box: on a
   * phone that would bring up the keyboard, over the templates.
   */
  onMount(() => takeFocus(card));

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
      <button type="button" class="close-btn" onclick={onClose} aria-label={words.close}>✕</button>
    </div>
    <TemplateGallery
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
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.45);
    display: grid;
    place-items: center;
    z-index: 100;
    backdrop-filter: blur(3px);
  }

  .modal-card {
    display: flex;
    flex-direction: column;
    width: min(1040px, 94vw);
    max-height: 90dvh;
    padding: 20px 24px 24px;
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 14px;
    box-shadow: var(--shadow-lg);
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
    font-size: 18px;
    font-weight: 700;
  }

  .close-btn {
    min-width: 32px;
    min-height: 32px;
    border: none;
    background: transparent;
    font-size: 16px;
    color: var(--muted);
    padding: 4px 8px;
    border-radius: var(--r-sm);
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
    }

    .modal-header {
      margin-bottom: 6px;
    }
  }
</style>
