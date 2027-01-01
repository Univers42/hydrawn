<script lang="ts">
  import { tick } from "svelte";
  import { unreadBadge } from "../chat/chatButton.ts";
  import type { PersonRow } from "../chat/privateTalks.ts";
  import { ROOM, type ChatState } from "../chat/session.ts";
  import { CHAT_WORDS } from "../chat/words.ts";
  import { nextTab } from "./panelTabs.ts";

  /**
   * The chat's conversations as a row of tabs: the room's, and one for each person written to.
   *
   * Pinned on the board, the row is one line and ends in a list of who else can be written to;
   * where the box is too narrow for that, all of it folds into one menu. Which of the two shows
   * is the box's own width to say (`@container`, below), so both are always made.
   */
  let {
    chat,
    others,
    pinned,
    panel,
    onOpen,
    onWrite,
  }: {
    chat: ChatState;
    /** Who is here and has no conversation yet. */
    others: readonly PersonRow[];
    /** In the box on the board, and not in the panel. */
    pinned: boolean;
    /** The id of what the tabs show, and the start of each tab's own. */
    panel: string;
    onOpen: (talk: string) => void;
    /** Opens the conversation with somebody, with the keys in its box. */
    onWrite: (id: string) => void;
  } = $props();

  let tabRow = $state<HTMLElement>();

  const tabs = $derived([
    { id: ROOM, name: CHAT_WORDS.everyone, unread: chat.roomUnread, left: false, alarm: false },
    ...chat.talks.map(({ id, name, unread, presence, alarm }) => ({
      id,
      name,
      unread,
      left: presence === "left",
      alarm: alarm !== null,
    })),
  ]);
  /** Who the pinned box offers to write to, where its browser can at all. */
  const offered = $derived(pinned && chat.able ? others : []);
  /** How many places the row has to hold: the width of each is in the rules below. */
  const places = $derived((chat.talks.length > 0 ? tabs.length : 0) + (offered.length > 0 ? 1 : 0));
  /** What is unread where she is not: folded, no tab is there to say it. */
  const elsewhere = $derived(chat.unread - (tabs.find(({ id }) => id === chat.open)?.unread ?? 0));

  /** A conversation by its id; somebody who has none yet, after this. */
  const TO = "to:";
  function choose(event: Event & { currentTarget: HTMLSelectElement }): void {
    const list = event.currentTarget;
    const chosen = list.value;
    // What it shows is what is open, whatever comes of the choice.
    list.value = list.dataset.rest ?? "";
    if (chosen.startsWith(TO)) onWrite(chosen.slice(TO.length));
    else onOpen(chosen);
  }

  async function onKeydown(event: KeyboardEvent): Promise<void> {
    const ids = tabs.map(({ id }) => id);
    const next = nextTab(ids, chat.open, event.key);
    if (next === null) return;
    event.preventDefault();
    onOpen(next);
    await tick();
    tabRow?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }
</script>

{#snippet people()}
  {#each offered as { id, name, privately } (id)}
    <option value={`${TO}${id}`} disabled={privately !== "yes"}>{name}</option>
  {/each}
{/snippet}

{#snippet row()}
  {#if chat.talks.length > 0}
    <div class="talks" role="tablist" aria-label={CHAT_WORDS.conversations} bind:this={tabRow}>
      {#each tabs as { id, name, unread, left, alarm } (id)}
        <button
          type="button"
          role="tab"
          id={`${panel}-${id}`}
          class:left
          aria-selected={chat.open === id}
          aria-controls={panel}
          aria-label={CHAT_WORDS.tab(name, unread, left, alarm)}
          title={name}
          tabindex={chat.open === id ? 0 : -1}
          onclick={() => onOpen(id)}
          onkeydown={(event) => void onKeydown(event)}
        >
          {#if alarm}<span class="mark" aria-hidden="true">!</span>{/if}
          <span class="name" dir="auto">{name}</span>
          {#if left}<span class="gone">{CHAT_WORDS.hasLeft}</span>{/if}
          {#if unread > 0}<span class="count">{unreadBadge(unread)}</span>{/if}
        </button>
      {/each}
    </div>
  {/if}
{/snippet}

{#if !pinned}
  {@render row()}
{:else if places > 0}
  <div class="pinned" data-places={places}>
    <div class="line">
      {@render row()}
      {#if offered.length > 0}
        <select class="more" aria-label={CHAT_WORDS.writePrivately} data-rest="" onchange={choose}>
          <option value="" selected disabled hidden>{CHAT_WORDS.writePrivately}…</option>
          {@render people()}
        </select>
      {/if}
    </div>
    <div class="fold">
      <select
        aria-label={CHAT_WORDS.conversations}
        value={chat.open}
        data-rest={chat.open}
        onchange={choose}
      >
        {#each tabs as { id, name, unread, left, alarm } (id)}
          <option value={id}
            >{alarm ? "! " : ""}{left ? CHAT_WORDS.menuLeft(name) : name}{unread > 0
              ? ` (${unreadBadge(unread)})`
              : ""}</option
          >
        {/each}
        {#if offered.length > 0}
          <optgroup label={CHAT_WORDS.writePrivately}>{@render people()}</optgroup>
        {/if}
      </select>
      {#if elsewhere > 0}
        <span
          class="count"
          role="img"
          aria-label={CHAT_WORDS.unreadElsewhere(elsewhere)}
          title={CHAT_WORDS.unreadElsewhere(elsewhere)}>{unreadBadge(elsewhere)}</span
        >
      {/if}
    </div>
  </div>
{/if}

<style>
  /* Wrapped, and rolled when they are many: a row of names has no width of its own. */
  .talks {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    max-height: 92px;
    margin: 0 0 8px;
    padding: 2px;
    overflow-y: auto;
  }

  /* A conversation is a capsule on a sunk track; the one she is in, tinted and edged. */
  button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 130px;
    height: 26px;
    padding: 0 10px;
    border: 1px solid transparent;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font: inherit;
    font-size: var(--chat-type, 12px);
    font-weight: 500;
    cursor: pointer;
  }

  button:hover:not([aria-selected="true"]),
  select:hover {
    background: var(--bg-hover);
  }

  button:focus-visible,
  select:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }

  [aria-selected="true"] {
    border-color: var(--accent);
    background: var(--accent-subtle);
    color: var(--accent-text);
    font-weight: 600;
  }

  .left .name,
  .gone {
    color: var(--muted);
  }

  .gone {
    flex: none;
    font-size: var(--chat-small, 11px);
    font-weight: 400;
  }

  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .count {
    min-width: 16px;
    padding: 0 4px;
    border-radius: 8px;
    background: var(--fill);
    color: #fff;
    font-size: 10px;
    font-weight: 700;
    line-height: 16px;
    text-align: center;
  }

  .mark {
    font-weight: 700;
    color: var(--danger);
  }

  /* A little of the ink in the red: the mark is on a track, where the red alone is read
     at 4 to 1. In a rule of its own, since a mix with a `var()` in it that a browser
     cannot make is no colour at all, and not the one declared before it. */
  @supports (color: color-mix(in srgb, red 50%, black)) {
    .mark {
      color: color-mix(in srgb, var(--danger) 82%, var(--ink));
    }
  }

  /* On the board: one line, or the menu. */
  .pinned {
    flex: none;
  }

  .pinned .line {
    display: none;
  }

  .pinned .fold,
  .pinned .line {
    align-items: center;
    gap: 4px;
  }

  .pinned .fold {
    display: flex;
  }

  .pinned .talks {
    flex: 0 1 auto;
    flex-wrap: nowrap;
    min-width: 0;
    max-height: none;
    margin: 0;
    overflow: visible;
  }

  .pinned button {
    flex: 0 1 auto;
    min-width: 0;
  }

  select {
    flex: 1 1 auto;
    min-width: 0;
    height: 28px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: var(--chat-type, 12px);
    text-overflow: ellipsis;
    cursor: pointer;
  }

  .more {
    flex: 0 1 180px;
    color: var(--fg-strong);
  }

  /* 120px of the box for each place of the row, and never under 240. */
  @container host-panel (min-width: 240px) {
    .pinned:is([data-places="1"], [data-places="2"]) .line {
      display: flex;
    }
    .pinned:is([data-places="1"], [data-places="2"]) .fold {
      display: none;
    }
  }

  @container host-panel (min-width: 360px) {
    .pinned[data-places="3"] .line {
      display: flex;
    }
    .pinned[data-places="3"] .fold {
      display: none;
    }
  }

  @container host-panel (min-width: 480px) {
    .pinned[data-places="4"] .line {
      display: flex;
    }
    .pinned[data-places="4"] .fold {
      display: none;
    }
  }

  @container host-panel (min-width: 600px) {
    .pinned[data-places="5"] .line {
      display: flex;
    }
    .pinned[data-places="5"] .fold {
      display: none;
    }
  }

  @container host-panel (min-width: 720px) {
    .pinned[data-places="6"] .line {
      display: flex;
    }
    .pinned[data-places="6"] .fold {
      display: none;
    }
  }

  @container host-panel (min-width: 840px) {
    .pinned[data-places="7"] .line {
      display: flex;
    }
    .pinned[data-places="7"] .fold {
      display: none;
    }
  }

  @container host-panel (min-width: 960px) {
    .pinned[data-places="8"] .line {
      display: flex;
    }
    .pinned[data-places="8"] .fold {
      display: none;
    }
  }

  /* A finger's size, not a pointer's. */
  @media (pointer: coarse) {
    .talks {
      max-height: 132px;
    }

    button {
      height: 40px;
      padding: 0 14px;
    }

    select {
      height: 40px;
    }
  }
</style>
