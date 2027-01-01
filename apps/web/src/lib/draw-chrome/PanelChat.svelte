<script lang="ts">
  import { tick } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { draftFacts, type ChatMessage } from "../chat/chat.ts";
  import type { PersonRow } from "../chat/privateTalks.ts";
  import { CHAT_WORDS } from "../chat/words.ts";
  import { ROOM, type ChatState } from "../chat/session.ts";
  import type { NoticeSwitch } from "../chat/away.ts";
  import { SMALL_ROOM } from "../realtime/roomPacing.ts";
  import { rollDownTo, scrollerOf } from "./keepInView.ts";
  import { rootOf } from "./shadowRoot.ts";
  import ChatPeople from "./ChatPeople.svelte";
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
   *
   * `pinned`, it fills its box on the board instead (`docs/reference/chat.md` › "How the
   * pinned box lays itself out"): the box she writes in at the foot, all that is to be read
   * in one part that rolls, and the conversations over it.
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
    pinned = false,
    drafts = new SvelteMap(),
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
    /** In its box on the board, which it lays itself out to fill. */
    pinned?: boolean;
    /**
     * What is half written, by conversation: words begun to one person are never left in
     * another's box. Handed in by whoever outlives this, for the panel is shut by one key from
     * the box itself. In memory only, like all of the chat.
     */
    drafts?: SvelteMap<string, string> | undefined;
  } = $props();

  const uid = $props.id();
  /** The private conversation showing; null on the room's. */
  const talk = $derived(chat.talks.find(({ id }) => id === chat.open) ?? null);
  const messages = $derived(talk ? talk.messages : chat.messages);
  /** Her newest message, which says how far it got in words. */
  const newestOwn = $derived(messages.filter((message) => isOwn(message)).at(-1)?.id);
  /** Who is here and has no conversation with her yet. */
  const others = $derived(
    chat.people.filter(({ id }) => !chat.talks.some((each) => each.id === id)),
  );
  const closed = $derived(talk !== null && talk.presence !== "here");

  const draft = $derived(drafts.get(chat.open) ?? "");
  let list = $state<HTMLOListElement>();
  /** What of the pinned box rolls: what is said of a conversation, and its messages. */
  let roll = $state<HTMLElement>();
  /** What the messages are rolled in. */
  const roller = $derived(pinned ? roll : list);
  let composer = $state<HTMLFormElement>();
  let box = $state<HTMLTextAreaElement>();
  /** The last thing said under the box, and the pin under that: what is kept in sight with it. */
  let foot = $state<HTMLParagraphElement>();
  let pin = $state<HTMLButtonElement>();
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
    const last = pin ?? foot;
    if (last) rollDownTo(last);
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
    if (!roller) return;
    stuck = roller.scrollHeight - roller.scrollTop - roller.clientHeight < 24;
  }
  function toNewest(): void {
    if (stuck && roller) roller.scrollTop = roller.scrollHeight;
  }

  // The pinned box made larger or smaller, and what is in it with it: still at the newest.
  $effect(() => {
    if (!pinned || !roll) return;
    const size = new ResizeObserver(toNewest);
    size.observe(roll);
    if (list) size.observe(list);
    return () => size.disconnect();
  });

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
    void tick().then(toNewest);
  });

  function say(): void {
    if (closed || !facts.sendable || !onSay(draft, chat.open)) return;
    drafts.delete(chat.open);
    stuck = true;
    follow();
    // From the Send button, which has nothing to send now and lets go of the keys: they
    // would be the board's, and her next word a row of tools.
    takeKeys();
  }

  /** The box is rolled to by `follow`, as it takes the focus: never by the browser. */
  function takeKeys(): void {
    box?.focus({ preventScroll: true });
  }

  /**
   * A switch or a button that was pressed has the focus, in every browser: WebKit gives it to
   * neither, and the Chat button would take her for somebody who is not at the chat.
   */
  function keepTheKeys(part: HTMLElement): () => void {
    const onClick = (event: Event): void => {
      const pressed = (event.target as Element).closest<HTMLElement>("button, input");
      if (!part.contains(rootOf(part).activeElement)) pressed?.focus({ preventScroll: true });
    };
    part.addEventListener("click", onClick);
    return () => part.removeEventListener("click", onClick);
  }

  /** Opens the conversation with `id`, with the keys in its box. */
  async function writeTo(id: string): Promise<void> {
    onOpenTalk(id);
    await tick();
    takeKeys();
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

{#snippet people()}
  {#if chat.open === ROOM && others.length > 0}
    <ChatPeople {others} able={chat.able} {pinned} onWrite={(id) => void writeTo(id)} />
  {/if}
{/snippet}

<div class="chat" class:pinned {@attach keepTheKeys}>
  {#if pinned}<h4>{CHAT_WORDS.title}</h4>{/if}
  {#if !chat.available}
    <p class="hint">
      Chat is for the people drawing with you. Share this drawing, and whoever opens the link can
      talk here.
    </p>
    {#if onShare}
      <button type="button" class="share" onclick={onShare}>Share this drawing</button>
    {/if}
  {:else}
    {#if !chat.audience}
      <ChatTalks
        {chat}
        {others}
        {pinned}
        panel={uid}
        onOpen={onOpenTalk}
        onWrite={(id) => void writeTo(id)}
      />
      {#if !pinned}{@render people()}{/if}
    {/if}
    <!-- A tab's panel only where there are tabs: with the room alone, there is nothing to pick. -->
    {@const tabbed = !chat.audience && chat.talks.length > 0}
    <div
      id={uid}
      class="talk"
      role={tabbed ? "tabpanel" : undefined}
      aria-labelledby={tabbed ? `${uid}-${chat.open}` : undefined}
    >
      <div class="roll" bind:this={roll} onscroll={pinned ? onScroll : undefined}>
        {#if pinned}
          <p class="hint">{CHAT_WORDS.keptNowhere}</p>
          {#if !chat.audience}{@render people()}{/if}
        {/if}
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
            onscroll={pinned ? undefined : onScroll}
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
                  <time datetime={new Date(message.at).toISOString()}
                    >{time.format(message.at)}</time
                  >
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
      </div>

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
          data-chat-box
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
      <p class="status" role="status">
        {talk ? CHAT_WORDS.presence[talk.presence](talk.name) : CHAT_WORDS.link[chat.link]}
      </p>
      {#if !pinned}<p class="hint" bind:this={foot}>{CHAT_WORDS.keptNowhere}</p>{/if}
    </div>
    {#if onPin}
      <button type="button" class="pin" bind:this={pin} onclick={onPin}
        >Pin the chat to the board</button
      >
    {/if}
    {#if switches}
      <ChatSwitches tellSeen={chat.tellSeen} {...switches} />
    {/if}
  {/if}
</div>

<style>
  .hint {
    margin: 6px 0 0;
    font-size: var(--chat-small, 10px);
  }

  .too-long,
  .status:not(:empty) {
    margin: 6px 0 0;
    font-size: var(--chat-note, 11px);
    line-height: 1.4;
    color: var(--danger);
    overflow-wrap: anywhere;
  }

  .status:empty {
    margin: 0;
  }

  .share,
  .composer button {
    height: 30px;
    border: none;
    border-radius: var(--r-sm);
    background: var(--fill);
    color: #fff;
    font: inherit;
    font-size: var(--chat-type, 12px);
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
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: var(--track);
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
    border-radius: var(--r-sm);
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
    position: relative;
    font-size: var(--chat-small, 10px);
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
    font-size: var(--chat-type, 12px);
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
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: var(--chat-type, 12px);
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

  /*
    On the board: the box's whole height, and nothing of it rolls but `.roll`. The type goes
    with the width, 12px up to 320px wide and 16px from 640; a caption 10px and up.
  */
  .pinned {
    --chat-type: clamp(12px, 8px + 1.25cqw, 16px);
    --chat-note: clamp(11px, 7.8px + 1cqw, 14px);
    --chat-small: clamp(10px, 6.8px + 1cqw, 13px);

    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 6px;
    height: 100%;
    padding: 8px;
  }

  h4 {
    display: none;
    flex: none;
    margin: 0;
    font-size: var(--chat-note);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--fg-strong);
  }

  @container host-panel (min-height: 320px) {
    .pinned {
      padding: 10px 12px;
    }

    h4 {
      display: block;
    }
  }

  .pinned .talk {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    min-height: 0;
  }

  .pinned .roll {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    min-height: 0;
    overflow: hidden auto;
    overscroll-behavior: contain;
  }

  .pinned .roll > .hint {
    margin: 0 0 6px;
  }

  /* The newest at the foot, though there be few. */
  .pinned .messages {
    max-height: none;
    margin-top: auto;
    overflow: visible;
  }

  .pinned .text {
    max-width: min(100%, 60ch);
  }

  .pinned .composer {
    flex: none;
    margin-top: 6px;
  }

  /* One line to write in where the box is low, two, and three where there is room. */
  .pinned textarea {
    height: calc(1.4em + 14px);
  }

  @container host-panel (min-height: 280px) {
    .pinned textarea {
      height: calc(2.8em + 14px);
    }
  }

  @container host-panel (min-height: 560px) {
    .pinned textarea {
      height: calc(4.2em + 14px);
    }
  }

  /* What the box is for stays one line of it, and whole at the least width. */
  .pinned textarea::placeholder {
    white-space: nowrap;
  }

  @container host-panel (max-width: 239px) {
    .pinned .composer {
      gap: 6px;
    }

    .pinned textarea {
      padding-inline: 6px;
    }

    .pinned .composer button {
      padding: 0 7px;
    }
  }

  /* What is wrong is said at the foot, and leaves the messages their place. */
  .pinned :is(.too-long, .status:not(:empty)) {
    flex: none;
    max-height: 2.8em;
    overflow-y: auto;
  }

  /* A finger's size, not a pointer's. */
  @media (pointer: coarse) {
    .share,
    .composer button,
    .pin {
      height: 40px;
    }

    .pinned textarea {
      min-height: 40px;
    }

    /* The name looks as it did; what a finger finds of it is larger, and goes into the gap. */
    .messages {
      padding-top: 10px;
    }

    .who:has(button) {
      margin-block: -10px -8px;
    }

    button.name {
      height: 36px;
    }
  }
</style>
