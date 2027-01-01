<script lang="ts">
  import type { PersonRow } from "../chat/privateTalks.ts";
  import { CHAT_WORDS } from "../chat/words.ts";

  /**
   * Who of the room can be written to privately and has no conversation yet, and what is to be
   * known of those who cannot. Pinned on the board only the second: there the names are in the
   * menu of conversations (`ChatTalks.svelte`).
   */
  let {
    others,
    able,
    pinned,
    onWrite,
  }: {
    others: readonly PersonRow[];
    /** Whether this page can write privately at all. */
    able: boolean;
    pinned: boolean;
    /** Opens the conversation with somebody, with the keys in its box. */
    onWrite: (id: string) => void;
  } = $props();

  /** More names than are in sight at once: their number is said, and they are rolled. */
  const MANY = 5;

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
</script>

{#each alarmed as { id, name, alarm } (id)}
  <p class="alarm" role="alert">{CHAT_WORDS.keyNotice[alarm!](name)}</p>
{/each}
{#if able}
  {#if !pinned}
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
  {/if}
  {#if names(false)}<p class="hint">{CHAT_WORDS.older(names(false))}</p>{/if}
  {#if names(true)}<p class="hint">{CHAT_WORDS.insecure(names(true))}</p>{/if}
{:else}
  <p class="hint">{CHAT_WORDS.unable}</p>
{/if}

<style>
  /* Wrapped, and rolled when they are many: a row of names has no width of its own. */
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
    border: 1px solid transparent;
    border-radius: 13px;
    background: var(--track);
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

  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dot {
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }

  .label,
  .hint {
    font-size: var(--chat-small, 10px);
    color: var(--muted);
  }

  .hint {
    margin: 0 0 8px;
    overflow-wrap: anywhere;
  }

  .alarm {
    margin: 0 0 8px;
    padding: 6px 8px;
    border: 1px solid var(--danger);
    border-radius: var(--r-sm);
    font-size: var(--chat-type, 12px);
    line-height: 1.4;
    color: var(--danger);
    overflow-wrap: anywhere;
  }

  /* A finger's size, not a pointer's. */
  @media (pointer: coarse) {
    .people {
      max-height: 132px;
    }

    button {
      height: 40px;
      border-radius: 20px;
    }
  }
</style>
