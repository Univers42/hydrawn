<script lang="ts">
  import type { TalkRow } from "../chat/privateTalks.ts";
  import { CHAT_WORDS } from "../chat/words.ts";

  /** What is to be known of a private conversation: who reads it, and how to be sure of them. */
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
    font-size: 10px;
    line-height: 1.4;
    color: var(--muted);
    overflow-wrap: anywhere;
  }

  .alarm {
    padding: 6px 8px;
    border: 1px solid var(--danger);
    border-radius: 6px;
    font-size: 12px;
    color: var(--danger);
  }

  details {
    margin: 0 0 8px;
    font-size: 11px;
  }

  summary {
    width: fit-content;
    border-radius: 4px;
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
    margin: 6px 0;
    font-size: 15px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
    user-select: text;
  }
</style>
