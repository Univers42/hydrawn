<script lang="ts">
  import type { TalkRow } from "../chat/privateTalks.ts";
  import { CHAT_WORDS } from "../chat/words.ts";

  /**
   * What is to be known of a private conversation: who reads it, and how to be sure of them.
   * Nobody's lines, so they are said in the middle of the list, small and grey; what is wrong
   * with a key is not small, and is an alert.
   */
  let { talk }: { talk: TalkRow } = $props();
</script>

{#if talk.alarm}
  <p class="alarm" role="alert">{CHAT_WORDS.keyAlarm[talk.alarm](talk.name)}</p>
{/if}
{#if talk.was !== null}
  <p class="note">{CHAT_WORDS.renamed(talk.was, talk.name)}</p>
{/if}
{#if talk.renewed}
  <p class="note">{CHAT_WORDS.renewed(talk.name)}</p>
{/if}
<p class="note">{CHAT_WORDS.onlyThem(talk.name)}</p>
{#if talk.code !== null}
  <details open={talk.alarm !== null}>
    <summary>{CHAT_WORDS.check(talk.name)}</summary>
    <p class="code" data-chat-code>{talk.code}</p>
    <p class="note">{CHAT_WORDS.compare(talk.name)}</p>
  </details>
{/if}

<style>
  .note,
  .alarm {
    margin: 0 0 6px;
    font-size: var(--chat-small, 11px);
    line-height: 1.4;
    color: var(--muted);
    overflow-wrap: anywhere;
  }

  .note {
    padding-inline: 6px;
    text-align: center;
    text-wrap: balance;
  }

  .alarm {
    padding: 6px 8px;
    border: 1px solid var(--danger);
    border-radius: var(--r-sm);
    font-size: var(--chat-type, 12px);
    color: var(--danger);
  }

  details {
    margin: 0 0 8px;
    font-size: var(--chat-note, 11px);
  }

  summary {
    width: fit-content;
    margin-inline: auto;
    border-radius: 4px;
    font-weight: 500;
    color: var(--fg-strong);
    cursor: pointer;
  }

  summary:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .code {
    /* Three groups to a line, and one line of them under the other: to be read out. */
    max-width: 16ch;
    margin: 6px auto;
    font-size: 15px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
    user-select: text;
  }

  /* In the pinned box what is said of a conversation rolls with it; not this. */
  @container host-panel (min-height: 0) {
    .alarm {
      position: sticky;
      top: 0;
      z-index: 2;
      max-height: 40cqh;
      overflow-y: auto;
      background: var(--surface);
    }
  }

  /* A finger's size, not a pointer's. */
  @media (pointer: coarse) {
    summary {
      line-height: 40px;
    }
  }
</style>
