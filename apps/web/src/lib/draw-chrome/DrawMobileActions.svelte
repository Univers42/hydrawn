<script lang="ts">
  import { tick, untrack } from "svelte";
  import { eventOrigin } from "./shadowRoot.ts";
  import { DRAW_WORDS } from "./drawWords.ts";
  import { pressThatCloses } from "./closingPress.ts";
  /**
   * The phone's compact style strip: what a selection can be made of, in one row.
   *
   * Port of the oracle's `MobileShapeActions` (`packages/excalidraw/components/Actions.tsx
   * @1118751f:731-880`): the properties the selection has, one button each, with the
   * rows that travel together coalesced into one popover — the oracle's own reason for
   * combining them — and undo and redo always at the right end. Width decides where
   * duplicate and delete sit: promoted onto the row when there is room, and left in the
   * layer popover when there is not (`mobileActions.ts` holds the plan and its
   * thresholds; this file draws it).
   *
   * Divergence, deliberate: the oracle's strip appears with a selection, while this one
   * is always on the phone's dock. With a drawing tool in hand and nothing selected the
   * two colour buttons act on the *next* shape — the engine's own next style, the way
   * Excalidraw's canvas properties work — so a thumb can pick a look before it draws.
   * Everything else on the row is the selection's, and appears with it. With neither
   * (`can` is `null`) undo and redo are left, at the dock's right end.
   */
  import type { SelectionStyle, StylePatch } from "@osionos/draw-engine/types";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import Icon from "./Icon.svelte";
  import { capsule, liquid } from "../glass/liquid.ts";
  import { HISTORY_WORDS } from "./historyWords.ts";
  import type { IconName } from "./icons.ts";
  import InspectorRow from "./InspectorRow.svelte";
  import InspectorColorPicker from "./InspectorColorPicker.svelte";
  import InspectorFontPicker from "./InspectorFontPicker.svelte";
  import ShapeActionRows from "./ShapeActionRows.svelte";
  import { mobileActionBarPlan, type StripItem } from "./mobileActions.ts";
  import type { ShapeActions } from "./shapeActions.ts";
  import { colorRow, type ThemeMode } from "./inspector.ts";
  import { loadFontFamily } from "./fonts.ts";
  import { mostUsedCustomColors, type ColorKind } from "./colors.ts";
  import type { AnimateHost } from "./animateRows.ts";
  import TracingToggle from "./TracingToggle.svelte";
  import { TRACE_WORDS } from "./traceWords.ts";
  import PieceButton from "./PieceButton.svelte";
  import { PIECE_WORDS } from "./pieces.ts";
  import { sheetDock } from "./viewportOffsets.ts";

  let {
    summary,
    can,
    engine,
    themeMode = "light",
    onApply,
    onPreview,
    run,
    animate,
    onSmoothing,
    penRowsAsked = 0,
    onCover,
  }: {
    summary: SelectionStyle;
    /** Which properties apply, as the panel reads them; `null` when there is nothing to style. */
    can: ShapeActions | null;
    engine: DrawEngine | null;
    themeMode?: ThemeMode;
    onApply: (patch: StylePatch) => void;
    onPreview: (patch: StylePatch) => void;
    run: (action: (engine: DrawEngine) => void, playOn?: boolean) => void;
    /** The picking and the pose of the Animate sheet, held by whoever holds the board. */
    animate?: AnimateHost | undefined;
    /** Sets how much the strokes to come are smoothed, 0 to 1. */
    onSmoothing?: ((smoothing: number) => void) | undefined;
    /** Counts the times someone was sent to the pen's rows: each opens them. */
    penRowsAsked?: number;
    /** Rows that change what is selected have opened over the board, or grown. */
    onCover?: (rows: HTMLElement) => void;
  } = $props();

  /** Tells the board that a press on it also shut something here (`closingPress.ts`). */
  const pressCloses = pressThatCloses();

  /** Which popover is open; one at a time. */
  let open = $state<StripItem | null>(null);
  let sheet: HTMLDivElement | undefined = $state();

  /**
   * The Animate sheet's buttons that ask for a tap on the board. The sheet is over the
   * board, so it shuts for the tap — and what the tap is for is not the sheet's to
   * remember: it is `animate`'s, which is still there when the sheet is not.
   */
  const animateHost = $derived<AnimateHost | undefined>(
    animate && {
      ...animate,
      onPick: (request) => {
        animate.onPick(request);
        open = null;
      },
    },
  );
  // What a sheet or a picker was about is gone: none is waiting for the next selection.
  $effect(() => {
    if (can !== null) return;
    open = null;
    openPicker = null;
    openFont = false;
  });
  // The sheet covers most of the board: once it is up, the scene its rows speak of is
  // brought to rest in what is left (`docs/reference/mobile.md`).
  $effect(() => {
    if (open !== "animate" && open !== "scene") return;
    untrack(() => void tick().then(() => animate?.onOpened?.()));
  });
  const playingScene = $derived(animate?.play?.playing === true);
  // Play is the sheet's first row: that is what is left of it while the scene plays.
  $effect(() => {
    if (playingScene) sheet?.scrollTo({ top: 0 });
  });

  /** Which colour picker is open — the strip's own, over the row. */
  let openPicker = $state<ColorKind | null>(null);
  /** The font list, which is a picker of its own. */
  let openFont = $state(false);

  /**
   * The width the row is drawn at, in CSS pixels: the dock's content box, which already
   * carries the safe-area insets. Read on mount and again whenever the dock is resized.
   */
  let rowWidth = $state(0);
  /** The page's own size: which way the phone is held. */
  let innerWidth = $state(0);
  let innerHeight = $state(0);
  let row: HTMLDivElement | undefined = $state();

  function measure(): void {
    const host = row?.parentElement ?? null;
    if (!host) {
      rowWidth = typeof window === "undefined" ? 0 : window.innerWidth;
      return;
    }
    const style = getComputedStyle(host);
    rowWidth =
      host.clientWidth -
      parseFloat(style.paddingLeft || "0") -
      parseFloat(style.paddingRight || "0");
  }

  $effect(() => {
    if (!row) return;
    measure();
    const host = row.parentElement;
    if (!host) return;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  });

  /**
   * The properties the row offers.
   *
   * With a selection, the panel's own answers. With nothing selected, the two colour
   * rows are added: they act on the next shape, which is what a person on a phone wants
   * before drawing one.
   */
  const actions = $derived(
    can === null || summary.count > 0 ? can : { ...can, strokeColor: true, backgroundColor: true },
  );
  const plan = $derived(mobileActionBarPlan(rowWidth, actions));

  const strokeRow = $derived(colorRow("stroke", summary.strokeDomain, themeMode));
  const fillRow = $derived(colorRow("background", summary.backgroundDomain, themeMode));

  /**
   * The next shape's look, when nothing is selected: the engine's own next style. Read again
   * with every new `summary`: the engine is the same object after a colour is applied.
   */
  const nextStyle = $derived.by(() => {
    void summary;
    return engine?.getNextStyle() ?? null;
  });
  const strokeValue = $derived(
    summary.count > 0 ? summary.strokeColor : (nextStyle?.strokeColor ?? null),
  );
  const backgroundValue = $derived(
    summary.count > 0 ? summary.backgroundColor : (nextStyle?.backgroundColor ?? null),
  );

  function customColors(kind: ColorKind): () => string[] {
    return () =>
      mostUsedCustomColors(
        engine?.colorCounts(kind === "stroke" ? "strokeColor" : "backgroundColor") ?? [],
      );
  }

  /** Whether the pen's rows are open as the rows around them open: she was sent to them. */
  let penOpen = $state(false);
  let answered = untrack(() => penRowsAsked);
  $effect(() => {
    if (penRowsAsked === answered) return;
    answered = penRowsAsked;
    untrack(() => void openPenRows());
  });

  async function openPenRows(): Promise<void> {
    if (!plan.left.includes("shape properties")) return;
    open = null;
    await tick();
    toggleSheet("shape properties");
    penOpen = true;
    await tick();
    sheet
      ?.querySelector(`[aria-label="${DRAW_WORDS.pressure.label}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }

  /**
   * A sheet covers the lower half of a phone, and what it changes with it: the board is
   * moved as the sheet opens, and again if it grows. Not for how a thing enters, or for a
   * scene, which are watched by playing them.
   */
  $effect(() => {
    if (!sheet || !open || open === "animate" || open === "scene") return;
    const rows = sheet;
    const watch = new ResizeObserver(() => onCover?.(rows));
    watch.observe(rows);
    return () => watch.disconnect();
  });

  /** Opens a popover, closing the others: one sheet at a time. */
  function toggleSheet(item: StripItem): void {
    penOpen = false;
    open = open === item ? null : item;
    openPicker = null;
    openFont = false;
  }

  function onWindowPointerDown(event: PointerEvent): void {
    const target = eventOrigin(event) as Node | null;
    // A press on the row, in the open sheet, or inside a child presentation menu is a press
    // on its controls. Each sits outside the sheet in the DOM: unless spared, the sheet shuts
    // under the finger before the click lands.
    const pressed = target instanceof Element ? target : target?.parentElement;
    const inFilm = Boolean(pressed?.closest(".film-menu"));
    if (target && (row?.contains(target) || sheet?.contains(target) || inFilm)) return;
    pressCloses(open !== null || openPicker !== null || openFont);
    open = null;
    openPicker = null;
    openFont = false;
  }

  // A picture to trace over taken in hand from a sheet is moved on the board under it.
  $effect(() => {
    if (summary.tracing.adjusting) open = null;
  });

  const isPolygon = $derived(summary.isPolygon ?? false);

  /** The font family: the face is loaded first, as the panel's own row does. */
  let previewRequest = 0;
  async function previewFont(id: number | null): Promise<void> {
    const request = ++previewRequest;
    if (!engine) return;
    await loadFontFamily(document.fonts, engine.fontFamily(id ?? undefined));
    if (request === previewRequest) run((e) => e.previewFontFamily(id ?? undefined));
  }
  async function pickFont(id: number): Promise<void> {
    if (!engine) return;
    previewRequest++;
    engine.previewFontFamily(undefined);
    await loadFontFamily(document.fonts, engine.fontFamily(id));
    run((e) => e.setFontFamily(id));
  }

  /** The name each slot's button and sheet carry. */
  const slotLabel: Record<StripItem, string> = {
    stroke: "Stroke",
    background: "Background",
    "shape properties": "Shape properties",
    "arrow properties": "Arrow properties",
    polygon: "Close shape",
    text: "Text properties",
    figure: "Figure properties",
    opacity: "Opacity",
    tracing: TRACE_WORDS.title,
    "next piece": PIECE_WORDS.next,
    "paused piece": PIECE_WORDS.nextAfterPause,
    "piece pause": PIECE_WORDS.pauseName,
    animate: "Animate",
    scene: "Scene",
    "layer actions": "Layer actions",
  };

  /** The icon each slot's button wears. */
  const slotIcon: Record<StripItem, IconName> = {
    stroke: "rectangle",
    background: "rectangle",
    "shape properties": "rectangle",
    "arrow properties": "arrow",
    polygon: "polygonClosed",
    text: "text",
    figure: "figure",
    opacity: "opacity",
    tracing: "tracing",
    "next piece": "nextPiece",
    "paused piece": "nextPiecePaused",
    "piece pause": "piecePause",
    animate: "motion",
    scene: "scene",
    "layer actions": "sendToBack",
  };
</script>

<svelte:window bind:innerWidth bind:innerHeight onpointerdown={onWindowPointerDown} />

<div
  class="mobile-strip-row"
  class:alone={can === null}
  role="toolbar"
  aria-label={can === null ? HISTORY_WORDS.both : "Shape actions"}
  bind:this={row}
  use:liquid={{ field: "strip", id: "strip", shape: capsule }}
>
  {#each plan.left as item (item)}
    {#if item === "stroke"}
      <div class="slot colour">
        <InspectorColorPicker
          label={strokeRow.label}
          kind="stroke"
          value={strokeValue}
          picks={strokeRow.picks}
          hideTransparent={strokeRow.hideTransparent}
          open={openPicker === "stroke"}
          customColors={customColors("stroke")}
          onToggle={(isOpen) => (openPicker = isOpen ? "stroke" : null)}
          onPick={(color, typed) => {
            onApply({ strokeColor: color });
            if (!typed) openPicker = null;
          }}
          compact
        />
      </div>
    {:else if item === "background"}
      <div class="slot colour">
        <InspectorColorPicker
          label={fillRow.label}
          kind="background"
          value={backgroundValue}
          picks={fillRow.picks}
          hideTransparent={fillRow.hideTransparent}
          open={openPicker === "background"}
          customColors={customColors("background")}
          onToggle={(isOpen) => (openPicker = isOpen ? "background" : null)}
          onPick={(color, typed) => {
            onApply({ backgroundColor: color });
            if (!typed) openPicker = null;
          }}
          compact
        />
      </div>
    {:else if item === "tracing"}
      <div class="slot"><TracingToggle tracing={summary.tracing} {run} /></div>
    {:else if item === "next piece" || item === "paused piece"}
      <div class="slot"><PieceButton afterPause={item === "paused piece"} /></div>
    {:else if item === "polygon"}
      <button
        type="button"
        class="tool"
        class:on={isPolygon}
        aria-pressed={isPolygon}
        aria-label="Close shape into a filled polygon"
        title="Close the line into a filled shape"
        onclick={() => run((e) => e.togglePolygon())}
      >
        <Icon name="polygonClosed" size={16} />
      </button>
    {:else}
      <div class="slot pop">
        <button
          type="button"
          class="tool"
          class:on={open === item}
          aria-label={slotLabel[item]}
          aria-haspopup="dialog"
          aria-expanded={open === item}
          data-opens={item}
          title={slotLabel[item]}
          disabled={item === "piece pause" && !can?.piecePause}
          onclick={() => toggleSheet(item)}
        >
          <Icon name={slotIcon[item]} size={16} />
        </button>
      </div>
    {/if}
  {/each}

  {#if plan.left.length > 0}
    <span class="gap" aria-hidden="true"></span>
  {/if}

  {#each plan.right as item (item)}
    {#if item === "undo"}
      <button
        type="button"
        class="tool"
        aria-label={HISTORY_WORDS.undo}
        title={HISTORY_WORDS.undo}
        onclick={() => run((e) => e.undo())}
      >
        <Icon name="undo" size={16} />
      </button>
    {:else if item === "redo"}
      <button
        type="button"
        class="tool"
        aria-label={HISTORY_WORDS.redo}
        title={HISTORY_WORDS.redo}
        onclick={() => run((e) => e.redo())}
      >
        <Icon name="redo" size={16} />
      </button>
    {:else if item === "duplicate"}
      {#if summary.count > 0}
        <button
          type="button"
          class="tool"
          aria-label="Duplicate selection"
          title="Duplicate selection"
          onclick={() => run((e) => e.duplicateSelection())}
        >
          <Icon name="copy" size={16} />
        </button>
      {/if}
    {:else if item === "delete"}
      {#if summary.count > 0}
        <button
          type="button"
          class="tool"
          aria-label="Delete selection"
          title="Delete selection"
          onclick={() => run((e) => e.deleteSelection())}
        >
          <Icon name="trash" size={16} />
        </button>
      {/if}
    {/if}
  {/each}
</div>

{#if open && can}
  <div
    class="sheet draw-panel"
    class:aside={playingScene}
    role="dialog"
    aria-label={slotLabel[open]}
    bind:this={sheet}
    data-viewport-ui={sheetDock(innerWidth, innerHeight)}
  >
    {#if open === "shape properties"}
      <ShapeActionRows
        section="shape"
        {summary}
        {can}
        {engine}
        {onApply}
        {onPreview}
        {run}
        widthSlider={false}
      />
      <ShapeActionRows
        section="pen"
        {summary}
        {can}
        {engine}
        {onApply}
        {onPreview}
        {run}
        {onSmoothing}
        {penOpen}
      />
    {:else if open === "arrow properties"}
      <ShapeActionRows section="arrow" {summary} {can} {engine} {onApply} {onPreview} {run} />
    {:else if open === "text"}
      {#if can.text}
        <InspectorRow label="Font family">
          <InspectorFontPicker
            value={summary.fontFamily}
            open={openFont}
            sceneFamilies={() => engine?.sceneFontFamilies() ?? []}
            stackOf={(id) => engine?.fontFamily(id) ?? "sans-serif"}
            onToggle={(isOpen) => (openFont = isOpen)}
            onPick={(id) => void pickFont(id)}
            onPreview={(id) => void previewFont(id)}
          />
        </InspectorRow>
      {/if}
      <ShapeActionRows section="text" {summary} {can} {engine} {onApply} {onPreview} {run} />
    {:else if open === "figure"}
      <ShapeActionRows section="figure" {summary} {can} {engine} {onApply} {onPreview} {run} />
    {:else if open === "opacity"}
      <ShapeActionRows
        section="opacity"
        small
        {summary}
        {can}
        {engine}
        {onApply}
        {onPreview}
        {run}
      />
    {:else if open === "piece pause"}
      <ShapeActionRows section="pieces" {summary} {can} {engine} {onApply} {onPreview} {run} />
    {:else if open === "animate"}
      <ShapeActionRows
        section="animate"
        {summary}
        {can}
        {engine}
        {onApply}
        {onPreview}
        {run}
        animate={animateHost}
      />
    {:else if open === "scene"}
      <!-- The scene's rows play it too: the host has the player, as it has the picking. -->
      <ShapeActionRows
        section="scene"
        small
        {summary}
        {can}
        {engine}
        {onApply}
        {onPreview}
        {run}
        animate={animateHost}
      />
    {:else if open === "layer actions"}
      <ShapeActionRows section="actions" {summary} {can} {engine} {onApply} {onPreview} {run} />
      {#if plan.overflow.includes("duplicate")}
        <InspectorRow label="Duplicate">
          <button
            type="button"
            class="sheet-action"
            aria-label="Duplicate selection"
            onclick={() => run((e) => e.duplicateSelection())}
          >
            <Icon name="copy" size={14} />
            <span>Duplicate</span>
          </button>
        </InspectorRow>
      {/if}
      {#if plan.overflow.includes("delete")}
        <InspectorRow label="Delete">
          <button
            type="button"
            class="sheet-action"
            aria-label="Delete selection"
            onclick={() => run((e) => e.deleteSelection())}
          >
            <Icon name="trash" size={14} />
            <span>Delete</span>
          </button>
        </InspectorRow>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .mobile-strip-row {
    display: flex;
    align-items: center;
    justify-content: safe center;
    gap: 6px;
    max-width: 100%;
    padding: 4px 6px;
    /* A sheet, not glass: see the tool bar under it (`DrawMobileToolbar.svelte`). */
    border-radius: 24px;
    background: var(--glass-sheen), var(--chrome);
    border: 1px solid var(--glass-ring);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--glass-shadow);
    /* A row that does not fit scrolls rather than running off the screen. */
    overflow-x: auto;
    scrollbar-width: none;
  }

  /* Undo and redo by themselves: at the right, where the thumb that erased is. */
  .mobile-strip-row.alone {
    align-self: flex-end;
  }

  .slot {
    display: flex;
    flex: 0 0 auto;
  }

  /* As wide as the plan counts it (`mobileActions.ts`), and a finger tall. Never narrower:
     a row with more than it has room for is rolled, and squeezed its last buttons — undo,
     redo, delete — were half a thumb wide. */
  .tool {
    flex: none;
    width: 32px;
    height: 40px;
    display: grid;
    place-items: center;
    border-radius: 16px;
    color: var(--ink);
  }

  .tool:disabled {
    opacity: 0.35;
  }

  .tool.on {
    color: var(--accent-text);
    background: var(--accent-subtle);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .gap {
    width: 1px;
    height: 20px;
    background: var(--line);
    flex: 0 0 auto;
  }

  .sheet {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 50%;
    transform: translateX(-50%);
    width: min(20rem, calc(100vw - 1.5rem));
    max-height: min(55vh, 24rem);
    overflow-y: auto;
    padding: 12px;
    border-radius: var(--r-lg);
    z-index: 40;
  }

  /* The sheet's own last row, not the last row of every group inside it. */
  .sheet > :global(.row:last-child) {
    margin-bottom: 0;
  }

  /*
   * While its scene plays, the sheet is Play, the slider and no more: the whole of it hid
   * the lower half of the picture being played. The rest is a scroll away.
   */
  .sheet.aside {
    max-height: 9rem;
  }

  .sheet-action {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 40px;
    padding: 0 12px;
    border: none;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--ink);
    font-size: 12px;
    font-weight: 500;
  }
</style>
