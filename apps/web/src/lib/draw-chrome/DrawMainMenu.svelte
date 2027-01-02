<script lang="ts">
  import { filmControls } from "./filmUi.ts";
  import { FILMS_WORDS as fw } from "./filmsWords.ts";
  const ui = filmControls();
  import { onMount } from "svelte";
  import { BUILD, describeBuild } from "../build.ts";
  import { reportFromHere } from "./reportIssue.ts";
  import { getBoardHost } from "../board/host.ts";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import { downloadBlob } from "./download.ts";
  import { takeFocus } from "./focusHandback.ts";
  import { AI_CONNECT_LABEL } from "./aiConnect.ts";
  import { FIND_WORDS } from "./findWords.ts";
  import MainMenuIcon from "./MainMenuIcon.svelte";
  import { AI_LABEL, SCENES_LABEL } from "./menu.ts";
  import { colorSaid } from "./colorWords.ts";
  import { CANVAS_BACKGROUNDS, GRID_SIZES } from "./inspector.ts";
  import { openDrawing } from "./openFile.ts";
  import { KEY_WORDS } from "./keyWords.ts";
  import { MENU_WORDS, OPEN_FILE_TYPES, chordCaps, menuShortcuts } from "./mainMenu.ts";
  import type { FormFactor } from "./formFactor.ts";
  import type { GridPreference, ThemePreference } from "./theme.ts";
  import { eventOrigin, rootOf } from "./shadowRoot.ts";
  import { pressThatCloses } from "./closingPress.ts";
  import { TRACE_WORDS } from "./traceWords.ts";
  import { VIDEO_WORDS } from "../video/words.ts";
  import { REMOTE_WORDS } from "../remote/remoteSays.ts";

  /**
   * The main menu: a sheet hung under its button, with no backdrop behind it.
   *
   * What it replaced was a full-viewport backdrop with `backdrop-filter: blur(4px)`
   * behind a 280px side drawer. Blurring the whole viewport forces the compositor to
   * re-filter everything underneath on every frame it is open, over a canvas that is
   * already the expensive part of the page — which is why it felt slow — and a drawer
   * is the wrong shape for a menu hanging off a toolbar button. So the sheet is opaque
   * (`board.css` › `--chrome`): words are not read through a blur, and no frame pays for one.
   *
   * The oracle's are: a dropdown anchored under its trigger, which scrolls inside the
   * screen (`dropdownMenu/DropdownMenu.scss@1118751f:59-68`); what a row is called, the
   * order the rows come in, and no chord on a phone (`mainMenu.ts`). Their social links
   * are deliberately not here. The feature items are.
   *
   * Ours, by the owner's word, is how it looks. The oracle's menu is one list, and ours had
   * grown to seventeen rows of it with the settings stapled under them, taller than the
   * window. The rows stand in groups with a name each (`mainMenu.ts` › `MENU_WORDS`), in
   * two columns where the board is wide enough to be a tablet's or a desktop's and in one
   * on a phone; a chord is drawn as its keys; and the sheet is never longer than the room
   * between the header and the zoom bar. The order of the rows in the document is the
   * order it always was, which is the order the arrow keys walk and a screen reader reads.
   */
  let {
    engine,
    formFactor = "desktop",
    themePreference = "light",
    canvasBackground = null,
    grid,
    objectsSnap = false,
    dynamicSize = true,
    focusModeEnabled = true,
    onPickTheme,
    onPickCanvasBackground,
    onPickGrid,
    onToggleObjectsSnap,
    onToggleDynamicSize,
    onToggleFocusMode,
    onOpenExport,
    onOpenMermaid,
    onOpenAi,
    onOpenTemplates,
    onOpenVideo,
    onTraceOver,
    onOpenShare,
    onOpenAiConnect,
    onOpenPalette,
    onOpenShortcuts,
    onOpenPresent,
    onOpenRemote,
    phoneConnected = false,
    onOpenPath,
    onOpenClear,
    onClose,
  }: {
    engine: DrawEngine | null;
    /**
     * Which form factor the menu is drawn for. It decides the shortcuts: a phone shows
     * none of them, because there is no keyboard to press them on (`mainMenu.ts`).
     */
    formFactor?: FormFactor;
    themePreference: ThemePreference;
    canvasBackground: string | null;
    grid: GridPreference;
    objectsSnap?: boolean;
    dynamicSize?: boolean;
    focusModeEnabled?: boolean;
    onPickTheme: (preference: ThemePreference) => void;
    onPickCanvasBackground: (color: string) => void;
    onPickGrid: (patch: Partial<GridPreference>) => void;
    onToggleObjectsSnap: () => void;
    onToggleDynamicSize: () => void;
    onToggleFocusMode: () => void;
    onOpenExport: () => void;
    onOpenMermaid: () => void;
    /** "Draw with your AI…": the prompt to give an AI, and where its answer is pasted. */
    onOpenAi: () => void;
    onOpenTemplates: () => void;
    /** "New video…": a script made into scenes. */
    onOpenVideo: () => void;
    /** "Trace over a picture…": a picture to draw over, in the scene she draws in. */
    onTraceOver: () => void;
    /** Opens the Share dialog. Without it there is no "Live collaboration…" item. */
    onOpenShare?: (() => void) | undefined;
    /** Opens the dialog that connects the person's own AI. Without it there is no such item. */
    onOpenAiConnect?: (() => void) | undefined;
    /** "Find a command…", the only way to it where there is no keyboard. */
    onOpenPalette: () => void;
    onOpenShortcuts: () => void;
    onOpenPresent: () => void;
    /** "Present from your phone". Without it there is no such item (`remoteOffered`). */
    onOpenRemote?: (() => void) | undefined;
    /** A phone is still the remote, for the two minutes after a show: the row says so. */
    phoneConnected?: boolean;
    onOpenPath: () => void;
    /** "Reset the canvas": asks first, in the board's own dialog (`ConfirmDialog.svelte`). */
    onOpenClear: () => void;
    onClose: () => void;
  } = $props();

  /** Tells the board that a press on it also shut this (`closingPress.ts`). */
  const pressCloses = pressThatCloses();

  const { galleryHref } = getBoardHost();
  /** Worked out as the menu opens: the window may have been resized since the page loaded. */
  const reportHref = reportFromHere();

  let fileInput: HTMLInputElement;
  let root: HTMLDivElement | undefined;

  /**
   * Focus the menu when it opens, and hand focus back when it closes — `takeFocus`, and
   * why that is two things and not one, in `focusHandback.ts`.
   *
   * Without the first, the arrow keys do nothing: the keydown handler lives on the menu,
   * and with focus still on the page body the event never reaches it — so the menu reads
   * as keyboard-navigable and is not. Without the second, dismissing leaves focus
   * nowhere, and the next Tab restarts from the top of the document.
   *
   * Where it goes is where it came from: the trigger button, for whoever opened the menu
   * from the keyboard, as the oracle's dialog hands it back to the element it captured on
   * mount (`Dialog.tsx@1118751f:52`, `:99-104`); and the board, for whoever pressed that
   * button with the mouse while the keys were the board's (`keysHome.ts` › `goesHome`).
   */
  onMount(() => takeFocus(root));

  /** Runs an action and dismisses, which is what selecting a menu item means. */
  function pick(run: () => void): void {
    run();
    onClose();
  }

  export function openFile(): void {
    fileInput?.click();
  }

  /**
   * Open whatever was picked, and say so if it was not a drawing.
   *
   * The bytes go to the engine and the engine decides: a saved `.png` or `.svg` carries its
   * scene inside it (`export/roundtrip.rs`), a `.osidraw` is the text door, and this file
   * only holds the picker and the two sentences. Everything else — the container, the
   * chunk's key, what a corrupt one means — is Rust's (BUNNY.md §2). The alert is
   * unchanged in wording and now also covers a picture with no scene in it, which is the
   * case that matters: a round trip that "worked" by yielding nothing would look exactly
   * like a fresh board.
   */
  async function onFileSelected(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !engine) return;
    const nonce = (): number => Math.floor(Math.random() * 0x7fffffff);
    const outcome = await openDrawing(file, engine, Date.now(), nonce);
    if (outcome === "not-a-drawing") {
      alert("Could not load that file — it is not a drawing this app understands.");
      return;
    }
    onClose();
  }

  function saveToDisk(): void {
    if (!engine) return;
    downloadBlob("drawing.osidraw", new Blob([engine.exportJson()], { type: "application/json" }));
  }

  /**
   * Arrow-key navigation between the rows.
   *
   * A `role="menu"` that can only be used with a pointer is a menu in name only, and it
   * is the part most often left out.
   */
  function onKeyDown(event: KeyboardEvent): void {
    const items = [...(root?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];
    if (items.length === 0) return;
    const at = items.indexOf(rootOf(root).activeElement as HTMLElement);

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next =
        at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length;
      items[next]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  const THEMES: Array<{ value: ThemePreference; icon: "sun" | "moon" | "system"; label: string }> =
    [
      { value: "light", icon: "sun", label: "Light" },
      { value: "dark", icon: "moon", label: "Dark" },
      { value: "system", icon: "system", label: "System" },
    ];

  /**
   * The shortcuts the rows show.
   *
   * None of them on a phone: there is no keyboard there, and the chord would be noise
   * where the row's name should be (`mainMenu.ts`, the oracle's own rule).
   */
  const shortcuts = $derived(menuShortcuts(formFactor));

  const words = MENU_WORDS;
</script>

<!--
  A chord, each of its keys on a cap. No white space between them, so that the line reads
  as it did before there were caps (`Ctrl+Shift+E`, `⌘⇧E`): it is read off the row and
  pressed (`e2e/keysMenus.spec.ts`, `e2e/shortcuts.spec.ts`). The caps are `inline`, not
  boxes of their own, for the same reason — a row's name is "Open Ctrl+O" to a screen
  reader, and a box between two keys would be a pause in the middle of it.
-->
{#snippet keys(line: string | undefined)}
  {#if line}
    <!-- prettier-ignore -->
    <span class="dropdown-menu-item__shortcut">{#each chordCaps(line) as chord, at (at)}{#if at > 0}<span class="or">{` ${KEY_WORDS.or} `}</span>{/if}{#each chord.keys as key, index (index)}{#if index > 0 && chord.plus}<span class="plus">+</span>{/if}<kbd>{key}</kbd>{/each}{/each}</span>
  {/if}
{/snippet}

<svelte:window
  onpointerdown={(event) => {
    // Dismiss on a click outside. No backdrop element: one would either swallow the
    // click that should have landed on the canvas, or need a blur to look deliberate.
    if (root && !root.contains(eventOrigin(event) as Node)) {
      pressCloses(true);
      onClose();
    }
  }}
/>

<input
  type="file"
  accept={OPEN_FILE_TYPES}
  bind:this={fileInput}
  hidden
  onchange={onFileSelected}
/>

<div
  class="dropdown-menu main-menu"
  class:phone={formFactor === "phone"}
  class:finger={formFactor !== "desktop"}
  bind:this={root}
  role="menu"
  aria-orientation="vertical"
  aria-label="Main menu"
  tabindex="-1"
  onkeydown={onKeyDown}
>
  <div class="dropdown-menu-container">
    <div class="menu-col">
      <div class="menu-group" role="group" aria-label={words.groups.file}>
        <div class="menu-h" aria-hidden="true">{words.groups.file}</div>

        <!-- An anchor, not a button: it is navigation, so middle-click and open-in-new-tab work.
             The board saves what is pending on the way out (`beforeNavigate`). A host with no
             gallery (`mountBoard`) has no such item. The href is spread in, already resolved by
             the route (`resolve("/gallery")`), which no-navigation-without-resolve cannot see
             through the board's context. -->
        {#if galleryHref !== undefined}
          <a role="menuitem" class="dropdown-menu-item" {...{ href: galleryHref }}>
            <MainMenuIcon name="gallery" />
            <span class="dropdown-menu-item__text">My drawings</span>
          </a>
        {/if}

        <button type="button" role="menuitem" class="dropdown-menu-item" onclick={openFile}>
          <MainMenuIcon name="folder" />
          <span class="dropdown-menu-item__text">Open</span>
          {@render keys(shortcuts.open)}
        </button>

        <button
          type="button"
          role="menuitem"
          class="dropdown-menu-item"
          onclick={() => pick(onOpenTemplates)}
        >
          <MainMenuIcon name="template" />
          <span class="dropdown-menu-item__text">Templates…</span>
        </button>

        <button
          type="button"
          role="menuitem"
          class="dropdown-menu-item"
          onclick={() => pick(saveToDisk)}
        >
          <MainMenuIcon name="disk" />
          <span class="dropdown-menu-item__text">Save to disk</span>
          {@render keys(shortcuts.save)}
        </button>

        <button
          type="button"
          role="menuitem"
          class="dropdown-menu-item"
          onclick={() => pick(onOpenExport)}
        >
          <MainMenuIcon name="image" />
          <span class="dropdown-menu-item__text">Export image…</span>
          {@render keys(shortcuts.export)}
        </button>
      </div>

      <div class="dropdown-menu-separator" role="separator"></div>

      <div class="menu-group" role="group" aria-label={words.groups.create}>
        <div class="menu-h" aria-hidden="true">{words.groups.create}</div>

        <button
          type="button"
          role="menuitem"
          class="dropdown-menu-item"
          onclick={() => pick(onOpenMermaid)}
        >
          <MainMenuIcon name="diagram" />
          <span class="dropdown-menu-item__text">Mermaid to diagram…</span>
        </button>

        <button
          type="button"
          role="menuitem"
          class="dropdown-menu-item"
          onclick={() => pick(onOpenAi)}
        >
          <MainMenuIcon name="spark" />
          <span class="dropdown-menu-item__text">{AI_LABEL}</span>
        </button>

        {#if onOpenAiConnect}
          {@const openAiConnect = onOpenAiConnect}
          <button
            type="button"
            role="menuitem"
            class="dropdown-menu-item"
            onclick={() => pick(openAiConnect)}
          >
            <MainMenuIcon name="plug" />
            <span class="dropdown-menu-item__text">{AI_CONNECT_LABEL}…</span>
          </button>
        {/if}

        <button
          type="button"
          role="menuitem"
          class="dropdown-menu-item"
          onclick={() => pick(onOpenVideo)}
        >
          <MainMenuIcon name="film" />
          <span class="dropdown-menu-item__text">{VIDEO_WORDS.newVideo.menu}</span>
        </button>

        <button
          type="button"
          role="menuitem"
          class="dropdown-menu-item"
          onclick={() => pick(onTraceOver)}
        >
          <MainMenuIcon name="trace" />
          <span class="dropdown-menu-item__text">{TRACE_WORDS.choose}</span>
        </button>
      </div>

      <div class="dropdown-menu-separator" role="separator"></div>

      <div class="menu-group" role="group" aria-label={words.groups.together}>
        <div class="menu-h" aria-hidden="true">{words.groups.together}</div>

        {#if onOpenShare}
          {@const openShare = onOpenShare}
          <button
            type="button"
            role="menuitem"
            class="dropdown-menu-item"
            onclick={() => pick(openShare)}
          >
            <MainMenuIcon name="collab" />
            <span class="dropdown-menu-item__text">Live collaboration…</span>
          </button>
        {/if}

        <button
          type="button"
          role="menuitem"
          class="dropdown-menu-item"
          onclick={() => pick(onOpenPresent)}
        >
          <MainMenuIcon name="play" />
          <span class="dropdown-menu-item__text"
            >{ui?.chip ? fw.present(ui.chip.name ?? fw.rest) : "Present"}</span
          >
          {@render keys(shortcuts.present)}
        </button>

        {#if onOpenRemote}
          {@const openRemote = onOpenRemote}
          <button
            type="button"
            role="menuitem"
            class="dropdown-menu-item"
            onclick={() => pick(openRemote)}
          >
            <MainMenuIcon name="phone" />
            <span class="dropdown-menu-item__text">
              {phoneConnected ? REMOTE_WORDS.still : REMOTE_WORDS.open}
            </span>
          </button>
        {/if}

        <button
          type="button"
          role="menuitem"
          class="dropdown-menu-item"
          onclick={() => pick(onOpenPath)}
        >
          <MainMenuIcon name="route" />
          <span class="dropdown-menu-item__text">{SCENES_LABEL}</span>
        </button>
      </div>
    </div>

    <div class="menu-col">
      <!-- Between the two columns where they are one: on a phone. -->
      <div class="dropdown-menu-separator between" role="separator"></div>

      <div class="menu-group" role="group" aria-label={words.groups.help}>
        <div class="menu-h" aria-hidden="true">{words.groups.help}</div>

        <button
          type="button"
          role="menuitem"
          class="dropdown-menu-item"
          onclick={() => pick(onOpenPalette)}
        >
          <MainMenuIcon name="find" />
          <span class="dropdown-menu-item__text">{FIND_WORDS.open}</span>
          {@render keys(shortcuts.find)}
        </button>

        <button
          type="button"
          role="menuitem"
          class="dropdown-menu-item"
          onclick={() => pick(onOpenShortcuts)}
        >
          <MainMenuIcon name="keyboard" />
          <span class="dropdown-menu-item__text">Keyboard shortcuts</span>
          {@render keys(shortcuts.help)}
        </button>

        <!-- The bug form, with this build and this browser filled in (`reportIssue.ts`). Spread:
             an address outside the app, which no-navigation-without-resolve cannot tell from a
             route without resolve(). -->
        <a
          role="menuitem"
          class="dropdown-menu-item"
          {...{ href: reportHref }}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MainMenuIcon name="report" />
          <span class="dropdown-menu-item__text">Report an issue</span>
        </a>
      </div>

      <div class="dropdown-menu-separator" role="separator"></div>

      <!-- Alone between two lines, and in the colour of what cannot be taken back lightly:
           it asks first (`ConfirmDialog.svelte`), and says what it is by itself. -->
      <div class="menu-group">
        <button
          type="button"
          role="menuitem"
          class="dropdown-menu-item danger"
          onclick={() => pick(onOpenClear)}
        >
          <MainMenuIcon name="trash" />
          <span class="dropdown-menu-item__text">Reset the canvas</span>
        </button>
      </div>

      <div class="dropdown-menu-separator" role="separator"></div>

      <!-- What is set, and not done: none of these is a row of the menu, so the arrow keys
           pass them by and Tab goes to them. -->
      <div class="menu-group" role="group" aria-label={words.groups.preferences}>
        <div class="menu-h" aria-hidden="true">{words.groups.preferences}</div>

        <div class="dropdown-menu-item-bare">
          <span class="dropdown-menu-item__text">Theme</span>
          <div class="RadioGroup" role="radiogroup" aria-label="Theme">
            {#each THEMES as choice (choice.value)}
              <button
                type="button"
                role="radio"
                class="RadioGroup__choice"
                class:active={themePreference === choice.value}
                aria-checked={themePreference === choice.value}
                aria-label={choice.label}
                title={choice.label}
                onclick={() => onPickTheme(choice.value)}
              >
                <MainMenuIcon name={choice.icon} />
              </button>
            {/each}
          </div>
        </div>

        <div class="dropdown-menu-item-bare">
          <span class="dropdown-menu-item__text">Snap to objects</span>
          {@render keys(shortcuts.snap)}
          <button
            type="button"
            role="switch"
            class="switch"
            class:on={objectsSnap}
            aria-checked={objectsSnap}
            aria-label="Snap to objects"
            onclick={onToggleObjectsSnap}
          >
            <span class="knob"></span>
          </button>
        </div>

        <div class="dropdown-menu-item-bare">
          <span class="dropdown-menu-item__text">Focus while typing</span>
          <button
            type="button"
            role="switch"
            class="switch"
            class:on={focusModeEnabled}
            aria-checked={focusModeEnabled}
            aria-label="Focus while typing"
            onclick={onToggleFocusMode}
          >
            <span class="knob"></span>
          </button>
        </div>

        <div class="dropdown-menu-item-bare">
          <span class="dropdown-menu-item__text">Dynamic size</span>
          <button
            type="button"
            role="switch"
            class="switch"
            class:on={dynamicSize}
            aria-checked={dynamicSize}
            aria-label="Dynamic size"
            onclick={onToggleDynamicSize}
          >
            <span class="knob"></span>
          </button>
        </div>

        <div class="dropdown-menu-item-bare">
          <span class="dropdown-menu-item__text">Show grid</span>
          <button
            type="button"
            role="switch"
            class="switch"
            class:on={grid.enabled}
            aria-checked={grid.enabled}
            aria-label="Show grid"
            onclick={() => onPickGrid({ enabled: !grid.enabled })}
          >
            <span class="knob"></span>
          </button>
        </div>

        {#if grid.enabled}
          <div class="dropdown-menu-item-bare">
            <span class="dropdown-menu-item__text">Snap to grid</span>
            <button
              type="button"
              role="switch"
              class="switch"
              class:on={grid.snap}
              aria-checked={grid.snap}
              aria-label="Snap to grid"
              onclick={() => onPickGrid({ snap: !grid.snap })}
            >
              <span class="knob"></span>
            </button>
          </div>

          <div class="dropdown-menu-item-bare sizes">
            <span class="dropdown-menu-item__text">Grid size</span>
            <div class="RadioGroup" role="radiogroup" aria-label="Grid size">
              {#each GRID_SIZES as option (option.value)}
                <button
                  type="button"
                  role="radio"
                  class="RadioGroup__choice text"
                  class:active={grid.size === option.value}
                  aria-checked={grid.size === option.value}
                  aria-label={`Grid size ${option.label}`}
                  onclick={() => onPickGrid({ size: option.value })}
                >
                  {option.label}
                </button>
              {/each}
            </div>
          </div>
        {/if}

        <div class="dropdown-menu-item-bare paper">
          <span class="dropdown-menu-item__text">Canvas background</span>
          <div class="swatches" role="radiogroup" aria-label="Canvas background">
            {#each CANVAS_BACKGROUNDS as color (color)}
              <button
                type="button"
                role="radio"
                class="swatch"
                class:active={canvasBackground === color}
                aria-checked={canvasBackground === color}
                aria-label={colorSaid(color)}
                title={color}
                style:--swatch-color={color}
                onclick={() => onPickCanvasBackground(color)}
              ></button>
            {/each}
          </div>
        </div>
      </div>

      <!-- Whose menu this is, and which build of it. Without the second, a stack left running
           while commits landed looks exactly like a fix that did not work. `make stale`
           compares it with the checkout, and the bug form sends it (`reportIssue.ts`). -->
      <div class="foot">
        <span class="brand">Hydrawn</span>
        <span class="build-stamp" data-testid="build-stamp">{describeBuild(BUILD)}</span>
      </div>
    </div>
  </div>
</div>

<style>
  /*
    Anchored under the trigger, the way Excalidraw's popper places it. The sizes of a row
    and of what is set in one are said once here, for a pointer, and again below for a
    finger: every rule under this one reads them.
  */
  .dropdown-menu {
    --row: 32px;
    /* One of a few, in its track. */
    --choice: 24px;
    --choice-width: 32px;
    /* How far past its own edge a switch answers, over and under it. */
    --reach: 0px;
    /* A colour of the paper, the room between two, and how far past its edge one answers. */
    --dot: 20px;
    --dot-gap: 6px;
    --dot-reach: 0px;
    position: absolute;
    top: 100%;
    left: 0;
    margin-top: 8px;
    width: max-content;
    z-index: 110;
    color: var(--ink);
    font-size: 13px;
    line-height: 1.2;
  }

  /* Focused only so that the menu has the keys: the ring is a row's, once one is reached. */
  .dropdown-menu:focus {
    outline: none;
  }

  /* A finger's: 40px at the least wherever it lands, and 44px for a row on a phone. */
  .dropdown-menu.finger {
    --row: 40px;
    --choice: 40px;
    --choice-width: 44px;
    --reach: 10px;
    --dot: 28px;
    --dot-gap: 14px;
    --dot-reach: 7px;
  }

  /*
    On a phone the card with one's name stands under the header at the far side: the sheet
    is 126px narrower than the screen, which clears a card of the usual length. Where a card
    reaches it all the same, the open sheet is over the card (`draw-chrome.css` ›
    `.draw-header:has(.main-menu)`).
  */
  .dropdown-menu.phone {
    --row: 44px;
    --reach: 12px;
    --menu-icon: 18px;
    width: clamp(232px, calc(100vw - 126px), 280px);
    font-size: 15px;
  }

  /* A touch screen the board takes for a desktop: a wide tablet, a laptop that is touched. */
  @media (pointer: coarse) {
    .dropdown-menu {
      --row: 40px;
      --choice: 40px;
      --choice-width: 44px;
      --reach: 10px;
      --dot: 28px;
      --dot-gap: 14px;
      --dot-reach: 7px;
    }

    .dropdown-menu.phone {
      --row: 44px;
      --reach: 12px;
    }
  }

  /*
    The sheet. Opaque, with the edge, the lit lip and the shadow of every sheet of the
    chrome (`draw-chrome.css` › `.draw-panel`, whose class it does not take: a few rules of
    the board read that class as "the style panel").

    Two columns, each as wide as its longest row and never narrower than its least. They
    give way by what is between the two when a scroll bar takes room of its own.
  */
  .dropdown-menu-container {
    display: grid;
    grid-template-columns: minmax(232px, max-content) minmax(256px, max-content);
    box-sizing: border-box;
    padding: 6px;
    background: var(--chrome);
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-lg);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--glass-shadow-float);
    /*
      The menu scrolls inside itself rather than running past the screen: the oracle's own
      rule (`DropdownMenu.scss@1118751f:59-68`, `overflow-y: auto` and a `max-height`).
      Here it ends over the zoom bar as well: 66px from the top of the board to the sheet
      (the header's 14 and 44, and 8 of air), and as much again for the zoom bar under it,
      which stands on the timeline when that is open (`--chrome-bottom`).
      `dvh`, not `vh`: `100vh` is the page with the browser's bars hidden, and on a phone
      the bottom of that page is under them (`e2e/public/phoneViewport.spec.ts`).
      Caveat: `dvh` is the window's. On a board mounted in part of a page (`mountBoard`)
      the sheet may be longer than the board, as it always could.
    */
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    max-height: calc(100dvh - 132px - var(--chrome-bottom, 0px));
  }

  /*
    One column on a phone, as wide as the menu, from under the header to the screen's foot:
    over the dock, which the header is above (`DrawHeader.svelte` › `z-index`).
  */
  .phone .dropdown-menu-container {
    grid-template-columns: minmax(0, 1fr);
    max-height: calc(
      100dvh - 52px - max(8px, env(safe-area-inset-top)) - max(8px, env(safe-area-inset-bottom))
    );
  }

  .menu-col {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .menu-col + .menu-col {
    margin-inline-start: 6px;
    padding-inline-start: 6px;
    border-inline-start: 1px solid var(--line);
  }

  .phone .menu-col + .menu-col {
    margin-inline-start: 0;
    padding-inline-start: 0;
    border-inline-start: none;
  }

  /* The name of a group: small, quiet, and no row — nothing stops on it. */
  .menu-h {
    display: flex;
    align-items: center;
    height: 24px;
    padding: 0 8px;
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
    white-space: nowrap;
  }

  .phone .menu-h {
    height: 28px;
    font-size: 13px;
  }

  .dropdown-menu-separator {
    flex: none;
    height: 1px;
    margin: 6px 8px;
    background: var(--line);
  }

  .dropdown-menu-separator.between {
    display: none;
  }

  .phone .dropdown-menu-separator.between {
    display: block;
  }

  .dropdown-menu-item,
  .dropdown-menu-item-bare {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: var(--row);
    box-sizing: border-box;
    padding: 0 8px;
    font-size: inherit;
    font-weight: 400;
  }

  .dropdown-menu-item {
    gap: 10px;
    height: var(--row);
    border-radius: var(--r-sm);
    color: var(--ink);
    cursor: pointer;
    text-align: left;
    text-decoration: none;
  }

  /* Under a pointer only: a finger has none, and the row it lifted from would stay lit. */
  @media (hover: hover) {
    .dropdown-menu-item:hover {
      background: var(--bg-hover);
    }
  }

  .dropdown-menu-item:focus-visible,
  .dropdown-menu-item:active {
    background: var(--bg-hover);
  }

  /* Inside: the menu scrolls, and would cut a ring off at its edge. */
  .dropdown-menu-item:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }

  /*
    What cannot be taken back lightly. Under the pointer its red is mixed with the ink, on
    a ground of its own red thinned: the red alone is 4.5 to 1 on the sheet and no more,
    and less than that on any ground that is darker.
  */
  .dropdown-menu-item.danger {
    color: var(--danger);
  }

  @media (hover: hover) {
    .dropdown-menu-item.danger:hover {
      color: color-mix(in srgb, var(--danger) 85%, var(--ink));
      background: color-mix(in srgb, var(--danger) 10%, transparent);
    }
  }

  .dropdown-menu-item.danger:focus-visible,
  .dropdown-menu-item.danger:active {
    color: color-mix(in srgb, var(--danger) 85%, var(--ink));
    background: color-mix(in srgb, var(--danger) 10%, transparent);
  }

  .dropdown-menu-item__text {
    flex: 1 1 auto;
    min-width: 0;
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
  }

  /*
    A chord, at the row's far edge. `inline` all the way down — see the snippet — so a cap
    is padding, an edge and a ground round a letter, and takes no room of the line's height.
  */
  .dropdown-menu-item__shortcut {
    flex: none;
    margin-inline-start: auto;
    padding-inline-start: 12px;
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    line-height: 18px;
    white-space: nowrap;
  }

  .dropdown-menu-item__shortcut kbd {
    padding: 2px 5px;
    border: 1px solid var(--keycap-edge);
    border-radius: 5px;
    background: var(--keycap);
    font: inherit;
  }

  .dropdown-menu-item__shortcut kbd + kbd {
    margin-inline-start: 3px;
  }

  .dropdown-menu-item__shortcut .plus {
    margin: 0 2px;
  }

  /* What is set: its name, the chord that flips it if it has one, and the control at the
     far edge. No ground under the pointer: the row does nothing, the control does. */
  .dropdown-menu-item-bare {
    gap: 8px;
  }

  .dropdown-menu-item-bare .dropdown-menu-item__text {
    flex: 0 1 auto;
  }

  .dropdown-menu-item-bare .dropdown-menu-item__shortcut {
    margin-inline-start: 0;
    padding-inline-start: 0;
  }

  .dropdown-menu-item-bare > :last-child {
    flex: none;
    margin-inline-start: auto;
  }

  /* A choice of a few: a sunk track, and the chosen one tinted and edged in it
     (`InspectorSegmented.svelte`). */
  .RadioGroup {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: 10px;
    background: var(--track);
  }

  .RadioGroup__choice {
    display: grid;
    place-items: center;
    min-width: var(--choice-width);
    height: var(--choice);
    padding: 0 6px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    color: var(--ink);
    cursor: pointer;
  }

  .RadioGroup__choice.text {
    font-size: 12px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  @media (hover: hover) {
    .RadioGroup__choice:not(.active):hover {
      background: var(--raised);
    }
  }

  .RadioGroup__choice.active {
    color: var(--accent-text);
    font-weight: 600;
    background: var(--accent-subtle);
    border-color: var(--accent);
  }

  /*
    A switch, not a checkbox: these are modes that take effect immediately. Filled when
    it is on; off, a track a shade into the ink, so that it is seen on the sheet.
  */
  .switch {
    position: relative;
    flex: none;
    width: 34px;
    height: 20px;
    padding: 0;
    border-radius: var(--r-full);
    background: color-mix(in srgb, var(--ink) 20%, transparent);
    cursor: pointer;
  }

  /* The room round it that is its own, under a finger: the row's height, and no more. */
  .switch::before {
    content: "";
    position: absolute;
    inset: calc(-1 * var(--reach)) -6px;
  }

  .switch.on {
    background: var(--fill);
  }

  .knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #ffffff;
    box-shadow:
      0 0 0 0.5px rgba(0, 0, 0, 0.12),
      0 1px 2px rgba(0, 0, 0, 0.3);
    transition: transform var(--transition, 150ms);
  }

  .switch.on .knob {
    transform: translateX(14px);
  }

  /* The colours of the paper: round drops, and a ring of the accent round the chosen one. */
  .swatches {
    display: flex;
    gap: var(--dot-gap);
  }

  .swatch {
    position: relative;
    width: var(--dot);
    height: var(--dot);
    padding: 0;
    border-radius: 50%;
    border: 1px solid var(--glass-ring);
    background: var(--swatch-color);
    cursor: pointer;
    forced-color-adjust: none;
  }

  .swatch::before {
    content: "";
    position: absolute;
    inset: calc(-1 * var(--dot-reach));
    border-radius: 50%;
  }

  .swatch.active {
    box-shadow:
      0 0 0 2px var(--chrome),
      0 0 0 4px var(--accent);
  }

  /* Outside the ring of the chosen one: where she is and what is chosen are two rings. */
  .swatch.active:focus-visible {
    outline-offset: 5px;
  }

  /* Under a finger the colours are as wide as the menu: under their name, not beside it. */
  .finger .paper {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding-block: 10px 12px;
  }

  /* And on a phone the four sizes of the grid, which are as wide as its one column. */
  .phone .sizes {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    padding-block: 8px;
  }

  .phone .sizes > :last-child {
    margin-inline-start: 0;
  }

  .finger .paper > :last-child {
    margin-inline-start: calc(var(--dot-reach) - 3px);
  }

  @media (pointer: coarse) {
    .paper {
      flex-direction: column;
      align-items: flex-start;
      gap: 10px;
      padding-block: 10px 12px;
    }

    .paper > :last-child {
      margin-inline-start: calc(var(--dot-reach) - 3px);
    }
  }

  /* The foot: whose menu this is, and which build of it. Quiet, and at the column's end. */
  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 8px;
    margin: auto 8px 0;
    padding: 8px 0 3px;
    border-top: 1px solid var(--line);
  }

  .menu-col > .menu-group:last-of-type {
    margin-bottom: 6px;
  }

  .brand {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: -0.005em;
    color: var(--ink);
  }

  .build-stamp {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--muted);
    overflow-wrap: anywhere;
    user-select: text;
  }

  @media (prefers-reduced-motion: reduce) {
    .knob {
      transition: none;
    }
  }

  @media (prefers-contrast: more) {
    .dropdown-menu-container {
      border-color: var(--ink);
    }
  }

  @media (forced-colors: active) {
    .dropdown-menu-container {
      background: Canvas;
      border-color: CanvasText;
      box-shadow: none;
    }

    .switch {
      border: 1px solid ButtonText;
      background: Canvas;
    }

    .switch.on {
      background: Highlight;
    }

    .knob {
      background: ButtonText;
      box-shadow: none;
    }

    .swatch.active {
      outline: 3px solid Highlight;
      outline-offset: 2px;
    }
  }
</style>
