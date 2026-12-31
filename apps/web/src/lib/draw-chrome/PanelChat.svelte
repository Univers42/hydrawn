<script lang="ts">
  import { tick } from "svelte";
  import { draftFacts, type ChatMessage } from "../chat/chat.ts";
  import { CHAT_WORDS } from "../chat/words.ts";
  import type { ChatState } from "../chat/session.ts";

  /**
   * The board tab's Chat section: the room's conversation, and the box to add to it. A
   * view of `ChatSession`'s state — what a message may be, the order of the list and who
   * is told what are the session's and `chat/chat.ts`'s, so they are unit tests.
   *
   * It says when it is on screen and when it is not (`onReading`), which is how the session
   * knows what has been read. On screen is the browser's answer and not "unfolded": the
   * section is the panel's last and is often rolled out of sight below the others.
   */
  let {
    chat,
    isOwn,
    onSay,
    onShare,
    onReading,
    onPin,
  }: {
    chat: ChatState;
    /** Whether a message is this browser's own: it sits on the other side. */
    isOwn: (message: ChatMessage) => boolean;
    /** Sends what was typed; false when nothing was sent, and the box keeps its text. */
    onSay: (text: string) => boolean;
    /** Opens the Share dialog, from a drawing that has no room yet. Unset: no such button. */
    onShare?: (() => void) | undefined;
    onReading: (reading: boolean) => void;
    /** Puts the chat on the board as a box of its own. Unset where it already is one. */
    onPin?: (() => void) | undefined;
  } = $props();

  let draft = $state("");
  let list = $state<HTMLOListElement>();
  let composer = $state<HTMLFormElement>();
  let onScreen = $state(false);
  const facts = $derived(draftFacts(draft));

  // Said only when it is true, and unsaid when it stops being: the chat can be on screen
  // twice — in the panel and pinned on the board — and each counts for itself.
  $effect(() => {
    if (!onScreen) return;
    onReading(true);
    return () => onReading(false);
  });

  /**
   * The box is what is looked for: the newest message is right above it. A tab left for
   * another one shows nothing to anybody, though everything in it is still "on screen".
   */
  $effect(() => {
    if (!composer) return;
    let within = false;
    const look = (): void => {
      onScreen = within && document.visibilityState === "visible";
    };
    const observer = new IntersectionObserver(
      (entries) => {
        within = entries.at(-1)?.isIntersecting ?? false;
        look();
      },
      { threshold: 0.5 },
    );
    observer.observe(composer);
    document.addEventListener("visibilitychange", look);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", look);
      onScreen = false;
    };
  });

  // A new message scrolls into view — unless she has scrolled up to read, which a list
  // that jumped under her would undo.
  let stuck = true;
  function onScroll(): void {
    if (!list) return;
    stuck = list.scrollHeight - list.scrollTop - list.clientHeight < 24;
  }

  $effect(() => {
    void chat.messages.length;
    if (!stuck) return;
    void tick().then(() => {
      if (list) list.scrollTop = list.scrollHeight;
    });
  });

  function say(): void {
    if (!facts.sendable || !onSay(draft)) return;
    draft = "";
    stuck = true;
  }

  function onKeydown(event: KeyboardEvent): void {
    // Enter sends, Shift+Enter is a new line — and never mid-composition, where Enter
    // picks a candidate in an input method and is not hers to send with.
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    say();
  }

  const time = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
</script>

{#if !chat.available}
  <p class="hint">
    Chat is for the people drawing with you. Share this drawing, and whoever opens the link can talk
    here.
  </p>
  {#if onShare}
    <button type="button" class="share" onclick={onShare}>Share this drawing</button>
  {/if}
{:else}
  {#if chat.messages.length === 0}
    <p class="hint">No messages yet. Say hello to the room.</p>
  {:else}
    <!--
      A log: what arrives is announced, politely, without the list being read out again.
      Focusable, so the keyboard can scroll it.
    -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <ol
      class="messages"
      bind:this={list}
      role="log"
      aria-label="Chat messages"
      aria-live="polite"
      tabindex="0"
      onscroll={onScroll}
    >
      {#each chat.messages as message (message.id)}
        {@const own = isOwn(message)}
        <li class:own>
          <span class="who">
            <span class="dot" style:background={message.color} aria-hidden="true"></span>
            <span class="name" dir="auto">{own ? "You" : message.name}</span>
            <time datetime={new Date(message.at).toISOString()}>{time.format(message.at)}</time>
          </span>
          <span class="text" dir="auto">{message.text}</span>
        </li>
      {/each}
    </ol>
  {/if}

  <form
    class="composer"
    bind:this={composer}
    onsubmit={(event) => {
      event.preventDefault();
      say();
    }}
  >
    <textarea
      bind:value={draft}
      rows="2"
      aria-label="Write a message"
      placeholder="Write a message…"
      onkeydown={onKeydown}
    ></textarea>
    <button type="submit" aria-label="Send message" disabled={!facts.sendable}>Send</button>
  </form>
  {#if facts.over > 0}
    <p class="too-long" role="status">{CHAT_WORDS.tooLong(facts.over)}</p>
  {/if}
  <p class="hint small">
    Sealed for the people in this room. Kept in each browser, not on a server.
  </p>
  {#if onPin}
    <button type="button" class="pin" onclick={onPin}>Pin the chat to the board</button>
  {/if}
{/if}

<p class="notice" role="status" aria-live="polite" hidden={!chat.notice}>{chat.notice ?? ""}</p>

<style>
  .hint,
  .notice {
    margin: 0 0 8px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  .hint.small {
    margin: 6px 0 0;
    font-size: 10px;
  }

  .too-long {
    margin: 6px 0 0;
    font-size: 11px;
    line-height: 1.4;
    color: var(--danger);
  }

  .notice {
    margin-top: 8px;
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--bg);
    color: var(--fg-strong);
  }

  .share,
  .composer button {
    height: 30px;
    border: none;
    border-radius: 6px;
    background: var(--fill);
    color: #fff;
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .share {
    width: 100%;
  }

  .pin {
    width: 100%;
    height: 28px;
    margin-top: 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }

  .pin:hover {
    background: var(--bg-hover);
  }

  .pin:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .messages {
    display: grid;
    gap: 8px;
    max-height: 240px;
    margin: 0 0 8px;
    padding: 2px;
    overflow-y: auto;
    list-style: none;
    border-radius: 6px;
  }

  li {
    display: grid;
    gap: 2px;
    justify-items: start;
  }

  li.own {
    justify-items: end;
  }

  .who {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 10px;
    color: var(--muted);
  }

  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }

  .name {
    max-width: 96px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
    color: var(--fg-strong);
  }

  time {
    font-variant-numeric: tabular-nums;
  }

  .text {
    max-width: 100%;
    padding: 5px 8px;
    border-radius: 8px;
    background: var(--bg);
    color: var(--ink);
    font-size: 12px;
    line-height: 1.4;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  li.own .text {
    background: var(--accent-subtle);
  }

  .composer {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px;
    align-items: end;
  }

  textarea {
    min-width: 0;
    padding: 6px 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 12px;
    line-height: 1.4;
    resize: none;
  }

  .composer button {
    padding: 0 10px;
  }

  .composer button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .messages:focus-visible,
  textarea:focus-visible,
  .share:focus-visible,
  .composer button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
</style>
