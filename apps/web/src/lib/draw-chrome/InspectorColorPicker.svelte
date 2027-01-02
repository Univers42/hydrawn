<script lang="ts">
  import { eventOrigin, rootOf } from "./shadowRoot.ts";
  import { pressThatCloses } from "./closingPress.ts";
  import { getContext, tick, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import { takeFocus } from "./focusHandback.ts";
  import { INK_SHOWN } from "./ink.ts";
  import { BOARD_ASKS, type BoardAsks } from "./boardAsks.ts";
  import {
    COLOR_HOTKEYS,
    ELEMENT_PALETTE,
    EYE_DROP_WORDS,
    colorNameAndShade,
    defaultShade,
    initialSection,
    isTransparent,
    paletteColor,
    pickerKeyAction,
    readColorInput,
    type ColorKind,
    type PickerSection,
  } from "./colors.ts";
  import { readableOn } from "../board/contrast.ts";
  import { COLOR_WORDS, colorSaid } from "./colorWords.ts";

  /**
   * A colour row: five top picks, a divider, and the current colour, which opens
   * Excalidraw's picker (`components/ColorPicker/*.tsx@1118751f`) — most used custom
   * colours, the fifteen-colour grid at the active shade, the shades of the current
   * colour, a hex field and an eyedropper, which reads the board on every browser
   * (`eyeDropper.ts`). The button picks for the row it is in: the line's in the line's
   * picker, the fill's in the fill's.
   *
   * `value` is `null` for a mixed selection: nothing is marked as current, and the
   * trigger shows a slash instead of a colour.
   */
  let {
    label,
    kind,
    value,
    picks,
    hideTransparent = false,
    open,
    customColors,
    onToggle,
    onPick,
    compact = false,
  }: {
    label: string;
    kind: ColorKind;
    value: string | null;
    picks: readonly string[];
    /**
     * Hides the transparent swatch — a note's colours are never transparent — rather
     * than dropping it, so every other colour keeps its hotkey (`colorTargets.ts
     * @1118751f:78-83`).
     */
    hideTransparent?: boolean;
    open: boolean;
    /** Asked when the picker opens: the board's most used off-palette colours. */
    customColors: () => string[];
    onToggle: (open: boolean) => void;
    /**
     * `typed`: from the hex field, where `ffc` is a colour on the way to `ffc9c9`. A host
     * that shuts the picker once a colour is picked waits for a press outside it instead.
     */
    onPick: (color: string, typed?: boolean) => void;
    /**
     * The trigger alone, without the row of quick picks.
     *
     * The phone's style strip has one 32px slot per property, and five swatches and a
     * divider do not fit in one. The picker itself is unchanged: the trigger opens the
     * same grid, wherever it is opened from.
     */
    compact?: boolean;
  } = $props();

  /** Tells the board that a press on it also shut this (`closingPress.ts`). */
  const pressCloses = pressThatCloses();

  /**
   * What the canvas draws a stored colour in (`ink.ts`): a swatch shows that, while the
   * pick, the hex field and the labels stay the stored colour.
   */
  const shown =
    getContext<((color: string) => string) | undefined>(INK_SHOWN) ?? ((color) => color);

  let trigger: HTMLButtonElement | undefined = $state();
  let dialog: HTMLDivElement | undefined = $state();
  let hexInput: HTMLInputElement | undefined = $state();
  let place = $state({ left: 0, top: 0 });
  let section = $state<PickerSection | null>(null);
  let activeShade = $state(0);
  let custom = $state<string[]>([]);
  let hexText = $state("");
  let hexError = $state<string | null>(null);
  /** The hand-back for this open, set once the popover is up. See `focusHandback.ts`. */
  let handBack: (() => void) | null = null;

  const current = $derived(colorNameAndShade(value));
  /** Whoever holds the board picks a colour off it: the picker is over what is picked. */
  const asks = getContext<BoardAsks | undefined>(BOARD_ASKS);

  /** Set up each time the picker opens, as the oracle's `Picker` mounts afresh. */
  $effect(() => {
    if (!open) return;
    untrack(() => {
      custom = customColors();
      section = initialSection(value, custom);
      activeShade = current?.shade ?? defaultShade(kind);
      hexText = (value ?? "").replace(/^#/, "");
      hexError = null;
      const rect = trigger?.getBoundingClientRect();
      if (rect) {
        // Beside the panel, level with the row, kept on screen. The width is the
        // picker's own (`13.5rem` below), so the edge is known before it is drawn: a
        // trigger near the right of a narrow screen — the phone's bottom strip — has
        // the picker opened to its left instead of off the screen.
        const width = 216;
        const height = 330;
        let left = rect.right + 16;
        if (left + width > window.innerWidth - 8) left = rect.left - width - 16;
        if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
        place = {
          left: Math.max(8, left),
          top: Math.max(8, Math.min(rect.top - 12, window.innerHeight - height - 8)),
        };
      }
      void tick().then(() => {
        dialog?.showPopover();
        handBack = takeFocus(dialog);
      });
    });
    // Whichever way the picker closes — Escape or a press outside it — the keys go back
    // where they came from, and the trigger never took them (see `holdFocus`), so that is
    // the text being typed or the board.
    return () => {
      handBack?.();
      handBack = null;
    };
  });

  // The grid follows the shade of whatever was picked (`Picker.tsx@1118751f:111-116`),
  // and the hex field shows it unless someone is typing there.
  $effect(() => {
    const shade = current?.shade;
    if (shade != null) untrack(() => (activeShade = shade));
    if (rootOf(hexInput).activeElement !== hexInput) hexText = (value ?? "").replace(/^#/, "");
  });

  function holdFocus(event: MouseEvent): void {
    event.preventDefault();
  }

  function pick(color: string, next: PickerSection | null = section): void {
    section = next;
    onPick(color);
  }

  /** Out. The hand-back is the effect's teardown, so a press outside lands the same way. */
  function close(): void {
    onToggle(false);
  }

  /** The picker goes first: it hands the keys back, and then the board is all there is. */
  async function eyeDrop(): Promise<void> {
    if (!asks) return;
    close();
    await tick();
    asks.pickColour(kind);
  }

  function onKey(event: KeyboardEvent): void {
    const action = pickerKeyAction(event, {
      section,
      color: value,
      customColors: custom,
      activeShade,
    });
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (action.kind === "close") close();
    else if (action.kind === "eyedropper") void eyeDrop();
    else if (action.kind === "pick") pick(action.color, action.section);
    else if (action.kind === "section") {
      section = action.section;
      if (action.color) onPick(action.color);
      if (action.section === "hex") hexInput?.focus();
      else dialog?.focus();
    }
  }

  function onHexInput(text: string): void {
    const read = readColorInput(text);
    hexText = text.toLowerCase().trim().replace(/^#/, "");
    hexError = read.error;
    if (read.color) {
      section = "hex";
      onPick(read.color, true);
    }
  }

  /** The hex field keeps its keys, except Tab, which moves between sections. */
  function onHexKey(event: KeyboardEvent): void {
    if (event.key === "Tab") return;
    if (event.key === "Escape") {
      event.preventDefault();
      dialog?.focus();
    }
    event.stopPropagation();
  }

  function onWindowPointerDown(event: PointerEvent): void {
    if (!open) return;
    const target = eventOrigin(event) as Node | null;
    if (target && (dialog?.contains(target) || trigger?.contains(target))) return;
    pressCloses(open);
    onToggle(false);
  }
</script>

<svelte:window onpointerdown={onWindowPointerDown} />

<div class="swatches" class:compact>
  {#if !compact}
    <div class="picks">
      {#each picks as color (color)}
        <button
          type="button"
          class="dot"
          class:transparent={isTransparent(color)}
          class:on={value === color}
          aria-label={colorSaid(color)}
          title={isTransparent(color) ? colorSaid(color) : color}
          aria-pressed={value === color}
          style:background={isTransparent(color) ? undefined : shown(color)}
          onmousedown={holdFocus}
          onclick={() => onPick(color)}
        ></button>
      {/each}
    </div>

    <div class="divider"></div>
  {/if}

  <button
    bind:this={trigger}
    type="button"
    class="dot current"
    class:transparent={value !== null && isTransparent(value)}
    class:mixed={value === null}
    aria-label={label}
    aria-haspopup="dialog"
    aria-expanded={open}
    title={value === null ? `${label}: mixed` : `${label}: ${value}`}
    style:background={value !== null && !isTransparent(value) ? shown(value) : undefined}
    onmousedown={holdFocus}
    onclick={() => onToggle(!open)}
  ></button>
</div>

{#if open}
  <div
    bind:this={dialog}
    class="picker draw-panel"
    popover="manual"
    role="dialog"
    data-own-keys
    aria-label={`${label} colour picker`}
    tabindex="-1"
    style:left={`${place.left}px`}
    style:top={`${place.top}px`}
    onkeydown={onKey}
  >
    {#if custom.length}
      <div class="heading">Most used custom colors</div>
      <div class="grid">
        {#each custom as color, index (color)}
          <button
            type="button"
            class="cell"
            class:active={value === color}
            aria-label={`${color} — ${index + 1}`}
            title={color}
            style:background={shown(color)}
            style:color={readableOn(shown(color))}
            onmousedown={holdFocus}
            onclick={() => pick(color, "custom")}><span class="hotkey">{index + 1}</span></button
          >
        {/each}
      </div>
    {/if}

    <div class="heading">Colors</div>
    <div class="grid">
      {#each ELEMENT_PALETTE as [name, entry], index (name)}
        {@const color = paletteColor(entry, activeShade)}
        <button
          type="button"
          class="cell"
          hidden={hideTransparent && isTransparent(color)}
          class:transparent={isTransparent(color)}
          class:active={current?.name === name}
          aria-label={`${COLOR_WORDS.names[name]} — ${COLOR_HOTKEYS[index]}`}
          title={`${COLOR_WORDS.names[name]}${color.startsWith("#") ? ` ${color}` : ""} — ${COLOR_HOTKEYS[index]}`}
          style:background={isTransparent(color) ? undefined : shown(color)}
          style:color={readableOn(shown(color))}
          onmousedown={holdFocus}
          onclick={() => pick(color, "baseColors")}
          ><span class="hotkey">{COLOR_HOTKEYS[index]}</span></button
        >
      {/each}
    </div>

    <div class="heading">Shades</div>
    {#if current && current.shade !== null}
      {@const shades = (ELEMENT_PALETTE[current.index]?.[1] ?? []) as readonly string[]}
      <div class="grid">
        {#each shades as color, index (color)}
          <button
            type="button"
            class="cell"
            class:active={index === current.shade}
            aria-label={colorSaid(color)}
            title={`${current.name} - ${index + 1}`}
            style:background={shown(color)}
            style:color={readableOn(shown(color))}
            onmousedown={holdFocus}
            onclick={() => pick(color, "shades")}><span class="hotkey">⇧{index + 1}</span></button
          >
        {/each}
      </div>
    {:else}
      <div class="none">No shades available for this color</div>
    {/if}

    <div class="heading">Hex code</div>
    <div class="hex" class:error={hexError !== null}>
      <span aria-hidden="true">#</span>
      <input
        bind:this={hexInput}
        aria-label="Hex code"
        aria-invalid={hexError !== null}
        spellcheck="false"
        value={hexText}
        oninput={(event) => onHexInput(event.currentTarget.value)}
        onkeydown={onHexKey}
        onfocus={() => (section = "hex")}
        onblur={() => {
          hexText = (value ?? "").replace(/^#/, "");
          hexError = null;
        }}
      />
      {#if asks}
        <button
          type="button"
          class="dropper"
          aria-label={EYE_DROP_WORDS.pick}
          title={`${EYE_DROP_WORDS.pick} — I`}
          onmousedown={holdFocus}
          onclick={() => void eyeDrop()}
        >
          <Icon name="eyeDropper" size={16} />
        </button>
      {/if}
    </div>
    {#if hexError}
      <div class="message" role="alert">{hexError}</div>
    {/if}
  </div>
{/if}

<style>
  .swatches {
    display: flex;
    align-items: center;
    gap: 8px;
    /* Never wraps: the divider and the current colour belong on the same line. */
    flex-wrap: nowrap;
  }

  /* The phone's strip has one slot per property: the trigger alone. */
  .swatches.compact {
    gap: 0;
  }

  .picks {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex: 1 1 auto;
    gap: 4px;
  }

  /* A quick pick is a drop of the colour; the one after the rule, which opens the whole
     palette, is a well of it. */
  .dot {
    width: 1.375rem;
    height: 1.375rem;
    flex: 0 0 auto;
    padding: 0;
    border-radius: 50%;
    border: 1px solid var(--keycap-edge);
    cursor: pointer;
  }

  .dot.current {
    width: 1.875rem;
    border-radius: 7px;
  }

  .compact .dot.current {
    position: relative;
    width: 1.375rem;
    border-radius: 50%;
  }

  /* On the phone's strip the drop is smaller than a finger. What answers for it is not: as
     tall as the buttons beside it, and as wide as the room to the next drop allows — the
     two stand 28px apart, and each answers for its half of that. */
  .compact .dot.current::before {
    content: "";
    position: absolute;
    inset: -9px -3px;
  }

  .dot.on {
    box-shadow:
      0 0 0 2px var(--chrome),
      0 0 0 4px var(--accent);
  }

  /* Outside the accent of the chosen one: which it is, and where the keys are, are two rings. */
  .dot.on:focus-visible,
  .cell.active:focus-visible {
    outline-offset: 5px;
  }

  .dot,
  .cell {
    forced-color-adjust: none;
  }

  /* A forced palette takes every shadow away, and the ring of the chosen one with it. */
  @media (forced-colors: active) {
    .dot.on,
    .cell.active {
      outline: 3px solid Highlight;
      outline-offset: 2px;
    }

    .dot:focus-visible,
    .cell:focus-visible {
      outline: 3px double CanvasText;
    }
  }

  .transparent {
    background: repeating-conic-gradient(#c0c0c0 0% 25%, #fff 0% 50%) 50% / 8px 8px;
  }

  /* A mixed selection has no one colour to show. */
  .mixed {
    background: linear-gradient(
      to top right,
      var(--surface) calc(50% - 1px),
      var(--muted) calc(50% - 1px),
      var(--muted) calc(50% + 1px),
      var(--surface) calc(50% + 1px)
    );
  }

  .divider {
    width: 1px;
    height: 1rem;
    flex: 0 0 auto;
    background: var(--line);
  }

  /*
   * A popover, so it is drawn in the top layer: the panel it opens from scrolls and blurs
   * what is behind it, which makes the panel the box a fixed child is placed in and
   * clipped by. `inset`, `margin`, `color` and `overflow` undo the popover's own defaults.
   */
  .picker {
    position: fixed;
    inset: auto;
    margin: 0;
    color: inherit;
    overflow: visible;
    width: 13.5rem;
    padding: 12px;
    border-radius: var(--r-md);
    outline: none;
  }

  .heading {
    margin: 12px 0 6px;
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
  }

  .heading:first-child {
    margin-top: 0;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(5, 1.875rem);
    justify-content: space-between;
    row-gap: 6px;
  }

  .cell {
    position: relative;
    width: 1.875rem;
    height: 1.875rem;
    padding: 0;
    border-radius: var(--r-sm);
    border: 1px solid var(--keycap-edge);
    cursor: pointer;
  }

  .cell.active {
    box-shadow:
      0 0 0 2px var(--chrome),
      0 0 0 4px var(--accent);
  }

  .hotkey {
    position: absolute;
    right: 2px;
    bottom: 1px;
    font-size: 11px;
    line-height: 1;
    color: inherit;
  }

  .none {
    font-size: 11px;
    color: var(--muted);
  }

  .hex {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--chrome);
  }

  .hex:focus-within {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }

  .hex.error {
    border-color: var(--danger);
  }

  .hex span {
    color: var(--muted);
  }

  .hex input {
    flex: 1;
    min-width: 0;
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--fg-strong);
    font: inherit;
    outline: none;
  }

  .dropper {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--fg-strong);
    cursor: pointer;
  }

  /* Under a finger it is as large as the field it is in: on a tablet and a phone this
     button is the only way to pick a colour off the board. */
  @media (pointer: coarse) {
    .hex {
      height: 40px;
      padding-right: 0;
    }

    .dropper {
      width: 44px;
      height: 38px;
    }
  }

  .dropper:hover {
    background: var(--bg);
  }

  .message {
    margin-top: 4px;
    font-size: 11px;
    color: var(--danger);
  }
</style>
