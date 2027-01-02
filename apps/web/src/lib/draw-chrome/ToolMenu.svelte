<!--
  The menu on a tool's button: its kinds, one under the other, and its sizes in a line under
  them. What a key does in it, and where the keys go when it shuts, is `toolMenu.ts`; what
  opens it is the button's (`holdPress.ts`). The eraser's is the first (`EraserMenu.svelte`).

  It hangs under the button of a bar at the top (`place="below"`, a child of the button's
  own wrapper), or stands over everything in the dock of a phone (`place="above"`), as wide
  as the bar there.

  Keys are heard on the **window, in the capture phase**: opened with the pointer, the menu
  does not take the focus — the board keeps its keys — and Escape and the arrows are the
  menu's all the same, ahead of the board and of the engine. A key typed in the page of a
  host, outside the board, is never looked at.
-->
<script lang="ts" module>
  /** One thing to choose. `line` says how, under its name. */
  export interface ToolMenuItem {
    value: string;
    name: string;
    line?: string;
  }

  export interface ToolMenuGroup {
    /** Its name, for a screen reader: nothing on the screen says it. */
    label: string;
    items: readonly ToolMenuItem[];
    /** The value in force; none of the items' when none is. */
    on: string | null;
  }

  /**
   * How it shut. `chose` with a kind picked, `left` by Escape, Tab, or a press that is
   * none of its own; the focus has been seen to either way.
   */
  export type ToolMenuEnd = "chose" | "left";
</script>

<script lang="ts">
  import { onMount, tick, type Snippet } from "svelte";
  import { insideOverlay, isTextField } from "./shortcuts.ts";
  import { eventOrigin, rootOf } from "./shadowRoot.ts";
  import { giveKeysBack } from "./textEditor.ts";
  import { clampMenuPosition } from "./menu.ts";
  import { keepsMenu, keysAfter, menuKey, type KeyPlace, type OpenedBy } from "./toolMenu.ts";

  let {
    label,
    tool,
    letter,
    openedBy,
    place,
    big,
    rows,
    line,
    picture,
    mark,
    onRow,
    onLine,
    onEnd,
  }: {
    /** The tool's name: the menu is called after its button. */
    label: string;
    /** The tool it belongs to; its button carries the same in `data-kinds`. */
    tool: string;
    /** The tool's own letter: Shift with it changes the kind and leaves the menu up. */
    letter: string;
    openedBy: OpenedBy;
    place: "below" | "above";
    /** For a finger: every item 44 px high. */
    big: boolean;
    rows: ToolMenuGroup;
    line?: ToolMenuGroup;
    /** The small drawing before a row's words. */
    picture?: Snippet<[string]>;
    /** The small drawing before a word of the line. */
    mark?: Snippet<[string]>;
    onRow: (value: string) => void;
    onLine?: (value: string) => void;
    onEnd: (how: ToolMenuEnd) => void;
  } = $props();

  let menu: HTMLDivElement | undefined = $state();
  /** Where it stands, once it has been measured against the board's own box. */
  let left = $state(0);
  let width = $state<number | null>(null);
  let room = $state<number | null>(null);

  const lineItems = $derived(line?.items ?? []);
  const items = (): HTMLElement[] =>
    Array.from(menu?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
  const button = (): HTMLElement | null =>
    rootOf(menu).querySelector<HTMLElement>(`[data-kinds="${tool}"]`);

  /** Inside the board's window whatever the window: under its button, or over its bar. */
  function stand(): void {
    const from = button();
    const host = menu?.closest(".draw-chrome")?.getBoundingClientRect();
    if (!menu || !from || !host) return;
    const at = from.getBoundingClientRect();
    if (place === "above") {
      width = from.closest<HTMLElement>('[role="toolbar"]')?.offsetWidth ?? null;
      room = menu.getBoundingClientRect().bottom - host.top - 8;
      return;
    }
    const box = { width: menu.offsetWidth, height: menu.offsetHeight };
    const middle = at.left - host.left + at.width / 2;
    const spot = clampMenuPosition(middle - box.width / 2, 0, box, host, 8);
    const wrapper = menu.offsetParent?.getBoundingClientRect() ?? at;
    left = spot.left + host.left - wrapper.left;
    room = host.bottom - menu.getBoundingClientRect().top - 8;
  }

  function focusOn(item: number): void {
    items()[item]?.focus();
  }

  const inForce = (): number =>
    Math.max(
      rows.items.findIndex((item) => item.value === rows.on),
      0,
    );

  onMount(() => {
    stand();
    if (openedBy === "keys") focusOn(inForce());
  });

  // A key on the button of a menu the pointer opened steps into it.
  $effect(() => {
    if (openedBy === "keys" && menu && !menu.contains(focused())) focusOn(inForce());
  });

  const focused = (): Element | null => rootOf(menu).activeElement;

  /**
   * Shut. The focus goes where `keysAfter` says when the menu was left with a key or a
   * choice; for a press elsewhere it is let be, unless it would go down with the menu.
   */
  function end(how: ToolMenuEnd, sendFocus = true): void {
    const root = rootOf(menu);
    const inside = menu?.contains(root.activeElement) === true;
    if (sendFocus && keysAfter(openedBy, how === "chose") === "button") button()?.focus();
    else if (sendFocus || inside) giveKeysBack(root);
    onEnd(how);
  }

  /** A press of the pointer on an item: a kind shuts the menu, a size does not. */
  function press(item: number): void {
    const kind = rows.items[item];
    if (kind) {
      onRow(kind.value);
      end("chose");
      return;
    }
    const size = lineItems[item - rows.items.length];
    if (size) onLine?.(size.value);
  }

  function choose(item: number, shut: boolean): void {
    const kind = rows.items[item];
    const size = lineItems[item - rows.items.length];
    if (kind) onRow(kind.value);
    else if (size) onLine?.(size.value);
    if (shut) end("chose");
  }

  function placeOf(target: EventTarget | null): KeyPlace {
    const node = target as HTMLElement | null;
    if (menu?.contains(node)) return "menu";
    if (node && button()?.contains(node)) return "button";
    // The panel's board tab is a dialog too, but one that lies beside the board and not over
    // it: with the keys in there, Escape is still this menu's first.
    if (insideOverlay(node) && !node?.closest('[aria-modal="false"]')) return "overlay";
    return isTextField(node) ? "field" : "board";
  }

  /** Whether a key is this board's: pressed in it, or with nothing on the page focused. */
  function ours(target: EventTarget | null): boolean {
    const node = target as Node | null;
    return node === document.body || menu?.closest(".draw-chrome")?.contains(node) === true;
  }

  function onKeydown(event: KeyboardEvent): void {
    const target = eventOrigin(event);
    if (!menu || !ours(target)) return;
    const where = placeOf(target);
    if (where === "board" && keepsMenu(event, letter)) return;
    const act = menuKey(event, {
      place: where,
      rows: rows.items.map((item) => item.name),
      line: lineItems.map((item) => item.name),
      at: items().indexOf(target as HTMLElement),
      rowOn: rows.items.findIndex((item) => item.value === rows.on),
      lineOn: lineOn(),
    });
    if (!act) return;
    if (act.do === "pass") {
      end("left", where === "menu");
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (act.do === "focus") focusOn(act.item);
    else if (act.do === "shut") end("left");
    else if (act.do === "choose") choose(act.item, act.shut);
  }

  function lineOn(): number {
    const at = lineItems.findIndex((item) => item.value === line?.on);
    return at < 0 ? -1 : rows.items.length + at;
  }

  /** Space chose on its way down; a browser that clicks on its way up must not choose twice. */
  function onKeyup(event: KeyboardEvent): void {
    if (event.key === " " && placeOf(eventOrigin(event)) === "menu") event.preventDefault();
  }

  /**
   * A press anywhere else shuts it and is not taken: it reaches what is under it, so the
   * first press on the board already rubs out. Its button shuts it by itself.
   */
  function onPointerdown(event: PointerEvent): void {
    const node = eventOrigin(event) as Node | null;
    if (menu?.contains(node) || button()?.contains(node)) return;
    end("left", false);
  }

  async function onResize(): Promise<void> {
    await tick();
    stand();
  }
</script>

<svelte:window
  onkeydowncapture={onKeydown}
  onkeyupcapture={onKeyup}
  onpointerdown={onPointerdown}
  onresize={() => void onResize()}
/>

{#snippet choice(
  item: ToolMenuItem,
  number: number,
  on: boolean,
  drawing: Snippet<[string]> | undefined,
)}
  <button
    type="button"
    role="menuitemradio"
    aria-checked={on}
    tabindex="-1"
    onmousedown={(event) => event.preventDefault()}
    onclick={() => press(number)}
  >
    {@render drawing?.(item.value)}
    <span class="words">
      <span class="name">{item.name}</span>
      {#if item.line}<span class="line">{item.line}</span>{/if}
    </span>
  </button>
{/snippet}

<div
  bind:this={menu}
  class="tool-menu draw-panel"
  class:above={place === "above"}
  class:big
  role="menu"
  aria-label={label}
  tabindex="-1"
  style:left={place === "below" ? `${left}px` : undefined}
  style:width={width === null ? undefined : `${width}px`}
  style:max-height={room === null ? undefined : `${room}px`}
>
  <div class="rows" role="group" aria-label={rows.label}>
    {#each rows.items as item, index (item.value)}
      {@render choice(item, index, item.value === rows.on, picture)}
    {/each}
  </div>
  {#if line}
    <div class="across" role="group" aria-label={line.label}>
      {#each line.items as item, index (item.value)}
        {@render choice(item, rows.items.length + index, item.value === line.on, mark)}
      {/each}
    </div>
  {/if}
</div>

<style>
  /*
    A sheet of the chrome (`draw-chrome.css` › `.draw-panel`, which gives it its ground, its
    edge and its shadow), and a menu of the family the main menu is the head of: its
    corners, its rows' corners, its ground under the pointer and its chosen one.
  */
  .tool-menu {
    position: absolute;
    /* Clear of the bar it hangs from: the bar's own padding, and a little air. */
    top: calc(100% + 11px);
    z-index: 30;
    width: 292px;
    padding: 6px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    border-radius: var(--r-lg);
  }

  .tool-menu.above {
    position: relative;
    top: auto;
    max-width: 100%;
  }

  .rows {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .across {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 4px;
    margin: 6px 4px 0;
    padding: 6px 0 0;
    border-top: 1px solid var(--line);
  }

  /* A row of two lines, a name and how: taller than a row of one, which is 32px. */
  button {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 40px;
    padding: 2px 8px;
    border-radius: var(--r-sm);
    color: var(--ink);
    text-align: left;
  }

  /* One of a few, side by side: quiet buttons on a sunk ground. */
  .across button {
    justify-content: center;
    gap: 6px;
    min-height: 34px;
    padding: 0;
    border: 1px solid transparent;
    background: var(--track);
    font-size: 12px;
  }

  .big button {
    min-height: 44px;
  }

  button:hover,
  button:global([data-under]) {
    background: var(--bg-hover);
  }

  button[aria-checked="true"] {
    color: var(--accent-text);
    background: var(--accent-subtle);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .across button[aria-checked="true"] {
    border-color: var(--accent);
    box-shadow: none;
  }

  /* Inside: the menu scrolls, and would cut a ring off at its edge. */
  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }

  .words {
    display: block;
    min-width: 0;
    line-height: 1.25;
  }

  .name {
    display: block;
    font-size: 13px;
    font-weight: 600;
  }

  .across .name {
    font-size: 12px;
    font-weight: 500;
  }

  .across [aria-checked="true"] .name {
    font-weight: 600;
  }

  .line {
    display: block;
    font-size: 12px;
    color: var(--muted);
  }
</style>
