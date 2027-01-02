<script lang="ts">
  import { eventOrigin, rootOf } from "./shadowRoot.ts";
  import { pressThatCloses } from "./closingPress.ts";
  import { giveKeysBack } from "./textEditor.ts";
  /**
   * The tool bar: the common tools in a row, the occasional ones behind a button.
   *
   * The split is not cosmetic. A bar is a row of identical squares, so finding one in it
   * is a scanning problem and every tool added makes every other tool harder to hit —
   * and past a point the row stops fitting on a laptop at all, which is exactly what
   * happened: the newest tools were off the end of the bar and invisible.
   *
   * Shortcuts deliberately do not route through this menu. The engine owns the keymap, so
   * every tool in the dropdown is one key away whether the menu is open, closed, or never
   * discovered — the menu is for finding them, not for reaching them.
   */
  import type { Snippet } from "svelte";
  import type { DrawTool } from "@osionos/draw-engine/types";
  import Icon from "./Icon.svelte";
  import { DRAW_TOOLS, EXTRA_TOOLS, hotkeyLabel, isExtraTool, toolDef, toolKeys } from "./tools.ts";
  import { KEY_WORDS } from "./keyWords.ts";
  import { chromeVisible } from "./zen.ts";
  import { opensMenu } from "./holdPress.ts";
  import type { KindsButton } from "./toolMenu.ts";
  import { capsule, liquid } from "../glass/liquid.ts";
  import GlassDrop from "./GlassDrop.svelte";

  let {
    active,
    toolLocked,
    zenMode = false,
    eraser,
    eraserMenu,
    onSelect,
    onToggleToolLock,
    onWidth,
  }: {
    active: DrawTool;
    toolLocked: boolean;
    /** Zen mode takes the visible key hints off the tools and nothing else — the tools
     *  themselves stay, as they do in the oracle. The decision and its citation are the
     *  `toolbarKeyHints` row in `zen.ts`, not this prop's docstring. The `aria-label` and
     *  `title` keep their chord on purpose: the oracle hides the badge with CSS and leaves
     *  the accessible name alone. */
    zenMode?: boolean;
    /** The eraser's button: the kind it wears, and its menu, drawn under it. */
    eraser: KindsButton;
    eraserMenu: Snippet;
    onSelect: (tool: DrawTool) => void;
    onToggleToolLock: () => void;
    /**
     * How wide the bar is, measured.
     *
     * The top bar's plan needs it: the bar sits in the middle of the header's row, and
     * what is left of the row for the title and the status chips is what the bar leaves
     * (`topBar.ts`).
     */
    onWidth?: (width: number) => void;
  } = $props();

  /** Where the eraser's kind and size are said, as its button's description. */
  const about = $props.id();
  /** Tells the board that a press on it also shut this (`closingPress.ts`). */
  const pressCloses = pressThatCloses();

  let open = $state(false);
  let root: HTMLDivElement | undefined = $state();

  let trigger: HTMLButtonElement | undefined = $state();

  /** The bar's own width, measured and reported: the plan's middle. */
  $effect(() => {
    if (!root) return;
    const report = (): void => onWidth?.(root!.offsetWidth);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(root);
    return () => observer.disconnect();
  });

  /**
   * The trigger wears the active extra tool's own icon.
   *
   * Otherwise picking "Frame" leaves the bar looking exactly as it did, and the only
   * sign of which tool is live is the cursor.
   */
  const activeExtra = $derived(isExtraTool(active) ? toolDef(active) : undefined);

  function holdFocus(event: MouseEvent): void {
    event.preventDefault();
  }

  /** Picked from the keyboard, the row that had the focus goes: the tool's keys are next. */
  function choose(tool: DrawTool): void {
    const page = rootOf(root);
    const held = root?.contains(page.activeElement) === true;
    open = false;
    onSelect(tool);
    if (held) giveKeysBack(page);
  }

  function onWindowPointerDown(event: PointerEvent): void {
    if (!open) return;
    if (root && !root.contains(eventOrigin(event) as Node)) {
      pressCloses(open);
      open = false;
    }
  }

  /**
   * Escape shuts the menu wherever the keys are — opened with the mouse it never took them
   * — and does nothing else. Heard ahead of the board, which would let the selection go.
   */
  function onWindowKeydown(event: KeyboardEvent): void {
    const target = eventOrigin(event) as Node | null;
    // In a host's page, a key of the host's is not this menu's.
    if (!open || event.key !== "Escape" || !root?.getRootNode().contains(target)) return;
    event.preventDefault();
    event.stopPropagation();
    open = false;
    if (root.contains(target)) trigger?.focus();
  }

  function onMenuKeydown(event: KeyboardEvent): void {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = Array.from(root?.querySelectorAll<HTMLElement>(".menu-item") ?? []);
    if (items.length === 0) return;
    const at = items.indexOf(rootOf(root).activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? at + 1 : at - 1;
    items[(next + items.length) % items.length]?.focus();
  }
</script>

<svelte:window onpointerdown={onWindowPointerDown} onkeydowncapture={onWindowKeydown} />

<div
  class="draw-panel bar"
  role="toolbar"
  aria-label="Drawing tools"
  data-viewport-ui="top"
  bind:this={root}
  use:liquid={{ field: "tools", id: "tools", shape: capsule }}
>
  <GlassDrop bar={root} held={`${active} ${zenMode}`} field="held" />
  <button
    type="button"
    onmousedown={holdFocus}
    aria-label={`Keep tool active after drawing (Q) — ${toolLocked ? "on" : "off"}`}
    aria-pressed={toolLocked}
    title="Keep tool active — Q"
    class:active={toolLocked}
    onclick={onToggleToolLock}
  >
    <Icon name={toolLocked ? "lock" : "lockOpen"} size={16} />
  </button>
  <div class="rule" aria-hidden="true"></div>

  {#each DRAW_TOOLS as entry (entry.tool)}
    {#if entry.tool === "eraser"}
      <div class="more">
        <button
          type="button"
          use:opensMenu={eraser.onAct}
          data-kinds={entry.tool}
          data-tool={entry.tool}
          onmousedown={holdFocus}
          aria-label={`${entry.label} (${hotkeyLabel(entry)})`}
          aria-describedby={about}
          aria-pressed={active === entry.tool}
          aria-haspopup="menu"
          aria-expanded={eraser.open}
          title={`${KEY_WORDS.tip(entry.label, toolKeys(entry))}${eraser.about ? `. ${eraser.about}` : ""}`}
          class="kinds"
          class:active={active === entry.tool}
        >
          <Icon name={eraser.icon} size={18} />
          {#if chromeVisible("toolbarKeyHints", zenMode)}
            <span class="hotkey-badge">{hotkeyLabel(entry)}</span>
          {/if}
          <span class="caret" aria-hidden="true"></span>
        </button>
        <span id={about} hidden>{eraser.about}</span>
        {@render eraserMenu()}
      </div>
    {:else}
      <button
        type="button"
        onmousedown={holdFocus}
        aria-label={`${entry.label} (${hotkeyLabel(entry)})`}
        aria-pressed={active === entry.tool}
        title={KEY_WORDS.tip(entry.label, toolKeys(entry))}
        class:active={active === entry.tool}
        data-tool={entry.tool}
        onclick={() => onSelect(entry.tool)}
      >
        <Icon name={entry.icon} size={18} />
        {#if chromeVisible("toolbarKeyHints", zenMode)}
          <span class="hotkey-badge">{hotkeyLabel(entry)}</span>
        {/if}
      </button>
    {/if}
  {/each}

  <div class="rule" aria-hidden="true"></div>

  <div class="more" onkeydown={onMenuKeydown} role="none">
    <button
      type="button"
      bind:this={trigger}
      onmousedown={holdFocus}
      class="trigger"
      class:active={!!activeExtra}
      data-tool="more"
      aria-label={activeExtra ? `More tools — ${activeExtra.label} selected` : "More tools"}
      aria-haspopup="menu"
      aria-expanded={open}
      title="More tools"
      onclick={() => (open = !open)}
    >
      <Icon name={activeExtra?.icon ?? "more"} size={18} />
      <span class="caret" aria-hidden="true"></span>
    </button>

    {#if open}
      <div class="menu draw-panel" role="menu" aria-label="More tools">
        {#each EXTRA_TOOLS as entry (entry.tool)}
          <button
            type="button"
            class="menu-item"
            role="menuitemradio"
            aria-checked={active === entry.tool}
            class:on={active === entry.tool}
            onmousedown={holdFocus}
            onclick={() => choose(entry.tool)}
          >
            <Icon name={entry.icon} size={16} />
            <span class="name">{entry.label}</span>
            {#if chromeVisible("toolbarKeyHints", zenMode)}
              <kbd>{hotkeyLabel(entry)}</kbd>
            {/if}
          </button>
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  /* One capsule of glass along the top, as tall as the header's buttons beside it. */
  .bar {
    position: absolute;
    /*
      The bar's row: the header's row, or a row of its own below it when the header's
      row cannot hold the bar and the header's two ends together (`topBar.ts`'s plan,
      and the chrome's `--chrome-toolbar-top`).
    */
    top: var(--chrome-toolbar-top, 14px);
    left: 50%;
    transform: translateX(-50%);
    box-sizing: border-box;
    height: var(--h-bar);
    display: flex;
    align-items: center;
    gap: 1px;
    padding: 0 4px;
    z-index: 20;
  }

  /*
    A tool: its picture in a pill that is filled when it is held, and its key as a small
    cap on the pill's lower corner. Not beside the picture: ten keys in a line made the bar
    a third wider, and at 1280px the header's statuses folded away to make room for it.
  */
  button {
    position: relative;
    flex: none;
    width: 36px;
    height: var(--h-item);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border-radius: var(--r-full);
    color: var(--ink);
    transition:
      background var(--transition),
      color var(--transition),
      transform 0.1s ease;
  }

  button:active {
    transform: scale(0.94);
  }

  button:hover:not(.active) {
    background: var(--track);
  }

  button.active {
    color: #ffffff;
    background: var(--fill-sheen), var(--fill);
    box-shadow: var(--fill-shadow);
  }

  /* Where the glass is liquid the tool in hand lies on a drop of it (`GlassDrop.svelte`). */
  :global(.draw-chrome.liquid) button.active[data-tool] {
    background: none;
    box-shadow: none;
  }

  /* The tool's key, drawn as a key: the small grey at its full strength, on a cap. */
  .hotkey-badge {
    position: absolute;
    right: 0;
    bottom: 0;
    display: grid;
    place-items: center;
    min-width: 13px;
    height: 13px;
    padding: 0 2px;
    border-radius: 4px;
    font-size: 9px;
    font-weight: 700;
    line-height: 1;
    color: var(--muted);
    background: var(--chrome);
    box-shadow: inset 0 0 0 1px var(--keycap-edge);
    pointer-events: none;
  }

  button.active .hotkey-badge {
    color: var(--accent-text);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .rule {
    flex: none;
    width: 1px;
    height: 18px;
    margin: 0 5px;
    background: var(--glass-ring);
  }

  .more {
    position: relative;
    display: flex;
  }

  /* A small triangle in the corner, which is the near-universal sign that a button
     opens something rather than doing something. The upper corner: the key has the lower. */
  .caret {
    position: absolute;
    right: 4px;
    top: 4px;
    width: 0;
    height: 0;
    border-left: 4px solid transparent;
    border-top: 4px solid currentColor;
    opacity: 0.55;
  }

  .active .caret {
    opacity: 0.9;
  }

  /* Held and slid from: the finger's drag is the menu's, and no page scroll or callout. */
  .kinds {
    touch-action: none;
    -webkit-touch-callout: none;
  }

  .menu {
    position: absolute;
    top: calc(100% + 10px);
    /* Right-aligned: the trigger is the last thing on the bar, so a left-aligned menu
       would hang off the edge of a narrow window. */
    right: -4px;
    min-width: 232px;
    padding: 6px;
    border-radius: var(--r-lg);
    display: flex;
    flex-direction: column;
    gap: 1px;
    z-index: 30;
  }

  .menu-item {
    width: 100%;
    height: 2rem;
    justify-content: flex-start;
    gap: 0.625rem;
    padding: 0 0.625rem;
    border-radius: var(--r-sm);
    font-size: 0.8125rem;
    color: var(--ink);
    text-align: left;
  }

  .menu-item:active {
    transform: none;
  }

  /* A row of the one family of menus (`DrawMainMenu.svelte`): the same ground under the
     pointer, and none left behind by a finger that has lifted. */
  .menu-item:focus-visible {
    background: var(--bg-hover);
  }

  @media (hover: hover) {
    .menu-item:hover {
      background: var(--bg-hover);
    }
  }

  .menu-item.on {
    color: var(--accent-text);
    background: var(--accent-subtle);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .name {
    flex: 1 1 auto;
  }

  kbd {
    flex: none;
    display: grid;
    place-items: center;
    min-width: 18px;
    height: 18px;
    padding: 0 4px;
    border-radius: 5px;
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    font-weight: 600;
    color: var(--muted);
    background: var(--keycap);
    box-shadow: inset 0 0 0 1px var(--keycap-edge);
    /* The key is a reminder, not a target: it is why the menu need not be opened again. */
    pointer-events: none;
  }
</style>
