<script lang="ts">
  import { liquid } from "../glass/liquid.ts";
  import { tick, type Snippet } from "svelte";
  import { MAX_TITLE_LENGTH } from "@drawnosaurus/contract";
  import MainMenuIcon from "./MainMenuIcon.svelte";
  import { unreadBadge } from "../chat/chatButton.ts";
  import { ROOM, type ChatPreview } from "../chat/session.ts";
  import { CHAT_WORDS } from "../chat/words.ts";
  import { nameFrom } from "./renameTitle.ts";
  import { rootOf } from "./shadowRoot.ts";
  import { shortcutFor } from "./shortcutRegistry.ts";
  import { autosaveIsTrouble, autosaveLabel, type SaveLine } from "./status.ts";
  import { SHARED_LABELS, type SharedLine } from "../sharing/status.ts";
  import { TITLE_MAX, topBarPlan, type TopBarPlan } from "./topBar.ts";
  import { giveKeysBack } from "./textEditor.ts";

  let {
    title = "Untitled",
    status = "idle",
    live = null,
    shared = null,
    ai = null,
    phoneRemote = null,
    onToggleMenu,
    onOpenShare,
    onOpenBoard,
    boardOpen = false,
    chat = null,
    onOpenShortcuts,
    onRename,
    menu,
    /**
     * The width the tool bar takes in the middle of the row, measured by the tool bar
     * itself. Zero on a phone, which has no tool bar and a header of its own.
     */
    toolbarWidth = 0,
    /** A phone's header is its own: the phone's chrome, not this row. */
    phone = false,
    /** The plan, once it is known: the tool bar's row is the chrome's business. */
    onPlan,
  }: {
    title?: string;
    status?: SaveLine;
    /** What to say about live collaboration, or null when all is well. See `liveLabel`. */
    live?: string | null;
    /** What to say about a shared drawing's online copy, or null when there is none. */
    shared?: SharedLine | null;
    /** What to say about the link to the person's own AI, or null while it is off. */
    ai?: string | null;
    /** Said while a phone is still the remote of a show that has ended, or null. */
    phoneRemote?: string | null;
    onToggleMenu: () => void;
    /** Opens the Share dialog. Without it there is no Share button: see `DrawSurface`. */
    onOpenShare?: (() => void) | undefined;
    /**
     * Opens or closes the panel's board tab — the scenes. The one way into it that is on
     * screen with nothing selected, when the panel itself is not.
     */
    onOpenBoard?: (() => void) | undefined;
    boardOpen?: boolean;
    /** The room's chat, on a drawing that has a room; null, and no button, on one that has not. */
    chat?: {
      unread: number;
      /** The panel is open on the chat. */
      on: boolean;
      /** A word of what has just arrived, while it may be shown. */
      preview: ChatPreview | null;
      onPress: () => void;
      /** The word itself was pressed. */
      onPreview: () => void;
    } | null;
    onOpenShortcuts: () => void;
    /** Gives the drawing another name. Unset, the title is plain text. */
    onRename?: ((nextTitle: string) => void) | undefined;
    /**
     * The main menu, rendered here rather than at the page level so it can be positioned
     * against its own trigger. A dropdown that lives elsewhere has to be told where the
     * button is, and then told again whenever the layout moves.
     */
    menu?: Snippet;
    toolbarWidth?: number;
    phone?: boolean;
    onPlan?: (plan: TopBarPlan) => void;
  } = $props();

  let isEditing = $state(false);
  let editValue = $state("");

  /** The keys go to the board when the field is left, and not to the title. */
  let toBoard = false;

  /**
   * A mouse's press has put the focus on the title by the time of its click, as Tab does, so
   * the focus alone does not tell them apart: a click that counts no presses is a key's.
   */
  function startEdit(event: MouseEvent): void {
    toBoard = event.detail > 0 || rootOf(root).activeElement !== titleButton;
    editValue = title;
    isEditing = true;
  }

  /**
   * What takes the page away with the field open, and the focus from nowhere, so that no blur
   * says it in time. `beforeunload` comes while there is still time to write; `pagehide` is for
   * the browsers that leave it out. Captured, so that a Back is heard before the router, whose
   * list of drawings would read the old name.
   */
  const LEAVING = ["beforeunload", "pagehide", "popstate"] as const;

  /** The field on opening: the focus, and the whole name chosen, to be typed over. */
  function takeKeys(field: HTMLInputElement): () => void {
    field.focus();
    field.select();
    for (const type of LEAVING) window.addEventListener(type, commitEdit, true);
    return () => {
      for (const type of LEAVING) window.removeEventListener(type, commitEdit, true);
    };
  }

  function commitEdit(): void {
    if (!isEditing) return;
    isEditing = false;
    const name = nameFrom(editValue, title);
    if (name !== null) onRename?.(name);
  }

  /**
   * Enter keeps the name and Escape the old one, and the field is left by either: back to the
   * title for whoever came to it by Tab, to the board for everybody else. The keys go no
   * further. Nor is an Enter that ends a word being composed the end of the name.
   */
  async function handleKeyDown(e: KeyboardEvent): Promise<void> {
    if (e.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Enter") commitEdit();
    else isEditing = false;
    await tick();
    if (toBoard) giveKeysBack(rootOf(root));
    else titleButton?.focus();
  }

  // The one wording, from `status.ts`. This used to keep its own, in which every state it
  // did not name read "Saved" — a board the server had refused among them — and a failed
  // save read "Saved locally".
  const statusText = $derived(autosaveLabel(status));
  const trouble = $derived(autosaveIsTrouble(status));

  /**
   * The top bar's plan, and the parts it is measured from.
   *
   * The header knows what its own parts take; the tool bar's width comes from the tool
   * bar, and the plan is the two together (`topBar.ts`). The title gives way first and
   * the status chips next — the oracle's top bar has neither, so this is ours to decide,
   * and the decision is written down in `docs/reference/mobile.md`.
   */
  let plan = $state<TopBarPlan>({
    toolbarOwnRow: false,
    titleMaxWidth: TITLE_MAX,
    foldChips: false,
  });

  let root: HTMLElement | undefined = $state();
  let leftGroup: HTMLElement | undefined = $state();
  let menuAnchor: HTMLElement | undefined = $state();
  let titleButton: HTMLElement | undefined = $state();
  let titleSpan: HTMLElement | undefined = $state();
  let chipsBox: HTMLElement | undefined = $state();
  let rightGroup: HTMLElement | undefined = $state();

  /**
   * Reads the widths off the DOM and asks the plan what to do with them.
   *
   * The title's natural width is its `scrollWidth`, which is the text's own width even
   * while the title is cut short — so a cut title is measured as the title it would be
   * if there were room, and the plan does not chase its own tail. The chips are measured
   * while they are open: when they are folded they are out of the flow and out of the
   * screen, but their width is still what it was.
   */
  /**
   * The box the header's row is laid out in: the chrome's root, which `root.offsetLeft` is
   * measured from. It is the page in the app and a pane in a host, so the row's width is
   * read here and never from the window.
   */
  function rowBox(): HTMLElement | null {
    return root?.offsetParent instanceof HTMLElement ? root.offsetParent : null;
  }

  function measure(): void {
    if (
      phone ||
      !root ||
      !leftGroup ||
      !menuAnchor ||
      !titleButton ||
      !titleSpan ||
      !chipsBox ||
      !rightGroup
    ) {
      return;
    }
    const gap = Math.max(
      0,
      titleButton.offsetLeft - (menuAnchor.offsetLeft + menuAnchor.offsetWidth),
    );
    const titleChrome = Math.max(0, titleButton.offsetWidth - titleSpan.offsetWidth);
    const next = topBarPlan({
      toolbar: toolbarWidth,
      leftFixed: menuAnchor.offsetWidth + gap + titleChrome,
      title: titleSpan.scrollWidth,
      chips: chipsBox.offsetWidth,
      right: rightGroup.offsetWidth,
      gap,
      margin: root.offsetLeft,
      viewport: rowBox()?.clientWidth ?? window.innerWidth,
    });
    plan = next;
    onPlan?.(next);
  }

  // The row is as wide as its box, and the box resizes with the window or with the host's pane.
  $effect(() => {
    const box = rowBox();
    if (!box) return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  });

  // The measurements follow the title, the statuses, the tool bar and the row's box.
  $effect(() => {
    void title;
    void status;
    void live;
    void shared;
    void ai;
    void phoneRemote;
    void (chat === null);
    void toolbarWidth;
    void phone;
    measure();
  });

  /** Every status, in one line: what the folded chip says and what it is named. */
  const foldedLabel = $derived(
    [statusText, live, shared ? SHARED_LABELS[shared] : null, ai, phoneRemote]
      .filter((part): part is string => !!part)
      .join(" · "),
  );
</script>

{#snippet name()}
  <span
    class="board-title"
    bind:this={titleSpan}
    style:max-width={phone ? undefined : `${plan.titleMaxWidth}px`}>{title}</span
  >
{/snippet}

<!-- On a phone it is all there is across the top; elsewhere the tool bar is measured. -->
<header
  class="draw-header"
  aria-label="Canvas header"
  bind:this={root}
  data-viewport-ui={phone ? "top" : undefined}
>
  <div class="left-group" bind:this={leftGroup}>
    <div class="menu-anchor" bind:this={menuAnchor}>
      <button
        type="button"
        class="menu-btn"
        use:liquid={{ field: "head", id: "menu", interactive: true, spacing: 4 }}
        onclick={onToggleMenu}
        aria-label="Open main menu"
        aria-haspopup="menu"
        title="Main menu"
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          fill="none"
        >
          <line x1="4" y1="6" x2="20" y2="6" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <line x1="4" y1="18" x2="20" y2="18" />
        </svg>
      </button>
      {@render menu?.()}
    </div>

    {#if isEditing}
      <input
        type="text"
        class="title-input"
        bind:value={editValue}
        onblur={commitEdit}
        onkeydown={handleKeyDown}
        aria-label="Edit board title"
        maxlength={MAX_TITLE_LENGTH}
        enterkeyhint="done"
        autocomplete="off"
        {@attach takeKeys}
        style:max-width={phone ? undefined : `${plan.titleMaxWidth}px`}
      />
    {:else if onRename}
      <button
        type="button"
        class="board-title-btn"
        bind:this={titleButton}
        onclick={startEdit}
        title="Click to rename"
      >
        {@render name()}
      </button>
    {:else}
      <div class="board-title-plain" bind:this={titleButton} {title}>{@render name()}</div>
    {/if}

    <!--
      The status chips. Folded, they are one icon whose label is the whole line: the
      words are still there for the screen reader and for the tooltip, and only the room
      goes. The open chips stay in the document while they are folded — out of the flow
      and out of the screen — because their width is what the plan measures.
    -->
    <div class="chips" bind:this={chipsBox} class:folded={plan.foldChips}>
      <span
        class="save-status"
        class:saving={status === "saving"}
        class:trouble
        aria-live="polite"
        aria-label="Save status"
      >
        {#if status === "saving"}
          <span class="dot-pulse"></span>
        {/if}
        {statusText}
      </span>
      {#if live}
        <span
          class="save-status live-status trouble"
          aria-live="polite"
          aria-label="Live collaboration"
        >
          <span class="dot-offline"></span>
          {live}
        </span>
      {/if}
      {#if shared}
        <span class="save-status shared-status" aria-live="polite" aria-label="Shared copy">
          {SHARED_LABELS[shared]}
        </span>
      {/if}
      {#if ai}
        <span class="save-status ai-status" aria-live="polite" aria-label="AI link">{ai}</span>
      {/if}
      {#if phoneRemote}
        <span class="save-status phone-status" aria-live="polite">{phoneRemote}</span>
      {/if}
    </div>

    {#if plan.foldChips}
      <span
        class="save-status folded-status"
        class:trouble
        aria-live="polite"
        aria-label={foldedLabel}
        title={foldedLabel}
      >
        {#if status === "saving"}
          <span class="dot-pulse"></span>
        {:else if trouble}
          <span class="dot-offline"></span>
        {:else if phoneRemote}
          <MainMenuIcon name="phone" />
        {:else}
          <span class="dot-quiet"></span>
        {/if}
        <span class="folded-words">{foldedLabel}</span>
      </span>
    {/if}
  </div>

  <div class="right-group" bind:this={rightGroup}>
    {#if chat}
      <!--
        The press is kept from taking the focus, as the panel's buttons are: whether she is
        writing in the chat is what a press is decided by (`chatButton.ts`).
      -->
      <button
        type="button"
        class="help-btn board-btn"
        class:on={chat.on}
        use:liquid={{ field: "tail", id: "chat", interactive: true, spacing: 4 }}
        onmousedown={(event) => event.preventDefault()}
        onclick={chat.onPress}
        aria-label={CHAT_WORDS.button(chat.unread)}
        aria-pressed={chat.on}
        title={`${CHAT_WORDS.shortcut} (${shortcutFor("view.chat")})`}
      >
        <svg
          viewBox="0 0 24 24"
          width="16"
          height="16"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          fill="none"
          aria-hidden="true"
        >
          <path d="M21 12a8 8 0 0 1-8 8H4l1.8-3.2A8 8 0 1 1 21 12Z" />
        </svg>
        {#if chat.unread > 0}
          <span class="count" aria-hidden="true">{unreadBadge(chat.unread)}</span>
        {/if}
      </button>
    {/if}

    {#if onOpenShare}
      <button
        type="button"
        class="share-btn"
        onclick={onOpenShare}
        aria-label="Share & collaborate"
        title="Live Collaboration"
      >
        <svg
          viewBox="0 0 24 24"
          width="15"
          height="15"
          stroke="currentColor"
          stroke-width="2"
          fill="none"
        >
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
          <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
        </svg>
        <span>Share</span>
      </button>
    {/if}

    {#if onOpenBoard}
      <button
        type="button"
        class="help-btn board-btn"
        class:on={boardOpen}
        use:liquid={{ field: "tail", id: "board", interactive: true, spacing: 4 }}
        onclick={onOpenBoard}
        aria-label="Board panel"
        aria-pressed={boardOpen}
        title="Board panel — scenes, video, chat"
      >
        <svg
          viewBox="0 0 24 24"
          width="16"
          height="16"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          fill="none"
          aria-hidden="true"
        >
          <rect x="3" y="5" width="14" height="10" rx="2" />
          <path d="M7 19h12a2 2 0 0 0 2-2V9" />
        </svg>
      </button>
    {/if}

    <button
      type="button"
      class="help-btn"
      use:liquid={{ field: "tail", id: "help", interactive: true, spacing: 4 }}
      onclick={onOpenShortcuts}
      aria-label="Keyboard shortcuts"
      title="Keyboard shortcuts (?)"
    >
      ?
    </button>
  </div>

  {#if chat}
    <!--
      Always there, so that what comes into it is announced. A press on the word goes to the
      message; the keyboard's way there is the Chat button, so the word is no stop of Tab's:
      it is gone in a few seconds, and a focus on it would be lost with it.
    -->
    <div class="chat-preview" aria-live="polite">
      {#if chat.preview}
        {#key chat.preview.id}
          <button
            type="button"
            tabindex="-1"
            onmousedown={(event) => event.preventDefault()}
            onclick={chat.onPreview}
          >
            <span class="from">
              <span class="who-dot" style:background={chat.preview.color} aria-hidden="true"></span>
              <span class="from-name" dir="auto">{chat.preview.name}</span>
              {#if chat.preview.talk !== ROOM}
                <span class="aside">{CHAT_WORDS.privately}</span>
              {/if}
            </span>
            <span class="words" dir="auto">{chat.preview.words}</span>
          </button>
        {/key}
      {/if}
    </div>
  {/if}
</header>

<style>
  .draw-header {
    position: absolute;
    /* The tool bar's own row and height: the two are one line across the top. */
    top: 14px;
    left: 14px;
    right: 14px;
    height: var(--h-bar);
    display: flex;
    justify-content: space-between;
    align-items: center;
    pointer-events: none;
    /*
      The top bar is on top.

      The oracle's own rule (`MobileMenu.tsx@1118751f:150-153`): "welcome screen, bottom
      bar, and top bar all have the same z-index; ordered in this reverse order so that
      top bar is on top". Here the top bar and the bottom bar are siblings with the same
      z-index, and the header comes first in the document, so the header's z-index is the
      one that says which of the two is on top — and the menu, which opens from the
      header, is over the bar and over the tool bar's own row.

      30 is above the bars (20) and below the dialogs (100).
    */
    z-index: 30;
  }

  /* The dropdown positions itself against this, so it follows the button. */
  .menu-anchor {
    position: relative;
    display: flex;
    align-items: center;
    flex: 0 0 auto;
  }

  .left-group,
  .right-group {
    display: flex;
    align-items: center;
    gap: 8px;
    pointer-events: auto;
  }

  /*
    The left end of the row: what is left of the tool bar, and the tool bar is in the
    middle of the row. The end never grows past what the row has for it — the title is
    cut short (`topBar.ts`'s plan) and the chips fold into one icon when even that is
    not enough. No `overflow: hidden` here: the main menu is drawn inside this row and a
    dropdown that is clipped by its own row is not a dropdown.
  */
  .left-group {
    min-width: 0;
  }

  /* A round button of glass, standing alone on the board: the menu, the chat, the panel, help. */
  .menu-btn,
  .help-btn {
    flex: none;
    box-sizing: border-box;
    width: var(--h-bar);
    height: var(--h-bar);
    padding: 0;
    border-radius: var(--r-full);
    border: 1px solid var(--glass-ring);
    background: var(--glass-sheen), var(--glass-clear);
    color: var(--ink);
    display: grid;
    place-items: center;
    cursor: pointer;
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--glass-shadow);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    transition:
      background var(--transition),
      border-color var(--transition),
      color var(--transition),
      transform 0.1s ease;
  }

  .menu-btn:hover,
  .help-btn:hover {
    background: var(--chrome);
  }

  .menu-btn:active,
  .help-btn:active {
    transform: scale(0.96);
  }

  /*
    The drawing's name, on a chip of its own that nothing is read through: a drawing under
    the header would otherwise be read through the words of its own name.
  */
  .board-title-btn,
  .board-title-plain {
    box-sizing: border-box;
    height: var(--h-item);
    display: flex;
    align-items: center;
    min-width: 0;
    padding: 0 10px;
    border: 1px solid var(--glass-ring);
    /* A card's corners and not a capsule's: words begin 10px in, and the round end of a
       capsule is cut away under their first letter, where the drawing was seen again
       (`e2e/renameBoard.spec.ts` reads the chip 4px inside its box). */
    border-radius: var(--r-md);
    background: var(--chrome);
    box-shadow: var(--glass-shadow);
  }

  .board-title-btn {
    cursor: pointer;
    transition:
      border-color var(--transition),
      background var(--transition);
  }

  .board-title-btn:hover {
    background: var(--bg);
  }

  .board-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--ink);
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title-input {
    font-size: 13px;
    font-weight: 600;
    max-width: 180px;
    padding: 0 12px;
    height: var(--h-item);
    border-radius: var(--r-md);
  }

  /* The chips, in a row of their own: the plan measures them together. */
  .chips {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 0 0 auto;
  }

  /*
    Folded, the chips are out of the flow and out of the screen, and the folded icon
    stands in for them. They stay in the document because their width is what the plan
    measures — the width they had when they were open.
  */
  .chips.folded {
    position: absolute;
    visibility: hidden;
    pointer-events: none;
  }

  .save-status {
    box-sizing: border-box;
    height: 26px;
    font-size: 11px;
    font-weight: 500;
    color: var(--muted);
    background: var(--chrome);
    border: 1px solid var(--glass-ring);
    /* Two of them stand beside the title at 1280px, with the tool bar in the row: every
       pixel of a chip's frame is one the plan (`topBar.ts`) cannot give the title. */
    padding: 0 8px;
    border-radius: var(--r-full);
    display: flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }

  .save-status.trouble {
    color: var(--danger);
  }

  /* The folded chip: one icon, and the words as its name. As wide as the plan counts it. */
  .folded-status {
    width: 28px;
    padding: 0;
    justify-content: center;
  }

  /* As wide as a dot and its room: the plan gives the folded chip `FOLDED_CHIPS`. */
  .folded-status :global(svg) {
    width: 12px;
    height: 12px;
    margin: 0 -3px;
  }

  /* The words are there for the screen reader and the tooltip, and out of the way. */
  .folded-words {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .dot-offline {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--danger);
  }

  /* The quiet dot: the folded chip when nothing is wrong. */
  .dot-quiet {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--muted);
  }

  .dot-pulse {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent);
    animation: pulse 1s infinite alternate;
  }

  @keyframes pulse {
    from {
      opacity: 0.3;
      transform: scale(0.8);
    }
    to {
      opacity: 1;
      transform: scale(1.2);
    }
  }

  /* The one filled button of the chrome: a capsule in the accent, under white. */
  .share-btn {
    flex: none;
    height: var(--h-bar);
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 18px 0 15px;
    border-radius: var(--r-full);
    border: none;
    background: var(--fill-sheen), var(--fill);
    color: #ffffff;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    box-shadow:
      var(--fill-shadow),
      0 8px 18px -8px rgba(0, 0, 0, 0.35);
    transition:
      filter var(--transition),
      transform 0.1s ease;
  }

  .share-btn:hover {
    filter: brightness(0.94);
  }

  .share-btn:active {
    transform: scale(0.97);
  }

  .help-btn {
    font-size: 15px;
    font-weight: 600;
  }

  .board-btn {
    position: relative;
    padding: 0;
  }

  .count {
    position: absolute;
    top: -6px;
    right: -6px;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 9px;
    background: var(--danger-fill);
    color: #ffffff;
    font-size: 11px;
    font-weight: 700;
    line-height: 18px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  /*
    Under the row's right end, over the board. Below the tool bar when that has a row of its
    own, and below the phone's name chip: `draw-chrome.css` says how far down each is.
  */
  .chat-preview {
    position: absolute;
    top: calc(100% + var(--chat-preview-drop, 8px));
    right: 0;
    width: min(260px, 100%);
    pointer-events: none;
  }

  .chat-preview button {
    display: grid;
    gap: 2px;
    width: 100%;
    padding: 10px 14px;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-md);
    background: var(--chrome);
    color: var(--ink);
    box-shadow: var(--glass-shadow-float);
    font-size: 12px;
    line-height: 1.4;
    text-align: start;
    pointer-events: auto;
  }

  .chat-preview button:hover {
    background: var(--bg-hover);
  }

  .from {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    font-weight: 700;
    color: var(--fg-strong);
  }

  .from-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .aside {
    flex: none;
    color: var(--muted);
    font-weight: 400;
  }

  .who-dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  .words {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow-wrap: anywhere;
  }

  @media (prefers-reduced-motion: no-preference) {
    .chat-preview button {
      animation: chat-preview-in 0.18s ease-out;
    }
  }

  @keyframes chat-preview-in {
    from {
      opacity: 0;
      transform: translateY(-6px);
    }
  }

  .board-btn.on {
    color: var(--accent-text);
    border-color: var(--accent);
    background: var(--accent-subtle);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
</style>
