<script lang="ts">
  import { receiptLine } from "../chat/receiptLine.ts";
  import type { Delivery } from "../chat/receipts.ts";

  /**
   * How far one of her messages got. Under the newest it is a line, and who is a second one
   * over it, to the pointer and to the keyboard; under an older one it is a small mark. A
   * screen reader has the words of both, and is not interrupted when they change.
   */
  let {
    delivery,
    newest,
    isPrivate,
    crowded,
  }: { delivery: Delivery; newest: boolean; isPrivate: boolean; crowded: boolean } = $props();

  const said = $derived(receiptLine(delivery, { isPrivate, crowded }));
  const words = $derived(`${said.line}${said.detail ? `. ${said.detail}` : ""}`);
</script>

{#if newest}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <span
    class="receipt"
    role="note"
    aria-live="off"
    data-stage={delivery.stage}
    tabindex={said.detail ? 0 : undefined}
  >
    {said.line}
    {#if said.detail}<span class="detail">{said.detail}</span>{/if}
  </span>
{:else}
  <span class="receipt mark" role="img" aria-live="off" aria-label={words} title={words}>
    <svg viewBox="0 0 18 10" width="16" height="9" aria-hidden="true" data-stage={delivery.stage}>
      {#if delivery.stage === "waiting"}
        <circle cx="9" cy="5" r="3.5" />
      {:else}
        <path d="M2 5.5 5 8.5 11 1.5" />
        {#if delivery.stage !== "sent"}<path d="M8 7 9.5 8.5 16 1.5" />{/if}
      {/if}
    </svg>
  </span>
{/if}

<style>
  .receipt {
    position: relative;
    border-radius: 3px;
    font-size: var(--chat-small, 11px);
    line-height: 1.4;
    color: var(--muted);
  }

  /* Who is said over the line, so the line gives way to it, and the ring goes round that. */
  .receipt:has(.detail):is(:hover, :focus) {
    color: transparent;
  }

  .receipt:focus-visible {
    outline: none;
  }

  .receipt:focus-visible .detail {
    outline: 2px solid var(--focus);
    outline-offset: -1px;
  }

  /*
    Out of sight and still read out. Over the line and upwards: below it, it would make the
    list longer than its messages, and nothing is to move when it shows.
  */
  .detail {
    position: absolute;
    z-index: 1;
    right: 0;
    bottom: 0;
    width: max-content;
    /* No wider than the list it is in, which cuts what is: the panel's, or a small pinned box's. */
    box-sizing: border-box;
    max-width: min(176px, 80cqw);
    padding: 4px 7px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    /* A sheet of its own over the list, and never seen through. */
    background: var(--chrome);
    color: var(--fg-strong);
    box-shadow: var(--shadow-sm);
    /* The line it is over is at the trailing edge; its own words begin where words begin. */
    text-align: start;
    opacity: 0;
    pointer-events: none;
  }

  .receipt:hover .detail,
  .receipt:focus .detail {
    opacity: 1;
  }

  .mark {
    display: inline-flex;
  }

  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* Seen is told from received by its strength, and in words to who cannot tell it so. */
  svg[data-stage="seen"] {
    color: var(--accent-text);
    stroke-width: 2.2;
  }
</style>
