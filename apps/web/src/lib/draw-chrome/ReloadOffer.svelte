<script lang="ts">
  import type { Trouble } from "../host/feature.ts";
  import { reloadWords } from "./notices.ts";

  /**
   * What is said of a part of the app that did not load (`host/feature.ts`), and the Reload
   * beside it. Pressed with the site gone since, it says that instead, and nothing is lost:
   * a board works without the site, and the page the browser would put in its place does not.
   */
  let {
    trouble,
    reload,
  }: {
    trouble: Trouble;
    /** Loads the page again; false when the site does not answer. Unset: no button. */
    reload: (() => Promise<boolean>) | undefined;
  } = $props();

  let asking = $state(false);
  /** The trouble Reload was pressed on, with no answer: what comes after it is said afresh. */
  let away = $state.raw<Trouble | null>(null);

  async function press(ask: () => Promise<boolean>): Promise<void> {
    asking = true;
    away = null;
    // On its way out the page has a moment left, in which the button is not to be pressed.
    if (await ask()) return;
    away = trouble;
    asking = false;
  }
</script>

{away === trouble ? reloadWords(navigator.language).siteAway : trouble.said}
{#if trouble.reload && reload}
  <button type="button" disabled={asking} onclick={() => press(reload)}>{trouble.reload}</button>
{/if}

<style>
  /* A quiet button of the chrome, beside the sentence it answers. Every part of it is said
     here: it is drawn in the gallery too, where the board's own reset does not reach. */
  button {
    height: 28px;
    margin-left: 8px;
    padding: 0 12px;
    border: none;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font:
      600 12px "Inter",
      system-ui,
      sans-serif;
    vertical-align: middle;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  button:disabled {
    cursor: default;
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    button {
      height: 40px;
      padding: 0 16px;
    }
  }
</style>
