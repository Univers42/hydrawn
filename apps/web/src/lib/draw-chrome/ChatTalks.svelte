<script lang="ts">
  import { tick } from "svelte";
  import { unreadBadge } from "../chat/chatButton.ts";
  import { ROOM, type ChatState } from "../chat/session.ts";
  import { CHAT_WORDS } from "../chat/words.ts";
  import { nextTab } from "./panelTabs.ts";

  /**
   * The chat's conversations as a row of tabs — the room's, and one for each person written
   * to — and, on the room's, who else here can be written to privately.
   */
  let {
    chat,
    panel,
    onOpen,
    onWrite,
  }: {
    chat: ChatState;
    /** The id of what the tabs show, and the start of each tab's own. */
    panel: string;
    onOpen: (talk: string) => void;
    /** Opens the conversation with somebody, with the keys in its box. */
    onWrite: (id: string) => void;
  } = $props();

  let row = $state<HTMLElement>();
  /** More names than are in sight at once: their number is said, and they are rolled. */
  const MANY = 5;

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
  /** Those who have a tab already are reached by it. */
  const others = $derived(
    chat.people.filter(({ id }) => !chat.talks.some((talk) => talk.id === id)),
  );
  /** Why some cannot be: a page from before, or one the browser gives no keys to. */
  const cannot = $derived(
    others.filter(({ privately, alarm }) => privately === "no" && alarm === null),
  );
  /**
   * Of whom two things were said that cannot both be true. It stays said here: the notice of
   * it goes by, and over a show there is none.
   */
  const alarmed = $derived(others.filter(({ alarm }) => alarm !== null));
  const names = (tells: boolean): string =>
    cannot
      .filter((person) => (person.tells === true) === tells)
      .map(({ name }) => name)
      .join(", ");

  async function onKeydown(event: KeyboardEvent): Promise<void> {
    const ids = tabs.map(({ id }) => id);
    const next = nextTab(ids, chat.open, event.key);
    if (next === null) return;
    event.preventDefault();
    onOpen(next);
    await tick();
    row?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }
</script>

{#if chat.talks.length > 0}
  <div class="talks" role="tablist" aria-label={CHAT_WORDS.conversations} bind:this={row}>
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
        {#if unread > 0}<span class="count">{unreadBadge(unread)}</span>{/if}
      </button>
    {/each}
  </div>
{/if}

{#if chat.open === ROOM && others.length > 0}
  {#each alarmed as { id, name, alarm } (id)}
    <p class="alarm" role="alert">{CHAT_WORDS.keyNotice[alarm!](name)}</p>
  {/each}
  {#if chat.able}
    <div class="people" role="group" aria-label={CHAT_WORDS.writePrivately}>
      <span class="label" aria-hidden="true"
        >{others.length > MANY
          ? CHAT_WORDS.writeToOneOf(others.length)
          : CHAT_WORDS.writePrivately}</span
      >
      {#each others as { id, name, color, privately } (id)}
        <button
          type="button"
          disabled={privately !== "yes"}
          aria-label={CHAT_WORDS.messagePrivately(name)}
          title={CHAT_WORDS.messagePrivately(name)}
          onclick={() => onWrite(id)}
        >
          <span class="dot" style:background={color} aria-hidden="true"></span>
          <span class="name" dir="auto">{name}</span>
        </button>
      {/each}
    </div>
    {#if names(false)}<p class="hint">{CHAT_WORDS.older(names(false))}</p>{/if}
    {#if names(true)}<p class="hint">{CHAT_WORDS.insecure(names(true))}</p>{/if}
  {:else}
    <p class="hint">{CHAT_WORDS.unable}</p>
  {/if}
{/if}

<style>
  /* Wrapped, and rolled when they are many: a row of names has no width of its own. */
  .talks,
  .people {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    max-height: 92px;
    margin: 0 0 8px;
    padding: 2px;
    overflow-y: auto;
  }

  button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 130px;
    height: 26px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: 13px;
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  button:disabled {
    opacity: 0.55;
    cursor: default;
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }

  [aria-selected="true"] {
    border-color: var(--fg-strong);
    font-weight: 700;
  }

  .left .name {
    color: var(--muted);
    text-decoration: line-through;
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

  .dot {
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }

  .label,
  .hint {
    font-size: 10px;
    color: var(--muted);
  }

  .hint {
    margin: 0 0 8px;
  }

  .mark {
    font-weight: 700;
    color: var(--danger);
  }

  .alarm {
    margin: 0 0 8px;
    padding: 6px 8px;
    border: 1px solid var(--danger);
    border-radius: 6px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--danger);
    overflow-wrap: anywhere;
  }

  /* A finger's size, not a pointer's. */
  @media (pointer: coarse) {
    .talks,
    .people {
      max-height: 132px;
    }

    button {
      height: 40px;
      border-radius: 20px;
    }
  }
</style>
