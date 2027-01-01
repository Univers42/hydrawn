<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import {
    RECENT_CATEGORY,
    paletteGroups,
    type Command,
    type CommandGroup,
  } from "./commandPalette.ts";
  import { FIND_WORDS_EN, FIND_WORDS_FR, type FindWords } from "./findWords.ts";
  import { whyNothing } from "./paletteGhost.ts";
  import { takeFocus } from "./focusHandback.ts";
  import { KEY_WORDS } from "./keyWords.ts";
  import { chordCaps } from "./mainMenu.ts";
  import { rootOf } from "./shadowRoot.ts";

  let {
    commands,
    recentId = null,
    onClose,
    onRun,
  }: {
    commands: Command[];
    /** The one command last run, kept by whoever owns this dialog so it outlives the
     *  dialog itself — the oracle's `lastUsedPaletteItem` is a module-level atom for the
     *  same reason (`CommandPalette.tsx@1118751f:85`). */
    recentId?: string | null;
    onClose: () => void;
    /** Told which command ran, and not which was highlighted. */
    onRun?: (id: string) => void;
  } = $props();

  let query = $state("");
  let activeIndex = $state(0);
  let inputEl: HTMLInputElement | undefined = $state();
  let root: HTMLElement | undefined = $state();
  /** The hand-back `takeFocus` returns, kept for the teardown's own condition. */
  let handBack: (() => void) | null = null;

  const groups = $derived(paletteGroups(commands, query, recentId));
  const flat = $derived(groups.flatMap((group) => group.commands));
  const active = $derived(flat[activeIndex]);
  /** What to do first for the command that is not there, or that there is none. */
  const why = $derived(whyNothing(commands, query));

  /**
   * The small picture at the head of a row: what kind of command it is, by the group it was
   * declared in — or the clock, for the one last run — each one path on a 16-unit square.
   * Caveat: it is the group's picture and not the command's own — a command carries no
   * picture — and a group this does not know (a host's, or one added since) gets the plain
   * arrow.
   */
  const KIND = {
    recent: "M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 0 0 0-11M8 5v3.2l2 1.3",
    shapes: "M2.5 2.5h6.5v6.5h-6.5zM10.5 6.6a3.5 3.5 0 1 1-3.9 3.9",
    style: "M8 2.2c2.1 2.6 3.7 4.6 3.7 6.7a3.7 3.7 0 0 1-7.4 0c0-2.1 1.6-4.1 3.7-6.7z",
    edit: "M10.6 2.9l2.5 2.5l-7.4 7.4l-3.1.6l.6-3.1zM9.2 4.3l2.5 2.5",
    tool: "M3.2 2.7l9.6 4.1l-4.1 1.6l-1.6 4.1z",
    insert:
      "M3.5 2.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1M8 5.2v5.6M5.2 8h5.6",
    view: "M7 2.8a4.2 4.2 0 1 0 0 8.4a4.2 4.2 0 0 0 0-8.4M10.1 10.1l3.4 3.4",
    theme:
      "M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 0 0 0-11M8 2.5v11M8 5.5l3.9-1.4M8 8.5l5.4-1.6M8 11.5l4.4-1.2",
    file: "M2.5 4.5a1 1 0 0 1 1-1h2.7l1.5 1.6h4.8a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z",
    film: "M3.5 3h9a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1M6.8 6l3 2l-3 2z",
    motion: "M2.5 11.5c2.2-7.5 5.6-7.5 7.4-2.6M9 6.3l.9 2.6l2.6-.9M13.2 12.6v.1",
    goTo: "M3 8h10M9.2 4.2L13 8l-3.8 3.8",
    help: "M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 0 0 0-11M6.4 6.5a1.7 1.7 0 1 1 2.5 1.5c-.6.3-.9.7-.9 1.3M8 11.1v.1",
    other: "M5.5 4l4 4l-4 4",
  } as const;

  type Kind = keyof typeof KIND;

  /**
   * The groups whose names are words (`findWords.ts` › `groups`), each with its picture, by
   * what the group is and not by what it is called: a group added there has no picture until
   * it is given one here, and that does not compile.
   */
  const WORDED: Readonly<Record<keyof FindWords["groups"], Kind>> = {
    film: "film",
    animate: "motion",
    goTo: "goTo",
    help: "help",
  };

  /**
   * Each group's kind, by the name its commands are filed under. The names that are words
   * are read from where they are written, in English and in French, so that one reworded
   * there is reworded here. The others are `commandPalette.ts`'s own: it writes each where it
   * files a command and gives none a name to read it by, so those are said again here.
   */
  const KIND_OF: Readonly<Record<string, Kind>> = {
    Elements: "shapes",
    Style: "style",
    "Style presets": "style",
    Editor: "edit",
    Tools: "tool",
    Insert: "insert",
    View: "view",
    Theme: "theme",
    File: "file",
    ...Object.fromEntries(
      [FIND_WORDS_EN, FIND_WORDS_FR].flatMap(({ groups }) =>
        (Object.keys(WORDED) as (keyof typeof WORDED)[]).map((group): [string, Kind] => [
          groups[group],
          WORDED[group],
        ]),
      ),
    ),
  };

  /**
   * The picture of a row in the group it is listed under. The command last run is lifted
   * into a group of its own and keeps the category it was declared in (`paletteGroups`), so
   * the clock is asked of the group; every other row, a search's results among them, has the
   * picture of where it was declared.
   */
  const pictureOf = (group: CommandGroup, command: Command): string =>
    KIND[group.category === RECENT_CATEGORY ? "recent" : (KIND_OF[command.category] ?? "other")];

  /** What stands between two ways to press the same command: `shortcutFor`'s own word. */
  const OR = ` ${KEY_WORDS.or} `;

  onMount(() => {
    // A real widget, not a click target: whatever had focus — the board, most often —
    // gets it back on close, the combobox/listbox pattern's own contract.
    handBack = takeFocus(inputEl);
  });

  onDestroy(() => {
    // Unless the command gave focus somewhere to go — a dialog it opened, focusing its
    // own field — which handing it back would take away from under the keyboard.
    const now = rootOf(root).activeElement;
    if (now === null || now === document.body || root?.contains(now)) handBack?.();
  });

  function runActive(): void {
    const command = flat[activeIndex];
    if (!command) return;
    command.run();
    // Running a command is what makes it recent. Hovering one (`onmousemove`, below) and
    // arrowing onto one move the highlight and nothing else, which is the oracle's own
    // split: `executeCommand` fills the memory after `perform`
    // (`CommandPalette.tsx@1118751f:665`), while the highlight never reaches it (`:933`).
    onRun?.(command.id);
    onClose();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      activeIndex = flat.length === 0 ? 0 : (activeIndex + 1) % flat.length;
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      activeIndex = flat.length === 0 ? 0 : (activeIndex - 1 + flat.length) % flat.length;
    } else if (event.key === "Enter") {
      event.preventDefault();
      runActive();
    } else if (event.key === "Escape") {
      // DrawModals' own window-level Escape handler also closes this layer; caught here
      // too so the palette works the same mounted on its own, and so it never falls
      // through to the board underneath (a stray "e" would pick the eraser).
      event.preventDefault();
      onClose();
    }
  }
</script>

<!--
  A press beside the card closes the palette, as Escape does: a phone has no Escape, and the
  palette had no other way out than running a command. The oracle's is a dialog that closes
  on a press outside (`CommandPalette.tsx@1118751f:882-884`, `Modal.tsx@1118751f:58-61`).
  On the ground alone: a press that began on the card and ended beside it is not one.
-->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus (its key is Escape, and the keys are in its field) -->
<div
  bind:this={root}
  class="modal-backdrop"
  role="dialog"
  aria-modal="true"
  aria-label="Command palette"
  onclick={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}
>
  <div class="palette-card">
    <svg class="palette-glass" viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
      <path d={KIND.view} />
    </svg>
    <input
      bind:this={inputEl}
      bind:value={query}
      oninput={() => (activeIndex = 0)}
      onkeydown={onKeydown}
      type="text"
      role="combobox"
      aria-label="Command palette"
      aria-expanded="true"
      aria-controls="palette-listbox"
      aria-autocomplete="list"
      aria-activedescendant={active ? `palette-option-${active.id}` : undefined}
      placeholder="Type a command…"
      class="palette-input"
    />
    <div id="palette-listbox" role="listbox" class="palette-list" aria-label="Commands">
      {#each groups as group (group.category)}
        <div class="palette-group">
          {#if group.category !== "Results"}
            <div class="palette-group-label">{group.category}</div>
          {/if}
          <!--
            On a move, as the oracle has it (`CommandPalette.tsx@1118751f:933`, `:951`), and
            not on entering: the rows appear under a pointer that lies still, the browser
            says it entered one, and Enter would run that row and not the first result.
          -->
          {#each group.commands as command (command.id)}
            {@const index = flat.indexOf(command)}
            <button
              type="button"
              id={`palette-option-${command.id}`}
              role="option"
              aria-selected={index === activeIndex}
              class="palette-item"
              class:active={index === activeIndex}
              onmousemove={() => (activeIndex = index)}
              onclick={() => {
                activeIndex = index;
                runActive();
              }}
            >
              <svg class="palette-item__icon" viewBox="0 0 16 16" aria-hidden="true">
                <path d={pictureOf(group, command)} />
              </svg>
              <span class="palette-item__label">{command.label}</span>
              {#if command.shortcut}
                <!-- One `kbd` round the lot and a `kbd` for each key in it, as the menus
                     draw a chord (`mainMenu.ts` › `chordCaps`). No white space between two,
                     and nothing but `inline` inside: the row is named by what is in it, and
                     it is named as it was before there were caps — `Redo Ctrl+Shift+Z or
                     Ctrl+Y`, not `Ctrl + Shift + Z`. -->
                <!-- prettier-ignore -->
                <kbd class="palette-item__shortcut">{#each chordCaps(command.shortcut) as chord, at (at)}{#if at > 0}<span class="or">{OR}</span>{/if}{#each chord.keys as key, index (index)}{#if index > 0 && chord.plus}<span class="plus">+</span>{/if}<kbd>{key}</kbd>{/each}{/each}</kbd>
              {/if}
            </button>
          {/each}
        </div>
      {/each}
    </div>
    <!-- Outside the list, which may have commands in it all the same; said as it changes. -->
    <div class="palette-why" class:below={flat.length > 0} role="status">{why ?? ""}</div>
  </div>
</div>

<style>
  /* The scrim of every window of the board (`DrawShortcutsDialog.svelte`): no blur. */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    place-items: start center;
    padding-top: 12vh;
    background: var(--scrim);
  }

  /* A sheet like the windows', a size smaller: it is a list to pick from, not a window. */
  .palette-card {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 560px;
    max-width: 92vw;
    max-height: 70vh;
    overflow: hidden;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-lg);
    background: var(--chrome);
    color: var(--ink);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--shadow-lg);
  }

  /* The glass beside what is typed. It takes no press: the field is under it. */
  .palette-glass {
    position: absolute;
    top: 17px;
    left: 18px;
    fill: none;
    stroke: var(--muted);
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
    pointer-events: none;
  }

  /* The field is the head of the sheet: large, and with no edge but the line under it. */
  .palette-input {
    flex: none;
    box-sizing: border-box;
    height: 52px;
    padding: 0 18px 0 46px;
    border: none;
    border-bottom: 1px solid var(--line);
    border-radius: 0;
    background: transparent;
    color: var(--fg-strong);
    font-family: inherit;
    font-size: 17px;
    outline: none;
  }

  .palette-input::placeholder {
    color: var(--muted);
  }

  .palette-list {
    overflow-y: auto;
    padding: 6px;
  }

  /* A heading in the chrome's own voice: the sentence as written, at full strength. */
  .palette-group-label {
    padding: 8px 10px 4px;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }

  .palette-item {
    display: flex;
    align-items: center;
    column-gap: 10px;
    box-sizing: border-box;
    width: 100%;
    height: 36px;
    padding: 0 10px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--ink);
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
    text-align: left;
    cursor: pointer;
    /* The highlight follows the keys and the pointer at once: it does not fade from row to row. */
    transition: none;
  }

  /* The row Enter would run: the one chosen state of the chrome. */
  .palette-item.active {
    border-color: var(--accent);
    background: var(--accent-subtle);
    color: var(--accent-text);
  }

  .palette-item__icon {
    flex: none;
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .palette-item:not(.active) .palette-item__icon {
    stroke: var(--muted);
  }

  .palette-item__label {
    flex: 1 1 auto;
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
  }

  /*
    A chord, at the row's far edge. `inline` all the way down, as the menus have it
    (`DrawMainMenu.svelte`): a cap is padding, an edge and a ground round a letter. A cap
    that was a box of its own would put a space each side of it in the row's name.
  */
  .palette-item__shortcut {
    flex: none;
    margin-inline-start: auto;
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    line-height: 18px;
    white-space: nowrap;
  }

  /* A key, drawn as a key: one cap to a key of the chord. */
  .palette-item__shortcut kbd {
    padding: 2px 5px;
    border: 1px solid var(--keycap-edge);
    border-radius: 5px;
    background: var(--keycap);
    color: var(--fg-strong);
    font: inherit;
  }

  .palette-item__shortcut kbd + kbd {
    margin-inline-start: 3px;
  }

  .plus {
    margin: 0 2px;
  }

  .or {
    white-space: pre;
  }

  .palette-why {
    padding: 12px;
    font-size: 13px;
    color: var(--muted);
    text-align: center;
  }

  .palette-why.below {
    border-top: 1px solid var(--line);
  }

  /* Always on the page, so that what comes into it is said. */
  .palette-why:empty {
    padding: 0;
    border: none;
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    .palette-item {
      height: 44px;
    }
  }
</style>
