<script lang="ts">
  import { tick } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { draftFacts, type ChatMessage } from "../chat/chat.ts";
  import type { PersonRow } from "../chat/privateTalks.ts";
  import { CHAT_WORDS } from "../chat/words.ts";
  import type { ChatState } from "../chat/session.ts";
  import type { NoticeSwitch } from "../chat/away.ts";
  import { SMALL_ROOM } from "../realtime/roomPacing.ts";
  import { rollDownTo, scrollerOf } from "./keepInView.ts";
  import ChatPrivacy from "./ChatPrivacy.svelte";
  import ChatReceipt from "./ChatReceipt.svelte";
  import ChatSwitches from "./ChatSwitches.svelte";
  import ChatTalks from "./ChatTalks.svelte";

  /**
   * The board tab's Chat section: the open conversation, and the box to add to it. A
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
    onOpenTalk,
    onShare,
    onReading,
    onPin,
    switches,
  }: {
    chat: ChatState;
    /** Whether a message is this browser's own: it sits on the other side. */
    isOwn: (message: ChatMessage) => boolean;
    /** Sends what was typed in `talk`; false when nothing was sent, and the box keeps its text. */
    onSay: (text: string, talk: string) => boolean;
    /** Shows another conversation: the room's, or the one with a person. */
    onOpenTalk: (talk: string) => void;
    /** Opens the Share dialog, from a drawing that has no room yet. Unset: no such button. */
    onShare?: (() => void) | undefined;
    onReading: (reading: boolean) => void;
    /** Puts the chat on the board as a box of its own. Unset where it already is one. */
    onPin?: (() => void) | undefined;
    /** Her two choices about the chat; unset where it is only read and written. */
    switches?:
      | {
          notify: NoticeSwitch;
          onTellSeen: (on: boolean) => void;
          onNotify: (on: boolean) => void;
        }
      | undefined;
  } = $props();

  const uid = $props.id();
  /** The private conversation showing; null on the room's. */
  const talk = $derived(chat.talks.find(({ id }) => id === chat.open) ?? null);
  const messages = $derived(talk ? talk.messages : chat.messages);
  /** Her newest message, which says how far it got in words. */
  const newestOwn = $derived(messages.filter((message) => isOwn(message)).at(-1)?.id);
  const closed = $derived(talk !== null && talk.presence !== "here");

  /** One for each conversation: words begun to one person are never left in another's box. */
  const drafts = new SvelteMap<string, string>();
  const draft = $derived(drafts.get(chat.open) ?? "");
  let list = $state<HTMLOListElement>();
  let composer = $state<HTMLFormElement>();
  let box = $state<HTMLTextAreaElement>();
  /** What is said under the box: the last thing to keep in sight with it. */
  let foot = $state<HTMLParagraphElement>();
  let onScreen = $state(false);
  const facts = $derived(draftFacts(draft));

  // Said only when it is true, and unsaid when it stops being: the chat can be on screen
  // twice — in the panel and pinned on the board — and each counts for itself.
  $effect(() => {
    if (!onScreen) return;
    onReading(true);
    return () => onReading(false);
  });

  /** The box is in sight, or has just been brought there: what grows above it rolls with it. */
  let following = false;
  /** The last thing she pressed or went to in the panel is of the chat, and of no other section. */
  let atChat = false;
  /** What the chat is rolled in: the panel, or its box on the board. */
  let panel: Element | null = null;
  /** How far down that was, last it was looked at. */
  let rolled = 0;
  /**
   * She came to the box, or wrote in it: it is rolled into sight, and kept there from then
   * on. Not left to the browser's own `focus()`: WebKit's rolls only as far as the caret,
   * and leaves the box half under the panel's edge, where nothing counts as read.
   */
  function follow(): void {
    following = true;
    if (foot) rollDownTo(foot);
    rolled = panel?.scrollTop ?? 0;
  }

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
        following = within = entries.at(-1)?.isIntersecting ?? false;
        look();
      },
      { threshold: 0.5 },
    );
    observer.observe(composer);
    // What is said grows the list above the box, and would push the box out of the panel in
    // the middle of a conversation. A resize is told before what is on screen is: `following`
    // is still how it was, so a box she has rolled away from is left where it is.
    const growth = new ResizeObserver(() => {
      if (following) follow();
    });
    const section = composer.parentElement?.parentElement ?? null;
    for (const part of [composer.parentElement, section]) if (part) growth.observe(part);
    // The sections above push it out as well: the library's tiles are read after the panel has
    // opened. Only while she is at the chat, for one she unfolds herself is what she looks at.
    const above = new ResizeObserver(() => {
      if (following && atChat) follow();
    });
    panel = scrollerOf(composer);
    rolled = panel?.scrollTop ?? 0;
    for (let at = section?.parentElement; at && at !== panel; at = at.parentElement)
      if (panel?.contains(at)) above.observe(at);
    const went = (event: Event): void => {
      atChat = section?.contains(event.target as Node) ?? false;
    };
    panel?.addEventListener("pointerdown", went);
    panel?.addEventListener("focusin", went);
    // Rolled up until the box is gone, she has left it — known now, and not a frame later from
    // the observer: tiles that came in between would roll her back down.
    const onRoll = (): void => {
      if (!panel || !composer) return;
      const { top, bottom } = composer.getBoundingClientRect();
      const gone = (top + bottom) / 2 > panel.getBoundingClientRect().bottom;
      if (panel.scrollTop < rolled && gone) following = false;
      rolled = panel.scrollTop;
    };
    panel?.addEventListener("scroll", onRoll);
    document.addEventListener("visibilitychange", look);
    return () => {
      observer.disconnect();
      growth.disconnect();
      above.disconnect();
      panel?.removeEventListener("pointerdown", went);
      panel?.removeEventListener("focusin", went);
      panel?.removeEventListener("scroll", onRoll);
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

  let shown: string | null = null;
  $effect(() => {
    void messages.length;
    // Another conversation is another list, and it opens on its newest message, with its
    // box in sight. Not the first one: the panel may have been opened for another section.
    if (shown !== null && shown !== chat.open) {
      stuck = true;
      follow();
    }
    shown = chat.open;
    if (!stuck) return;
    void tick().then(() => {
      if (list) list.scrollTop = list.scrollHeight;
    });
  });

  function say(): void {
    if (closed || !facts.sendable || !onSay(draft, chat.open)) return;
    drafts.delete(chat.open);
    stuck = true;
    follow();
    // From the Send button, which has nothing to send now and lets go of the keys: they
    // would be the board's, and her next word a row of tools.
    box?.focus();
  }

  /** Opens the conversation with `id`, with the keys in its box. */
  async function writeTo(id: string): Promise<void> {
    onOpenTalk(id);
    await tick();
    box?.focus();
  }

  /** Who sent `message`, while she can be written to privately from it. */
  function writable(message: ChatMessage): PersonRow | undefined {
    if (chat.audience || talk) return undefined;
    const sender = chat.senders.get(message.id);
    return chat.people.find(({ id, privately }) => id === sender && privately === "yes");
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
  {#if !chat.audience}
    <ChatTalks {chat} panel={uid} onOpen={onOpenTalk} onWrite={(id) => void writeTo(id)} />
  {/if}
  <!-- A tab's panel only where there are tabs: with the room alone, there is nothing to pick. -->
  {@const tabbed = !chat.audience && chat.talks.length > 0}
  <div
    id={uid}
    role={tabbed ? "tabpanel" : undefined}
    aria-labelledby={tabbed ? `${uid}-${chat.open}` : undefined}
  >
    {#if talk}
      <ChatPrivacy {talk} />
    {/if}
    {#if messages.length === 0}
      <p class="hint">
        {#if talk}{CHAT_WORDS.firstPrivate(talk.name)}
        {:else}{chat.alone ? CHAT_WORDS.alone : CHAT_WORDS.empty}{/if}
      </p>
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
        {#each messages as message (message.id)}
          {@const own = isOwn(message)}
          {@const person = own ? undefined : writable(message)}
          {@const delivery = own ? chat.deliveries.get(message.id) : undefined}
          <li class:own>
            <span class="who">
              <span class="dot" style:background={message.color} aria-hidden="true"></span>
              {#if person}
                <button
                  type="button"
                  class="name"
                  dir="auto"
                  aria-label={CHAT_WORDS.nameToMessage(person.name)}
                  title={CHAT_WORDS.nameToMessage(person.name)}
                  onclick={() => void writeTo(person.id)}>{message.name}</button
                >
              {:else}
                <span class="name" dir="auto">{own ? "You" : message.name}</span>
              {/if}
              <time datetime={new Date(message.at).toISOString()}>{time.format(message.at)}</time>
            </span>
            <span class="text" dir="auto">{message.text}</span>
            {#if delivery}
              <ChatReceipt
                {delivery}
                newest={message.id === newestOwn}
                isPrivate={talk !== null}
                crowded={chat.people.length > SMALL_ROOM}
              />
            {/if}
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
      <!--
      Closed to writing and never `disabled`: a box that lost the keys the moment somebody
      left would hand the end of her sentence to the board, as shortcuts.
    -->
      <textarea
        bind:this={box}
        value={draft}
        oninput={(event) => drafts.set(chat.open, event.currentTarget.value)}
        readonly={closed}
        aria-disabled={closed}
        rows="2"
        aria-label="Write a message"
        placeholder="Write a message…"
        onfocus={follow}
        onkeydown={onKeydown}
      ></textarea>
      <button type="submit" aria-label="Send message" disabled={closed || !facts.sendable}
        >Send</button
      >
    </form>
    {#if facts.over > 0}
      <p class="too-long" role="status">{CHAT_WORDS.tooLong(facts.over)}</p>
    {/if}
    <p class="status" role="status" bind:this={foot}>
      {talk ? CHAT_WORDS.presence[talk.presence](talk.name) : CHAT_WORDS.link[chat.link]}
    </p>
    <p class="hint small">{CHAT_WORDS.keptNowhere}</p>
  </div>
  {#if onPin}
    <button type="button" class="pin" onclick={onPin}>Pin the chat to the board</button>
  {/if}
  {#if switches}
    <ChatSwitches tellSeen={chat.tellSeen} {...switches} />
  {/if}
{/if}

<style>
  .hint,
  .hint.small {
    margin: 6px 0 0;
    font-size: 10px;
  }

  .too-long,
  .status:not(:empty) {
    margin: 6px 0 0;
    font-size: 11px;
    line-height: 1.4;
    color: var(--danger);
  }

  .status:empty {
    margin: 0;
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
    margin: 0;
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

  button.name {
    padding: 0;
    border: none;
    border-radius: 3px;
    background: none;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  button.name:hover {
    text-decoration: underline;
  }

  button.name:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }

  textarea[aria-disabled="true"] {
    background: var(--bg);
    color: var(--muted);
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
    gap: 8px;
    /* Clear of the box's focus ring, 4 px out. */
    margin-top: 8px;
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
