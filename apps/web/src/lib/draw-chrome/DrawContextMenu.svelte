<script lang="ts">
  import { filmControls } from "./filmUi.ts";
  import { clipName } from "./films.ts";
  import { FILMS_WORDS as fw } from "./filmsWords.ts";
  const ui = filmControls();
  import { onMount, tick } from "svelte";
  import type { Arrowhead } from "@osionos/draw-engine/types";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import {
    MENU_PADDING,
    SCENES_LABEL,
    WRAP_FRAME_LABEL,
    clampMenuPosition,
    vectorizeAction,
    type MenuElementInfo,
  } from "./menu.ts";
  import { shapesToClipboard } from "./clipboard.ts";
  import { BACK_WORDS } from "./backWords.ts";
  import { KEY_WORDS } from "./keyWords.ts";
  import { chordCaps } from "./mainMenu.ts";
  import { shortcutFor } from "./shortcutRegistry.ts";
  import { shortcutLabel, zOrderShortcut } from "./shortcuts.ts";
  import { takeFocus } from "./focusHandback.ts";
  import DrawMenuExtremity from "./DrawMenuExtremity.svelte";
  import { TRACE_WORDS } from "./traceWords.ts";
  import { LIBRARY_WORDS } from "../library/words.ts";
  import type { ClipboardFormatName } from "@osionos/draw-engine/types";

  let {
    x,
    y,
    element,
    tracing = null,
    unlockAll = false,
    onPickArrowhead,
    onRun,
    onCopyStyles,
    onCopyToClipboard,
    onFit,
    onOpenBoard,
    onEditLink,
    onVectorize,
    onTrace,
    onUntrace,
    onDoneTracing,
    onTurnScene,
    sceneTurned = false,
    onAddToLibrary,
    onClose,
    phone = false,
  }: {
    x: number;
    y: number;
    element: MenuElementInfo | null;
    /** The tracing picture it was opened over, on the board's menu, and whether it is in
     *  hand: a picture no click selects has no menu of its own. */
    tracing?: { id: string; inHand: boolean } | null;
    /** The board menu offers "Unlock all": nothing selected and something locked. */
    unlockAll?: boolean;
    onPickArrowhead: (patch: { start?: Arrowhead; end?: Arrowhead }) => void;
    onRun: (action: (engine: DrawEngine, at: { x: number; y: number }) => void) => void;
    /** The keyboard's copy, so both say "Copied styles." (`actionStyles.ts@1118751f:73`). */
    onCopyStyles: () => void;
    /**
     * Copy to the clipboard as a picture. Which elements, at what size, under which MIME
     * type is the engine's answer (`clipboard.ts`); this only runs the browser's write and
     * says what happened.
     */
    onCopyToClipboard: (format: ClipboardFormatName) => void;
    onFit: () => void;
    /** Opens the panel's board tab: the scenes of this board. */
    onOpenBoard: () => void;
    onEditLink: (id: string) => void;
    onVectorize: (id: string) => void;
    /** Makes the picture a tracing picture of the scene it lies in. */
    onTrace: (id: string) => void;
    onUntrace: (id: string) => void;
    onDoneTracing: () => void;
    /** Turns the scene it was opened on over to what is said, or back. */
    onTurnScene: (id: string) => void;
    /** That scene is turned over already. */
    sceneTurned?: boolean;
    /** Keeps the selection in the library. Unset where the host keeps none: no such row. */
    onAddToLibrary?: (() => void) | undefined;
    onClose: () => void;
    /** Opened by a long press, where there are no keys to print and the bars are below. */
    phone?: boolean;
  } = $props();

  let menuEl: HTMLDivElement | undefined;
  let pos = $state({ left: 0, top: 0 });
  /** How tall it may be: past that it scrolls, and nothing of it is out of reach. */
  let room = $state<number | null>(null);

  /** The Vectorize row, from the declaration the palette reads too (`menu.ts`). */
  const vectorize = $derived(vectorizeAction(element));

  /**
   * An open menu takes the focus and hands it back when it closes — `takeFocus`, and why
   * that is two things and not one, in `focusHandback.ts`. Without the first, a right-click
   * leaves the pointer on the board and the board keeps the focus, so every key reaches
   * it: `R` changed the tool while the menu sat there offering Copy. Without the second,
   * the board is unreachable from the keyboard once the menu is gone, and the next key
   * draws nothing.
   */
  onMount(() => takeFocus(menuEl));

  $effect(() => {
    void x;
    void y;
    void tick().then(() => {
      const menu = menuEl;
      const host = menu?.offsetParent as HTMLElement | null;
      if (!menu || !host) return;
      // A phone's bars lie over the board's foot, and over a menu that went that far.
      const bars = phone ? host.querySelector(".mobile-dock") : null;
      const height = bars
        ? bars.getBoundingClientRect().top - host.getBoundingClientRect().top
        : host.clientHeight;
      room = height - 2 * MENU_PADDING;
      pos = clampMenuPosition(
        x,
        y,
        { width: menu.offsetWidth, height: Math.min(menu.offsetHeight, room) },
        { width: host.clientWidth, height },
      );
    });
  });
</script>

<!--
  A row's chord, each of its keys on a cap, as the main menu draws them (`mainMenu.ts` ›
  `chordCaps`). No white space between two, and nothing but `inline`: the line reads as it
  did before there were caps, and it is read off the row and pressed (`e2e/console.spec.ts`).
-->
{#snippet hint(keys: string)}
  {#if !phone}
    <!-- prettier-ignore -->
    <span class="hint">{#each chordCaps(keys) as chord, at (at)}{#if at > 0}<span class="or">{` ${KEY_WORDS.or} `}</span>{/if}{#each chord.keys as key, index (index)}{#if index > 0 && chord.plus}<span class="plus">+</span>{/if}<kbd>{key}</kbd>{/each}{/each}</span>
  {/if}
{/snippet}

<button
  type="button"
  class="away"
  aria-label="Close menu"
  onclick={onClose}
  oncontextmenu={(event) => {
    event.preventDefault();
    onClose();
  }}
></button>

<div
  bind:this={menuEl}
  class="draw-panel menu"
  class:phone
  role="menu"
  tabindex="-1"
  aria-label="Canvas menu"
  style:left={`${pos.left}px`}
  style:top={`${pos.top}px`}
  style:max-height={room === null ? undefined : `${room}px`}
  onkeydown={(event) => {
    if (event.key === "Escape") onClose();
  }}
>
  {#if element?.linear}
    <DrawMenuExtremity
      title="Start"
      active={element.linear.start}
      onSelect={(kind) => onPickArrowhead({ start: kind })}
    />
    <DrawMenuExtremity
      title="End"
      active={element.linear.end}
      onSelect={(kind) => onPickArrowhead({ end: kind })}
    />
    <div class="rule" aria-hidden="true"></div>
  {/if}

  {#if element?.embedId}
    {@const id = element.embedId}
    <button type="button" role="menuitem" onclick={() => onEditLink(id)}>
      <span>Edit link…</span>
    </button>
    <div class="rule" aria-hidden="true"></div>
  {/if}

  {#if element?.sceneId}
    {@const id = element.sceneId}
    <button type="button" role="menuitem" onclick={() => onTurnScene(id)}>
      <span>{sceneTurned ? BACK_WORDS.front : BACK_WORDS.back}</span>
      {@render hint(shortcutFor("video.turnScene"))}
    </button>
    <div class="rule" aria-hidden="true"></div>
  {/if}

  {#if element && ui?.meant.ids.length}
    {@const namedMeant = ui.names.filter((n): n is string => Boolean(n))}
    <button
      type="button"
      role="menuitem"
      onclick={(e) => {
        const at = e.currentTarget.getBoundingClientRect();
        onClose();
        ui.openMenu("put", at);
      }}
    >
      <span
        >{ui.meant.own
          ? fw.menu.put
          : ui.meant.ids.length === 1
            ? fw.menu.putIts
            : fw.menu.putTheirs}</span
      >
    </button>
    {#if namedMeant.length > 0}
      <button
        type="button"
        role="menuitem"
        onclick={() => {
          ui.put(null);
          onClose();
        }}
      >
        <span
          >{namedMeant.length === 1
            ? fw.put.out(clipName(namedMeant[0]!))
            : fw.put.outSeveral}</span
        >
      </button>
    {/if}
    <div class="rule" aria-hidden="true"></div>
  {/if}
  {#if vectorize}
    <button type="button" role="menuitem" onclick={() => onVectorize(vectorize.elementId)}>
      <span>{vectorize.label}</span>
    </button>
  {/if}
  {#if element?.traceId}
    {@const id = element.traceId}
    <button type="button" role="menuitem" onclick={() => onTrace(id)}>
      <span>{TRACE_WORDS.thisPicture}</span>
    </button>
    <div class="rule" aria-hidden="true"></div>
  {/if}

  {#if element}
    <button
      type="button"
      role="menuitem"
      onclick={() => onRun((engine) => engine.duplicateSelection())}
    >
      <span>Duplicate</span>{@render hint(shortcutLabel("CtrlOrCmd+D"))}
    </button>
    <button
      type="button"
      role="menuitem"
      onclick={() => onRun((engine) => shapesToClipboard(engine, "copy"))}
    >
      <span>Copy</span>{@render hint(shortcutLabel("CtrlOrCmd+C"))}
    </button>
    <div class="rule" aria-hidden="true"></div>
    <!-- The oracle's copy-as pair, in its place: `actionCopyAsPng` and `actionCopyAsSvg`
         arrive through the shared `options` array between the crop row and copy styles
         (`components/App.tsx@1118751f:13702, 13764`), so they sit here — after Copy, before
         Copy styles. The raster prints its chord and the vector does not, because
         `actionCopyAsSvg` declares no `keyTest` (`actionClipboard.tsx@1118751f:124-190`)
         while `actionCopyAsPng` does (`:250`). -->
    <button type="button" role="menuitem" onclick={() => onCopyToClipboard("png")}>
      <span>Copy to clipboard as PNG</span>{@render hint(shortcutLabel("Alt+Shift+C"))}
    </button>
    <button type="button" role="menuitem" onclick={() => onCopyToClipboard("svg")}>
      <span>Copy to clipboard as SVG</span>
    </button>
    <div class="rule" aria-hidden="true"></div>
    <!-- Excalidraw's copy/paste styles (`actions/actionStyles.ts@1118751f:51-236`). -->
    <button type="button" role="menuitem" onclick={onCopyStyles}>
      <span>Copy styles</span>{@render hint(shortcutLabel("CtrlOrCmd+Alt+C"))}
    </button>
    <button type="button" role="menuitem" onclick={() => onRun((engine) => engine.pasteStyles())}>
      <span>Paste styles</span>{@render hint(shortcutLabel("CtrlOrCmd+Alt+V"))}
    </button>
    <div class="rule" aria-hidden="true"></div>
    <button
      type="button"
      role="menuitem"
      onclick={() => onRun((engine) => engine.reorderSelection("front"))}
    >
      <span>Bring to front</span>{@render hint(zOrderShortcut("front"))}
    </button>
    <button
      type="button"
      role="menuitem"
      onclick={() => onRun((engine) => engine.reorderSelection("forward"))}
    >
      <span>Bring forward</span>{@render hint(zOrderShortcut("forward"))}
    </button>
    <button
      type="button"
      role="menuitem"
      onclick={() => onRun((engine) => engine.reorderSelection("backward"))}
    >
      <span>Send backward</span>{@render hint(zOrderShortcut("backward"))}
    </button>
    <button
      type="button"
      role="menuitem"
      onclick={() => onRun((engine) => engine.reorderSelection("back"))}
    >
      <span>Send to back</span>{@render hint(zOrderShortcut("back"))}
    </button>
    <div class="rule" aria-hidden="true"></div>
    <button
      type="button"
      role="menuitem"
      onclick={() => onRun((engine) => engine.flipSelection("horizontal"))}
    >
      <span>Flip horizontal</span>{@render hint(shortcutLabel("Shift+H"))}
    </button>
    <button
      type="button"
      role="menuitem"
      onclick={() => onRun((engine) => engine.flipSelection("vertical"))}
    >
      <span>Flip vertical</span>{@render hint(shortcutLabel("Shift+V"))}
    </button>
    {#if element.multi && !element.grouped}
      <button
        type="button"
        role="menuitem"
        onclick={() => onRun((engine) => engine.groupSelection())}
      >
        <span>Group</span>{@render hint(shortcutLabel("CtrlOrCmd+G"))}
      </button>
    {/if}
    {#if element.wrapFrame}
      <button
        type="button"
        role="menuitem"
        onclick={() => onRun((engine) => engine.wrapSelectionInFrame())}
      >
        <span>{WRAP_FRAME_LABEL}</span>
      </button>
    {/if}
    <!-- Between Group and Ungroup, as the oracle lists them (`App.tsx@1118751f:13775-13780`). -->
    {#if element.text.autoResize}
      <button
        type="button"
        role="menuitem"
        onclick={() => onRun((engine) => engine.setTextAutoResize(true))}
      >
        <span>Enable text auto-resizing</span>
      </button>
    {/if}
    {#if element.text.unbind}
      <button type="button" role="menuitem" onclick={() => onRun((engine) => engine.unbindText())}>
        <span>Unbind text</span>
      </button>
    {/if}
    {#if element.text.bind}
      <button type="button" role="menuitem" onclick={() => onRun((engine) => engine.bindText())}>
        <span>Bind text to the container</span>
      </button>
    {/if}
    {#if element.text.wrap}
      <button
        type="button"
        role="menuitem"
        onclick={() => onRun((engine) => engine.wrapTextInContainer())}
      >
        <span>Wrap text in a container</span>
      </button>
    {/if}
    {#if element.grouped}
      <button
        type="button"
        role="menuitem"
        onclick={() => onRun((engine) => engine.ungroupSelection())}
      >
        <span>Ungroup</span>{@render hint(shortcutLabel("CtrlOrCmd+Shift+G"))}
      </button>
    {/if}
    <!-- After the groups and before the lock (`App.tsx@1118751f:13778-13797`). -->
    {#if onAddToLibrary}
      <button type="button" role="menuitem" onclick={onAddToLibrary}>
        <span>{LIBRARY_WORDS.add}</span>
      </button>
    {/if}
    <button
      type="button"
      role="menuitem"
      onclick={() => onRun((engine) => engine.toggleLockSelection())}
    >
      <span>{element.locked ? "Unlock" : "Lock"}</span>
      {@render hint(shortcutLabel("CtrlOrCmd+Shift+L"))}
    </button>
    <div class="rule" aria-hidden="true"></div>
    <button
      type="button"
      class="danger"
      role="menuitem"
      onclick={() => onRun((engine) => engine.deleteSelection())}
    >
      <span>Delete</span>{@render hint("⌫")}
    </button>
  {:else}
    {#if tracing}
      {@const { id } = tracing}
      {#if tracing.inHand}
        <button type="button" role="menuitem" onclick={onDoneTracing}>
          <span>{TRACE_WORDS.done}</span>
        </button>
      {:else}
        <button
          type="button"
          role="menuitem"
          onclick={() => onRun((engine) => engine.adjustUnderlay(id))}
        >
          <span>{TRACE_WORDS.adjustThis}</span>
        </button>
      {/if}
      <button type="button" role="menuitem" onclick={() => onUntrace(id)}>
        <span>{TRACE_WORDS.ordinary}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onclick={() => onRun((engine) => engine.removeUnderlay(id))}
      >
        <span>{TRACE_WORDS.removeThis}</span>
      </button>
      <div class="rule" aria-hidden="true"></div>
    {/if}
    <button
      type="button"
      role="menuitem"
      onclick={() => onRun((engine, at) => engine.pasteJson(null, at))}
    >
      <span>Paste</span>{@render hint(shortcutLabel("CtrlOrCmd+V"))}
    </button>
    <!-- The oracle's canvas menu lists the same pair right here, after Paste and before
         Select all (`components/App.tsx@1118751f:13718-13722`) — and it is the branch that
         lists them **explicitly**, discarding the shared `options` array built at `:13702`.
         Both branches offer them; only this one ignores the array. With nothing selected
         these copy the whole scene, which is the oracle's `prepareElementsForExport` with
         nothing selected (`data/index.ts@1118751f:56-58`). -->
    <button type="button" role="menuitem" onclick={() => onCopyToClipboard("png")}>
      <span>Copy to clipboard as PNG</span>{@render hint(shortcutLabel("Alt+Shift+C"))}
    </button>
    <button type="button" role="menuitem" onclick={() => onCopyToClipboard("svg")}>
      <span>Copy to clipboard as SVG</span>
    </button>
    <button type="button" role="menuitem" onclick={() => onRun((engine) => engine.selectAll())}>
      <span>Select all</span>{@render hint(shortcutLabel("CtrlOrCmd+A"))}
    </button>
    <!-- Beside Select all, which passes locked elements by, as the oracle lists it
         (`App.tsx@1118751f:13724-13726`). -->
    {#if unlockAll}
      <button type="button" role="menuitem" onclick={() => onRun((engine) => engine.unlockAll())}>
        <span>Unlock all</span>
      </button>
    {/if}
    <button type="button" role="menuitem" onclick={onFit}>
      <span>Zoom to fit</span>{@render hint(shortcutLabel("Shift+1"))}
    </button>
    <!-- Ours: the board's own settings open from the board's own menu. The oracle's canvas
         menu ends at its view toggles (`App.tsx@1118751f:13727-13733`). -->
    <div class="rule"></div>
    <button type="button" role="menuitem" onclick={onOpenBoard}>
      <span>{SCENES_LABEL}</span>
    </button>
  {/if}
</div>

<style>
  .away {
    position: absolute;
    inset: 0;
    z-index: 4;
    cursor: default;
    background: transparent;
    border-radius: 0;
  }

  /*
    A sheet of the chrome (`draw-chrome.css` › `.draw-panel`), and a menu of the one family
    the main menu is the head of: the same row, the same corners, the same caps. As wide as
    its longest row — a name and its chord on one line — and never wider than the board.

    Over the bars, the header and the card with one's name (90), which lay on its last rows
    where it opened beside it: a row under a card is one nobody can press. A dialog (100)
    still goes over it.
  */
  .menu {
    --row: 32px;
    position: absolute;
    z-index: 92;
    width: max-content;
    min-width: 14rem;
    max-width: calc(100% - 8px);
    box-sizing: border-box;
    border-radius: var(--r-lg);
    padding: 6px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    color: var(--ink);
    font-size: 13px;
  }

  /* A finger's, where the board is a tablet's or is touched. */
  @media (pointer: coarse) {
    .menu {
      --row: 40px;
    }
  }

  /* A phone's rows: a thumb's, and read at arm's length. */
  .menu.phone {
    --row: 44px;
    font-size: 15px;
  }

  /* Focused only so that the menu has the keys: the ring is a row's, once one is reached. */
  .menu:focus {
    outline: none;
  }

  .menu > button {
    display: flex;
    height: var(--row);
    width: 100%;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    padding: 0 10px;
    font-size: inherit;
    text-align: left;
    white-space: nowrap;
    border-radius: var(--r-sm);
  }

  /* A name longer than the board is wide is cut short, and its chord is not. */
  .menu > button > span:first-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /*
    Under a pointer only. A finger has none, and the row it lifted from would stay lit: a
    menu opened by a long press opens under that finger, and a lit row reads as a chosen one.
  */
  @media (hover: hover) {
    .menu > button:hover {
      background: var(--bg-hover);
    }
  }

  .menu > button:focus-visible,
  .menu > button:active {
    background: var(--bg-hover);
  }

  /* Inside: the menu scrolls, and would cut a ring off at its edge. */
  .menu > button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }

  /* As the main menu's "Reset the canvas": the red mixed with the ink under the pointer,
     where the red alone is too light to read on a ground. */
  .danger {
    color: var(--danger);
  }

  @media (hover: hover) {
    .menu > button.danger:hover {
      color: color-mix(in srgb, var(--danger) 85%, var(--ink));
      background: color-mix(in srgb, var(--danger) 10%, transparent);
    }
  }

  .menu > button.danger:focus-visible,
  .menu > button.danger:active {
    color: color-mix(in srgb, var(--danger) 85%, var(--ink));
    background: color-mix(in srgb, var(--danger) 10%, transparent);
  }

  .hint {
    flex: none;
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    line-height: 18px;
  }

  .hint kbd {
    padding: 2px 5px;
    border: 1px solid var(--keycap-edge);
    border-radius: 5px;
    background: var(--keycap);
    font: inherit;
  }

  .hint kbd + kbd {
    margin-inline-start: 3px;
  }

  .hint .plus {
    margin: 0 2px;
  }

  .rule {
    height: 1px;
    margin: 4px 10px;
    background: var(--line);
  }
</style>
