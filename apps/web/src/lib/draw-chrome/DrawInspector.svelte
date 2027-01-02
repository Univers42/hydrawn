<script lang="ts">
  import FilmChip from "./FilmChip.svelte";
  import type {
    ActPatch,
    Arrowhead,
    DrawElementStyle,
    SelectionStyle,
    StylePatch,
  } from "@osionos/draw-engine/types";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import { type ComponentProps, tick } from "svelte";
  import type { StylePreset } from "./stylePresets.ts";
  import PanelSection from "./PanelSection.svelte";
  import PanelScenes from "./PanelScenes.svelte";
  import PanelScript from "./PanelScript.svelte";
  import PanelSteps from "./PanelSteps.svelte";
  import ScenePlayRow from "./ScenePlayRow.svelte";
  import SceneLengthRow from "./SceneLengthRow.svelte";
  import type { ScenePlayHost } from "./animateRows.ts";
  import type { ScriptRow } from "../video/script.ts";
  import { currentStep, openStep, stepsOnOffer } from "../video/steps.ts";
  import { VIDEO_WORDS } from "../video/words.ts";
  import PanelVideo from "./PanelVideo.svelte";
  import PanelVoice from "./PanelVoice.svelte";
  import SceneVoiceRow from "./SceneVoiceRow.svelte";
  import { voiceFor, type SceneVoiceHost } from "../sound/voiceHost.ts";
  import { SOUND_WORDS } from "../sound/words.ts";
  import PanelChat from "./PanelChat.svelte";
  import PanelLibrary from "./PanelLibrary.svelte";
  import type { ChatMessage } from "../chat/chat.ts";
  import type { ChatState } from "../chat/session.ts";
  import type { LibraryHost } from "../library/boardLibrary.ts";
  import { LIBRARY_WORDS } from "../library/words.ts";
  import type { RecordingFormat } from "../recording/recorder.ts";
  import type { RecordingState } from "../recording/session.ts";
  import type { DownloadHost } from "../export/filmChoice.ts";
  import {
    DRAWING,
    nextTab,
    type BoardRoll,
    type PanelSectionId,
    type PanelTab,
  } from "./panelTabs.ts";
  import type { Slide } from "./presentation.ts";
  import { takeFocus } from "./focusHandback.ts";
  import { rootOf } from "./shadowRoot.ts";
  import { giveKeysBack } from "./textEditor.ts";
  import Icon from "./Icon.svelte";
  import { HISTORY_WORDS } from "./historyWords.ts";
  import InspectorRow from "./InspectorRow.svelte";
  import { numberField, readNumber } from "./numberField.ts";
  import InspectorColorPicker from "./InspectorColorPicker.svelte";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import InspectorIconRow from "./InspectorIconRow.svelte";
  import InspectorIconChoice from "./InspectorIconChoice.svelte";
  import InspectorFontPicker from "./InspectorFontPicker.svelte";
  import FontSizeRow from "./FontSizeRow.svelte";
  import LetteringRows from "./LetteringRows.svelte";
  import WidthRow from "./WidthRow.svelte";
  import PenRows from "./PenRows.svelte";
  import AngleRow from "./AngleRow.svelte";
  import { ANIMATE_WORDS } from "./animateWords.ts";
  import AnimateRows from "./AnimateRows.svelte";
  import SceneRows from "./SceneRows.svelte";
  import TracingRows from "./TracingRows.svelte";
  import PieceRows from "./PieceRows.svelte";
  import type { PickRequest, Picking } from "./canvasPick.ts";
  import type { PreviewHost } from "./previewHost.ts";
  import {
    ARROW_TYPES,
    EDGES,
    FIGURE_KIND_OPTIONS,
    FIGURE_RATIO_RANGE,
    FIGURE_SIDES_RANGE,
    FILL_STYLES,
    SLOPPINESS,
    STROKE_STYLES,
    TEXT_ALIGNS,
    TEXT_WRAPS,
    VERTICAL_ALIGNS,
    colorRow,
    roundnessFor,
    textWrap,
    type TextWrap,
    type ThemeMode,
  } from "./inspector.ts";
  import { loadFontFamily } from "./fonts.ts";
  import { mostUsedCustomColors, type ColorKind } from "./colors.ts";
  import type { ShapeActions } from "./shapeActions.ts";
  import { zOrderShortcut } from "./shortcuts.ts";
  import { ARROWHEAD_KINDS, ARROWHEAD_GLYPH, ARROWHEAD_LABEL } from "./menu.ts";

  /**
   * The panel — the one there is. Two tabs (`panelTabs.ts`): the **selection** tab is the
   * properties panel, and the **board** tab holds what belongs to the board as a whole,
   * the scenes first. Each tab is a column of foldable sections (`PanelSection.svelte`).
   *
   * Every value of the selection tab comes from `summary` — the engine's `selectionStyle()`, read once per
   * `styleRevision` — so the panel shows what the selection *is*: a value everything
   * shares, or nothing marked for a mixed one (`null`), and it follows undo, redo and a
   * peer's edit without being told about each. Every action goes through `run` (or
   * `onApply` / `onPreview` for a style patch), which asks the engine again afterwards.
   */
  let {
    summary,
    can,
    themeMode = "light",
    engine,
    openPicker,
    builtinPresets = [],
    userPresets = [],
    onApplyPreset,
    onSavePreset,
    onRenamePreset,
    onDeletePreset,
    onOpenPicker,
    onApply,
    onPreview,
    run,
    tab = "selection",
    tabs = ["selection"],
    side = "left",
    boardRoll,
    onSmoothing,
    collapsed = [],
    onToggleSection = () => {},
    onTab = () => {},
    onCloseBoard = () => {},
    onHistory,
    stops = [],
    onVisitStop = () => {},
    onReorderStops = () => {},
    scenesTurned = false,
    onTurnAll = () => {},
    onPresent = () => {},
    recording = null,
    onRecordToggle = () => {},
    onRecordFormat = () => {},
    onRecordMicrophone = () => {},
    onRecordingDownload = () => {},
    onRecordingRemove = () => {},
    onRecordingSeen = () => {},
    onPlayScenes,
    picking = null,
    onPick = () => {},
    shownAct = null,
    onPreviewAct = () => {},
    preview = null,
    scenePlay = null,
    voice = null,
    voiceSharedCap = null,
    voiceSharedOver = false,
    scriptRows = [],
    scriptFlies = false,
    onSceneNote = () => {},
    onNewVideo,
    onFold = () => {},
    stepSections = [],
    onionSkin = false,
    onToggleOnionSkin = () => {},
    onNextFrame = () => {},
    onRecordVideo,
    download = null,
    library = null,
    onOpenTemplates,
    chat = null,
    isOwnMessage = () => false,
    onSay = () => false,
    onOpenTalk = () => {},
    onShare,
    onChatReading = () => {},
    onPinChat,
    chatSwitches,
    chatDrafts,
  }: {
    summary: SelectionStyle;
    /**
     * Which controls apply, given the tool and what is selected — `getShapeActions`, as
     * the surface already reads it for the panel's visibility and the S and G keys.
     * Every section below is gated on one of these rather than on an ad-hoc condition,
     * so the answers cannot drift apart.
     */
    can: ShapeActions;
    engine: DrawEngine | null;
    themeMode?: ThemeMode;
    /** Which picker is open — the S, G and Shift+F keys open them from outside. */
    openPicker: ColorKind | "font" | null;
    /** Style presets — Track B, Part 3. Built-ins first, then whatever the viewer saved. */
    builtinPresets?: readonly StylePreset[];
    userPresets?: readonly StylePreset[];
    onApplyPreset?: (preset: StylePreset) => void;
    onSavePreset?: () => void;
    onRenamePreset?: (id: string, name: string) => void;
    onDeletePreset?: (id: string) => void;
    onOpenPicker: (kind: ColorKind | "font" | null) => void;
    /** Applies a style to the selection, or to the next element with nothing selected. */
    onApply: (patch: StylePatch) => void;
    /** Shows a style without committing it — a slider in motion. */
    onPreview: (patch: StylePatch) => void;
    /** Runs an engine action and reads the panel back. */
    /** `playOn`: a scene played from the Animate section goes on playing (`AnimateRows`). */
    run: (action: (engine: DrawEngine) => void, playOn?: boolean) => void;
    /** The tab showing, and the tabs on offer — `panelPlan`. */
    tab?: PanelTab;
    tabs?: readonly PanelTab[];
    /**
     * Which edge it hangs from. The left is the style panel's own place; a tablet and a
     * phone keep that edge for their compact style chrome, so their board tab goes right.
     */
    side?: "left" | "right";
    /** How far the board tab was rolled, kept by the surface while it is away. */
    boardRoll?: BoardRoll | undefined;
    /** Sets how much the strokes to come are smoothed, 0 to 1. */
    onSmoothing?: (smoothing: number) => void;
    /** The sections folded away, and the fold of one. */
    collapsed?: readonly PanelSectionId[];
    onToggleSection?: (section: PanelSectionId) => void;
    onTab?: (tab: PanelTab) => void;
    /** Escape in the board tab, or its close button when it is the only tab. */
    onCloseBoard?: () => void;
    /** Undo and redo, in the head of the panel: on a phone it covers the strip that has them. */
    onHistory?: ((step: "undo" | "redo") => void) | undefined;
    /** The board tab's scenes: the frames in path order, and what a row does. */
    stops?: Slide[];
    onVisitStop?: (frameId: string) => void;
    onReorderStops?: (frameIds: string[]) => void;
    /** Every scene is turned over to what is said, and the button that turns them all. */
    scenesTurned?: boolean;
    onTurnAll?: () => void;
    onPresent?: () => void;
    /** The board tab's Video section: the recording session's state, and its buttons. */
    recording?: RecordingState | null;
    onRecordToggle?: () => void;
    onRecordFormat?: (format: RecordingFormat) => void;
    onRecordMicrophone?: (on: boolean) => void;
    onRecordingDownload?: (id: string) => void;
    onRecordingRemove?: (id: string) => void;
    onRecordingSeen?: () => void;
    /**
     * Plays the board as a video: from the selected scene (`true`) or from the first.
     * Unset where there is nothing to play it with.
     */
    onPlayScenes?: ((fromSelection: boolean) => void) | undefined;
    /**
     * The Animate section's part in picking a place on the board (`canvasPick.ts`): what
     * the next click there is for, and a button asking for one or letting it go.
     */
    picking?: Picking | null;
    onPick?: (request: PickRequest) => void;
    /** The act whose pose the board shows, and a row asking for one — or a value tried. */
    shownAct?: number | null;
    onPreviewAct?: (index: number | null, draft?: ActPatch) => void;
    /** Shows a choice of the Animate rows on the drawing, tried or kept. */
    preview?: PreviewHost | null;
    /**
     * Play and the slider at the top of the Scene and the Animate rows: the scene the
     * selection is or is in, played where it stands or looked at a moment at a time.
     * `null` with no player.
     */
    scenePlay?: ScenePlayHost | null;
    /**
     * The scenes' voices and what the voice rows do (`sound/voiceHost.ts`): the Voice
     * step of the board tab, and the voice row of a selected scene. `null` where no voice
     * can be given — no engine yet.
     */
    voice?: SceneVoiceHost | null;
    /** What a shared drawing holds in all, in bytes, where that limit applies; else `null`. */
    voiceSharedCap?: number | null;
    /** The shared copy refused the drawing for its size. */
    voiceSharedOver?: boolean;
    /** The board tab's Script section: each scene's sentence and length, in play order. */
    scriptRows?: readonly ScriptRow[];
    /** Whether any scene gives way by flying: the flights are not in the scenes' total. */
    scriptFlies?: boolean;
    onSceneNote?: (frameId: string, note: string) => void;
    /** Opens "New video"; unset where there is no engine to make scenes with. */
    onNewVideo?: (() => void) | undefined;
    /**
     * The sections of the board tab a step of the strip opens, in order: what the strip
     * offers (`video/steps.ts` › `stepsOnOffer`).
     */
    stepSections?: readonly PanelSectionId[];
    /** The sections folded after a step of the strip was pressed: all of them at once. */
    onFold?: (collapsed: PanelSectionId[]) => void;
    /** Whether the frame before is ghosted under a flipbook's frame, and the switch for it. */
    onionSkin?: boolean;
    onToggleOnionSkin?: (on: boolean) => void;
    /** Adds the flipbook frame after the selected one: empty, or a copy of it. */
    onNextFrame?: (copy: boolean) => void;
    /** Plays the board from its first scene and records it; unset with no scene to play. */
    onRecordVideo?: (() => void) | undefined;
    /** The Download rows of the Video section; `null` with no scene to make a video of. */
    download?: DownloadHost | null;
    /** The board tab's Library section; `null` where the host keeps none. */
    library?: LibraryHost | null;
    /** Opens the templates' window, for the Library's row of them; unset, it has none. */
    onOpenTemplates?: (() => void) | undefined;
    /** The board tab's Chat section: the room's conversation, and what its box does. */
    chat?: ChatState | null;
    isOwnMessage?: (message: ChatMessage) => boolean;
    onSay?: (text: string, talk: string) => boolean;
    /** Shows another of the chat's conversations. */
    onOpenTalk?: (talk: string) => void;
    /** Opens the Share dialog from a drawing with no room yet; unset where there is none. */
    onShare?: (() => void) | undefined;
    onChatReading?: (reading: boolean) => void;
    /** Puts the chat on the board as a box; unset where there is no room to talk in. */
    onPinChat?: (() => void) | undefined;
    /** Her choices about the chat (`ChatSwitches.svelte`). */
    chatSwitches?: ComponentProps<typeof PanelChat>["switches"];
    /** What is half written in the chat's box, which the panel shut does not lose. */
    chatDrafts?: ComponentProps<typeof PanelChat>["drafts"];
  } = $props();

  let tabRow = $state<HTMLElement>();

  /** Left and Right along the tab row: the choice moves, and the focus goes with it. */
  async function onTabKeydown(event: KeyboardEvent): Promise<void> {
    const next = nextTab(tabs, tab, event.key);
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    if (next === tab) return;
    onTab(next);
    await tick();
    tabRow?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
  }

  /**
   * The board tab takes the focus as it opens — on its first scene, or on itself with no
   * scenes yet — and hands it back when it goes (`focusHandback.ts`). It is a non-modal
   * dialog for the same reason the sidebar it replaces was one: its keys are its own, so
   * the chrome's shortcuts skip what it holds and a letter typed on a scene swaps no tool.
   *
   * Coming back by itself, after a tool's look (`panelTabs.ts` › `Look`), it takes nothing:
   * the board has the keys and keeps them. Either way it is rolled where it was left.
   */
  function boardFocus(node: HTMLElement): { destroy: () => void } {
    const panel = node.closest(".draw-panel");
    const root = rootOf(node);
    const handBack = boardRoll?.byItself ? null : boardTakesFocus(node, panel);
    if (panel && boardRoll?.top) panel.scrollTop = boardRoll.top;
    const onScroll = (): void => {
      if (panel && boardRoll) boardRoll.top = panel.scrollTop;
    };
    panel?.addEventListener("scroll", onScroll);
    return {
      destroy: () => {
        panel?.removeEventListener("scroll", onScroll);
        // The style rows begin at their top, wherever this tab was rolled to.
        if (panel) panel.scrollTop = 0;
        // Already somewhere else — on the board, where a tool's key was pressed — it stays.
        const now = root.activeElement;
        if (now !== null && now !== document.body && !node.contains(now)) return;
        // Gone for a tool's look, the next key is the tool's: the board's, and not the
        // button's that opened this tab.
        if (handBack === null || boardRoll?.byItself) giveKeysBack(root);
        else handBack();
      },
    };
  }

  function boardTakesFocus(node: HTMLElement, panel: Element | null): () => void {
    // The first scene that is on screen: one in a folded section cannot take the focus,
    // and the tab's keys would then never be its own.
    const scene = Array.from(node.querySelectorAll<HTMLButtonElement>(".stop")).find(
      (stop) => stop.offsetParent !== null,
    );
    const handBack = takeFocus(scene ?? node);
    // With no scene to land on, the tab itself has the focus — and the browser has
    // scrolled the panel to it, past the tab row and the strip. Back to its top.
    if (!scene) panel?.scrollTo({ top: 0 });
    return handBack;
  }

  /**
   * Escape in a text of the board tab — the chat, the name of a look: the keys go back to
   * the board, and the tab stays. Anywhere else in it the surface has read the key first
   * (`escapeOrder.ts`), and that is what shuts it, last of all.
   */
  function onBoardKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    giveKeysBack(rootOf(tabRow));
  }

  const steps = $derived(stepsOnOffer(stepSections));
  const step = $derived(currentStep(collapsed, stepSections));

  /** Whether the selection has anything to arrange — the rows under that heading. */
  const hasArrange = $derived(
    engine !== null &&
      (can.layers ||
        can.mirror ||
        summary.count >= 2 ||
        summary.isGroup ||
        can.align ||
        can.distribute),
  );

  let renamingPresetId = $state<string | null>(null);
  let renameValue = $state("");

  function startRenamePreset(preset: StylePreset): void {
    renamingPresetId = preset.id;
    renameValue = preset.name;
  }

  function commitRenamePreset(): void {
    if (!renamingPresetId) return;
    const trimmed = renameValue.trim();
    if (trimmed) onRenamePreset?.(renamingPresetId, trimmed);
    renamingPresetId = null;
  }

  const strokeRow = $derived(colorRow("stroke", summary.strokeDomain, themeMode));
  const fillRow = $derived(colorRow("background", summary.backgroundDomain, themeMode));

  /** The element type reads as a heading, so it is capitalised rather than raw. */
  const title = $derived.by(() => {
    if (summary.count > 1) return `${summary.count} selected`;
    const kind = summary.count === 1 ? summary.kinds[0] : undefined;
    if (!kind) return "Style";
    // What the pencil makes is "freedraw" in the file, and nowhere a person looks.
    if (kind === "freedraw") return DRAWING;
    return kind.charAt(0).toUpperCase() + kind.slice(1);
  });

  function customColors(kind: ColorKind): () => string[] {
    return () =>
      mostUsedCustomColors(
        engine?.colorCounts(kind === "stroke" ? "strokeColor" : "backgroundColor") ?? [],
      );
  }

  /**
   * Whether the toggle should show pressed: every eligible selected line already is a
   * polygon. `null` — a mixed selection, or nothing the toggle applies to — reads as not
   * pressed, same as every other tri-state row in `summary`.
   */
  const isPolygon = $derived(summary.isPolygon ?? false);

  /**
   * Whether the slider has previewed since it last committed. A release commits whatever
   * the value: Chromium fires no `change` when the thumb is let go where it started, and
   * until a commit the previewed elements are mid-gesture, so a colleague's newer copy of
   * them is refused. Once, whichever of `change` and the release comes first.
   */
  let previewing = false;

  function commitOpacity(value: string): void {
    if (!previewing) return;
    previewing = false;
    onApply({ opacity: Number(value) });
  }

  /** What the slider shows for a mixed selection: the next element's, as the oracle's does. */
  const opacity = $derived(summary.opacity ?? engine?.getNextStyle().opacity ?? 100);
  const opacityText = $derived(summary.opacity === null ? "mixed" : `${summary.opacity}%`);

  /** Same preview-then-commit-once shape as the opacity slider, for the ratio slider. */
  let previewingFigureRatio = false;

  function commitFigureRatio(value: string): void {
    if (!previewingFigureRatio) return;
    previewingFigureRatio = false;
    onApply({ figureRatio: Number(value) });
  }

  const figureRatio = $derived(
    summary.figureRatio ?? (FIGURE_RATIO_RANGE.min + FIGURE_RATIO_RANGE.max) / 2,
  );
  const figureRatioText = $derived(
    summary.figureRatio === null ? "mixed" : summary.figureRatio.toFixed(2),
  );

  const arrowheadSides = $derived([
    { end: "start" as const, value: summary.startArrowhead },
    { end: "end" as const, value: summary.endArrowhead },
  ]);

  function setArrowhead(end: "start" | "end", kind: Arrowhead): void {
    run((e) => e.setArrowheads({ [end]: kind }));
  }

  /**
   * A family is laid out in its own face, so the face is loaded first
   * (`actionProperties.tsx@1118751f:1302-1356`): measured in a fallback, a shape grown
   * to hold its label would keep the growth. A hover waits the same way, and one the
   * pointer has already left by then is dropped; it is run as the panel's other writes
   * are, so the text being typed takes the hovered face.
   */
  let previewRequest = 0;

  async function previewFont(id: number | null): Promise<void> {
    const request = ++previewRequest;
    if (!engine) return;
    if (id !== null) await loadFontFamily(document.fonts, engine.fontFamily(id));
    if (request === previewRequest) run((e) => e.previewFontFamily(id ?? undefined));
  }

  async function pickFont(id: number): Promise<void> {
    if (!engine) return;
    previewRequest++;
    engine.previewFontFamily(undefined);
    await loadFontFamily(document.fonts, engine.fontFamily(id));
    run((e) => e.setFontFamily(id));
  }

  const wrap = $derived(textWrap(summary));

  // One engine call for both a free text's width and a label's wrap, so a selection
  // holding both is one step of undo (`engine/style.rs` › `set_text_wrap`).
  function setWrap(next: TextWrap): void {
    run((e) => e.setTextWrap(next === "wrap"));
  }
</script>

<aside
  class="draw-panel panel"
  class:right={side === "right"}
  aria-label="Style inspector"
  data-viewport-ui="side"
>
  <div class="tabs" class:finger={!!onHistory} role="tablist" aria-label="Panel" bind:this={tabRow}>
    {#each tabs as id (id)}
      <button
        type="button"
        role="tab"
        id={`panel-tab-${id}`}
        data-tab={id}
        class:on={tab === id}
        aria-selected={tab === id}
        aria-controls={`panel-${id}`}
        tabindex={tab === id ? 0 : -1}
        onmousedown={(event) => event.preventDefault()}
        onclick={() => onTab(id)}
        onkeydown={(event) => void onTabKeydown(event)}
      >
        {id === "selection" ? title : "Board"}
      </button>
    {/each}
    {#if onHistory}
      {#each ["undo", "redo"] as const as step (step)}
        <button
          type="button"
          class="close"
          aria-label={HISTORY_WORDS[step]}
          title={HISTORY_WORDS[step]}
          onclick={() => onHistory(step)}><Icon name={step} size={16} /></button
        >
      {/each}
    {/if}
    {#if tabs.length === 1 && tab === "board"}
      <button type="button" class="close" aria-label="Close the board panel" onclick={onCloseBoard}
        >×</button
      >
    {/if}
  </div>

  {#if tab === "board"}
    <div
      id="panel-board"
      class="board"
      role="dialog"
      data-own-keys
      aria-modal="false"
      aria-label="Board"
      tabindex="-1"
      use:boardFocus
      onkeydown={onBoardKeydown}
    >
      <!--
        Ours: the order a video is made in. A step opens its section and folds the other
        steps' (`PanelSteps.svelte`); the sections under it are all still there.
      -->
      <FilmChip />
      <PanelSteps
        {steps}
        current={step}
        onStep={(id) => onFold(openStep(collapsed, id, [...stepSections]))}
      />
      <PanelSection
        id="script"
        title={VIDEO_WORDS.script.title}
        collapsed={collapsed.includes("script")}
        onToggle={onToggleSection}
      >
        <PanelScript
          rows={scriptRows}
          flies={scriptFlies}
          onNote={onSceneNote}
          onVisit={onVisitStop}
          {onNewVideo}
          onHistory={(step) => run((e) => (step === "undo" ? e.undo() : e.redo()))}
        />
      </PanelSection>
      <PanelSection
        id="scenes"
        title="Scenes"
        collapsed={collapsed.includes("scenes")}
        onToggle={onToggleSection}
      >
        <PanelScenes
          {stops}
          onVisit={onVisitStop}
          onReorder={onReorderStops}
          {onPresent}
          onPlay={onPlayScenes ? () => onPlayScenes(false) : undefined}
          allTurned={scenesTurned}
          {onTurnAll}
        />
        <TracingRows place="board" tracing={summary.tracing} {run} />
      </PanelSection>
      {#if voice}
        <!-- Ours: what is said over each scene (`PanelVoice.svelte`). The oracle has no sound. -->
        <PanelSection
          id="voice"
          title={SOUND_WORDS.title}
          collapsed={collapsed.includes("voice")}
          onToggle={onToggleSection}
        >
          <PanelVoice
            rows={scriptRows}
            host={voice}
            sharedCap={voiceSharedCap}
            sharedOver={voiceSharedOver}
            onVisit={onVisitStop}
          />
        </PanelSection>
      {/if}
      {#if recording}
        <PanelSection
          id="video"
          title="Video"
          collapsed={collapsed.includes("video")}
          onToggle={onToggleSection}
        >
          <PanelVideo
            {recording}
            onToggle={onRecordToggle}
            onFormat={onRecordFormat}
            onMicrophone={onRecordMicrophone}
            onDownload={onRecordingDownload}
            onRemove={onRecordingRemove}
            onSeen={onRecordingSeen}
            {onRecordVideo}
            {download}
          />
        </PanelSection>
      {/if}
      {#if library}
        <PanelSection
          id="library"
          title={LIBRARY_WORDS.title}
          collapsed={collapsed.includes("library")}
          onToggle={onToggleSection}
        >
          <PanelLibrary
            {library}
            visible={!collapsed.includes("library")}
            onTemplates={onOpenTemplates}
          />
        </PanelSection>
      {/if}
      {#if chat}
        <PanelSection
          id="chat"
          title={chat.unread > 0 ? `Chat (${chat.unread})` : "Chat"}
          collapsed={collapsed.includes("chat")}
          onToggle={onToggleSection}
        >
          <PanelChat
            {chat}
            isOwn={isOwnMessage}
            {onSay}
            {onOpenTalk}
            {onShare}
            onReading={onChatReading}
            onPin={chat.available ? onPinChat : undefined}
            switches={chatSwitches}
            drafts={chatDrafts}
          />
        </PanelSection>
      {/if}
    </div>
  {:else}
    <div id="panel-selection" role="tabpanel" aria-labelledby="panel-tab-selection">
      <PanelSection
        id="style"
        title="Style"
        collapsed={collapsed.includes("style")}
        onToggle={onToggleSection}
      >
        <InspectorRow label="Presets">
          <div class="preset-row">
            {#each builtinPresets as preset (preset.id)}
              <button
                type="button"
                class="preset-chip"
                title={preset.name}
                onclick={() => onApplyPreset?.(preset)}
              >
                {preset.name}
              </button>
            {/each}
            {#each userPresets as preset (preset.id)}
              {#if renamingPresetId === preset.id}
                <!-- svelte-ignore a11y_autofocus -->
                <input
                  type="text"
                  class="preset-rename"
                  bind:value={renameValue}
                  onblur={commitRenamePreset}
                  onkeydown={(e) => {
                    if (e.key === "Enter") commitRenamePreset();
                    else if (e.key === "Escape") renamingPresetId = null;
                  }}
                  aria-label={`Rename ${preset.name}`}
                  autofocus
                />
              {:else}
                <span class="preset-chip preset-chip--user">
                  <button type="button" title={preset.name} onclick={() => onApplyPreset?.(preset)}>
                    {preset.name}
                  </button>
                  <button
                    type="button"
                    class="preset-chip__action"
                    aria-label={`Rename ${preset.name}`}
                    onclick={() => startRenamePreset(preset)}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    class="preset-chip__action"
                    aria-label={`Delete ${preset.name}`}
                    onclick={() => onDeletePreset?.(preset.id)}
                  >
                    ✕
                  </button>
                </span>
              {/if}
            {/each}
            <button
              type="button"
              class="preset-chip preset-chip--add"
              aria-label="Save current style as a preset"
              onclick={() => onSavePreset?.()}
            >
              +
            </button>
          </div>
        </InspectorRow>

        <!-- In the oracle's order (`components/Actions.tsx@1118751f:168-200`). -->
        {#if can.strokeColor}
          <InspectorRow label={strokeRow.label}>
            <InspectorColorPicker
              label={strokeRow.label}
              kind="stroke"
              value={summary.strokeColor}
              picks={strokeRow.picks}
              hideTransparent={strokeRow.hideTransparent}
              open={openPicker === "stroke"}
              customColors={customColors("stroke")}
              onToggle={(open) => onOpenPicker(open ? "stroke" : null)}
              onPick={(color) => onApply({ strokeColor: color })}
            />
          </InspectorRow>
        {/if}
        {#if can.backgroundColor}
          <InspectorRow label={fillRow.label}>
            <InspectorColorPicker
              label={fillRow.label}
              kind="background"
              value={summary.backgroundColor}
              picks={fillRow.picks}
              hideTransparent={fillRow.hideTransparent}
              open={openPicker === "background"}
              customColors={customColors("background")}
              onToggle={(open) => onOpenPicker(open ? "background" : null)}
              onPick={(color) => onApply({ backgroundColor: color })}
            />
          </InspectorRow>
        {/if}
        {#if can.fill}
          <InspectorRow label="Fill style">
            <InspectorSegmented
              ariaLabel="Fill style"
              options={FILL_STYLES}
              value={summary.fillStyle}
              onPick={(v) => onApply({ fillStyle: v as DrawElementStyle["fillStyle"] })}
            />
          </InspectorRow>
        {/if}
        {#if can.strokeWidth}
          <WidthRow {summary} {onApply} {onPreview} />
        {/if}
        <PenRows {summary} {can} {onApply} {onSmoothing} />
        {#if can.strokeStyle}
          <InspectorRow label="Stroke style">
            <InspectorSegmented
              ariaLabel="Stroke style"
              options={STROKE_STYLES}
              value={summary.strokeStyle}
              onPick={(v) => onApply({ strokeStyle: v as DrawElementStyle["strokeStyle"] })}
            />
          </InspectorRow>
        {/if}
        {#if can.sloppiness}
          <InspectorRow label="Sloppiness">
            <InspectorSegmented
              ariaLabel="Sloppiness"
              options={SLOPPINESS}
              value={summary.roughness}
              onPick={(v) => onApply({ roughness: Number(v) })}
            />
          </InspectorRow>
        {/if}
        {#if can.roundness}
          <InspectorRow label="Edges">
            <InspectorSegmented
              ariaLabel="Edges"
              options={EDGES}
              value={summary.edges}
              onPick={(v) =>
                onApply({ roundness: roundnessFor(v === "round" ? "round" : "sharp") })}
            />
          </InspectorRow>
        {/if}
        {#if can.polygon}
          <InspectorRow label="Close shape">
            <button
              type="button"
              class="polygon-toggle"
              class:on={isPolygon}
              aria-pressed={isPolygon}
              aria-label={`Close shape into a filled polygon — ${isPolygon ? "on" : "off"}`}
              title="Close the line into a filled shape"
              onmousedown={(event) => event.preventDefault()}
              onclick={() => run((e) => e.togglePolygon())}
            >
              <Icon name="polygonClosed" size={14} />
            </button>
          </InspectorRow>
        {/if}
        {#if can.arrowType}
          <InspectorRow label="Arrow type">
            <InspectorIconChoice
              ariaLabel="Arrow type"
              options={ARROW_TYPES}
              value={summary.arrowType}
              onPick={(v) => run((e) => e.setArrowType(v))}
            />
          </InspectorRow>
        {/if}
        <!--
    The Shapes picker's kind row goes through the same style patch as the sides stepper
    and the ratio slider below, exactly like the arrow-type row above: a pick restyles the
    selected figures as one undo step (`figureKind` in `apply_style`,
    `scene::figure::change_kind`) and queues the tool's next figure too
    (`engine/style.rs::set_next_figure`).
  -->
        {#if can.figureKind}
          <InspectorRow label="Shape">
            <InspectorIconChoice
              ariaLabel="Shape"
              options={FIGURE_KIND_OPTIONS}
              value={summary.figureKind}
              onPick={(v) => onApply({ figureKind: v })}
            />
          </InspectorRow>
        {/if}
        {#if can.figureSides}
          <InspectorRow label="Sides">
            <input
              type="text"
              use:numberField={{ ...FIGURE_SIDES_RANGE, step: 1, shown: summary.figureSides ?? "" }}
              aria-label="Sides"
              placeholder="mixed"
              value={summary.figureSides ?? ""}
              onchange={(event) => {
                const sides = readNumber(event.currentTarget.value);
                if (sides !== null) onApply({ figureSides: sides });
              }}
            />
          </InspectorRow>
        {/if}
        {#if can.figureRatio}
          <InspectorRow label={`Ratio — ${figureRatioText}`}>
            <input
              type="range"
              min={FIGURE_RATIO_RANGE.min}
              max={FIGURE_RATIO_RANGE.max}
              step={FIGURE_RATIO_RANGE.step}
              value={figureRatio}
              aria-label="Ratio"
              aria-valuetext={figureRatioText}
              oninput={(e) => {
                previewingFigureRatio = true;
                onPreview({ figureRatio: Number(e.currentTarget.value) });
              }}
              onchange={(e) => commitFigureRatio(e.currentTarget.value)}
              onpointerup={(e) => commitFigureRatio(e.currentTarget.value)}
            />
          </InspectorRow>
        {/if}
        <!--
    The text rows read the label of a selected shape as well as a selected text: once a
    shape has a label, the shape is the only thing a click can select. The font family
    goes above the size, as the oracle has it.
  -->
        {#if can.text}
          <InspectorRow label="Font family">
            <InspectorFontPicker
              value={summary.fontFamily}
              open={openPicker === "font"}
              sceneFamilies={() => engine?.sceneFontFamilies() ?? []}
              stackOf={(id) => engine?.fontFamily(id) ?? "sans-serif"}
              onToggle={(open) => onOpenPicker(open ? "font" : null)}
              onPick={(id) => void pickFont(id)}
              onPreview={(id) => void previewFont(id)}
            />
          </InspectorRow>
          <FontSizeRow {summary} {run} />
        {/if}
        <!-- Ours: how heavy the letters are, how far apart and how wide. -->
        {#if can.text}
          <LetteringRows {summary} {onApply} {onPreview} />
        {/if}
        {#if summary.angle !== null && engine}
          <AngleRow angle={summary.angle} {run} />
        {/if}
        {#if can.text && can.textAlign}
          <InspectorRow label="Text align">
            <InspectorIconChoice
              ariaLabel="Text alignment"
              options={TEXT_ALIGNS}
              value={summary.textAlign}
              onPick={(v) => run((e) => e.setTextAlign(v))}
            />
          </InspectorRow>
        {/if}
        {#if can.verticalAlign}
          <InspectorRow label="Vertical align">
            <InspectorIconChoice
              ariaLabel="Vertical text alignment"
              options={VERTICAL_ALIGNS}
              value={summary.verticalAlign}
              onPick={(v) => run((e) => e.setVerticalAlign(v))}
            />
          </InspectorRow>
        {/if}
        {#if can.wrap}
          <InspectorRow label="Text wrap">
            <InspectorSegmented
              ariaLabel="Text wrap"
              options={TEXT_WRAPS}
              value={wrap}
              onPick={(v) => setWrap(v === "wrap" ? "wrap" : "grow")}
            />
          </InspectorRow>
        {/if}
        {#if can.arrowheads}
          <InspectorRow label="Arrowheads">
            <div class="arrowheads">
              {#each arrowheadSides as side (side.end)}
                <div
                  class="heads"
                  role="radiogroup"
                  aria-label={`${side.end === "start" ? "Start" : "End"} arrowhead`}
                >
                  {#each ARROWHEAD_KINDS as kind (kind)}
                    <button
                      type="button"
                      role="radio"
                      class:on={side.value === kind}
                      aria-checked={side.value === kind}
                      aria-label={`${side.end === "start" ? "Start" : "End"} ${ARROWHEAD_LABEL[kind]}`}
                      title={ARROWHEAD_LABEL[kind]}
                      onmousedown={(event) => event.preventDefault()}
                      onclick={() => setArrowhead(side.end, kind)}
                    >
                      <span class:flip={side.end === "start"}>{ARROWHEAD_GLYPH[kind]}</span>
                    </button>
                  {/each}
                </div>
              {/each}
            </div>
          </InspectorRow>
        {/if}
        <!--
    0 to 100 in tens, as the oracle's range is (`actionProperties.tsx@1118751f:984-994`).
    Dragging previews on the canvas and commits once on release, so a drag is one step
    of undo rather than one per notch.
  -->
        {#if can.opacity}
          <InspectorRow label={`Opacity — ${opacityText}`}>
            <input
              type="range"
              min={0}
              max={100}
              step={10}
              value={opacity}
              aria-label="Opacity"
              aria-valuetext={opacityText}
              oninput={(e) => {
                previewing = true;
                onPreview({ opacity: Number(e.currentTarget.value) });
              }}
              onchange={(e) => commitOpacity(e.currentTarget.value)}
              onpointerup={(e) => commitOpacity(e.currentTarget.value)}
            />
          </InspectorRow>
        {/if}
        <!-- Ours: the picture under the pen, while the scene she draws in has one. -->
        {#if can.tracing}
          <TracingRows place="draw" tracing={summary.tracing} {run} />
        {/if}
        <!-- Ours: what she draws next begins a piece of the scene, and the pause before it. -->
        {#if can.nextPiece}
          <PieceRows place="draw" pieces={summary.pieces} {run} />
        {/if}
      </PanelSection>
      <!--
        Ours: how the selection enters when its scene is played, its joint, how it keeps
        moving once it has arrived and what it does once (`AnimateRows.svelte`), and a
        scene's own timing (`docs/reference/playback.md`). The oracle animates nothing.
        Each row writes through the engine as one step, and reads `summary` back like
        every row above.
      -->
      {#if can.animate && summary.enter}
        <PanelSection
          id="animate"
          title="Animate"
          collapsed={collapsed.includes("animate")}
          onToggle={onToggleSection}
        >
          <!--
            Play and the slider first: the scene it is in. It used to be one button at the
            foot of a long section (`AnimateRows.svelte`, which is no longer handed it).
          -->
          {#if scenePlay?.scene}
            <ScenePlayRow
              frameId={scenePlay.scene.frameId}
              lengthMs={scenePlay.scene.lengthMs}
              playing={scenePlay.playing}
              at={scenePlay.at}
              onPlay={scenePlay.onPlay}
              onScrub={scenePlay.onScrub}
            />
          {/if}
          <!-- Which piece of its scene it is in, and the pause before it: when it comes. -->
          {#if can.pieceOf}
            <PieceRows place="selection" pieces={summary.pieces} {run} />
          {/if}
          <AnimateRows
            enter={summary.enter}
            wholeGroup={can.motionTogether}
            several={summary.count > 1}
            {run}
            {picking}
            {onPick}
            {shownAct}
            {onPreviewAct}
            {preview}
          />
        </PanelSection>
      {/if}
      {#if can.scene && summary.scene}
        <PanelSection
          id="scene"
          title="Scene"
          collapsed={collapsed.includes("scene")}
          onToggle={onToggleSection}
        >
          <!-- Play and a moment of it, then how long it lasts and what that comes from. -->
          {#if scenePlay?.scene}
            <ScenePlayRow
              frameId={scenePlay.scene.frameId}
              lengthMs={scenePlay.scene.lengthMs}
              playing={scenePlay.playing}
              at={scenePlay.at}
              onPlay={scenePlay.onPlay}
              onScrub={scenePlay.onScrub}
              turned={scenePlay.turned}
              onTurn={scenePlay.onTurn}
            />
          {/if}
          <SceneLengthRow scene={summary.scene} {run} />
          <!-- Its voice, for the one scene selected: the row a phone and a tablet show too. -->
          {#if voice && summary.scene.frameId}
            <InspectorRow label={SOUND_WORDS.title}>
              <SceneVoiceRow
                frameId={summary.scene.frameId}
                voice={voiceFor(voice.voices, summary.scene.frameId)}
                host={voice}
              />
            </InspectorRow>
          {/if}
          <!-- Its timing: the rows a phone and a tablet show too (`SceneRows.svelte`). -->
          <SceneRows scene={summary.scene} {run} />
          {#if summary.scene.frameId}
            <PieceRows place="scene" pieces={summary.pieces} {run} />
            <TracingRows place="scene" tracing={summary.tracing} {run} />
          {/if}
          <!--
            The flipbook: the next frame beside this one, empty or a copy of it, and the
            frame before ghosted under each to draw over (`docs/reference/playback.md` ›
            Flipbook). Only for one frame: the next frame is the next of that one.
          -->
          {#if summary.count === 1}
            <InspectorRow label="Flipbook">
              <div class="cels">
                <button
                  type="button"
                  onmousedown={(event) => event.preventDefault()}
                  onclick={() => onNextFrame(false)}>Add next frame</button
                >
                <button
                  type="button"
                  onmousedown={(event) => event.preventDefault()}
                  onclick={() => onNextFrame(true)}>Duplicate as next</button
                >
              </div>
            </InspectorRow>
          {/if}
          <label class="check">
            <input
              type="checkbox"
              checked={onionSkin}
              onchange={(event) => onToggleOnionSkin(event.currentTarget.checked)}
            />
            <span>{ANIMATE_WORDS.scene.before}</span>
          </label>
          {#if onPlayScenes}
            <button
              type="button"
              class="play-here"
              onmousedown={(event) => event.preventDefault()}
              onclick={() => onPlayScenes(true)}
            >
              ▶ Play from here
            </button>
          {/if}
        </PanelSection>
      {/if}
      {#if hasArrange}
        <PanelSection
          id="arrange"
          title="Arrange"
          collapsed={collapsed.includes("arrange")}
          onToggle={onToggleSection}
        >
          {#if can.layers && engine}
            <InspectorRow label="Layers">
              <InspectorIconRow
                buttons={[
                  {
                    label: `Send to back (${zOrderShortcut("back")})`,
                    icon: "sendToBack",
                    onPick: () => run((e) => e.reorderSelection("back")),
                  },
                  {
                    label: `Send backward (${zOrderShortcut("backward")})`,
                    icon: "backward",
                    onPick: () => run((e) => e.reorderSelection("backward")),
                  },
                  {
                    label: `Bring forward (${zOrderShortcut("forward")})`,
                    icon: "forward",
                    onPick: () => run((e) => e.reorderSelection("forward")),
                  },
                  {
                    label: `Bring to front (${zOrderShortcut("front")})`,
                    icon: "bringToFront",
                    onPick: () => run((e) => e.reorderSelection("front")),
                  },
                ]}
              />
            </InspectorRow>
          {/if}
          {#if can.mirror && engine}
            <InspectorRow label="Mirror">
              <InspectorIconRow
                buttons={[
                  {
                    label: "Flip horizontally",
                    icon: "flipHorizontal",
                    onPick: () => run((e) => e.flipSelection("horizontal")),
                  },
                  {
                    label: "Flip vertically",
                    icon: "flipVertical",
                    onPick: () => run((e) => e.flipSelection("vertical")),
                  },
                ]}
              />
            </InspectorRow>
          {/if}
          <!--
    Shown from two elements up, and also for a single selection that is already a
    group, which is the only way to ungroup one.
  -->
          {#if engine && (summary.count >= 2 || summary.isGroup)}
            <InspectorRow label="Group">
              <InspectorIconRow
                buttons={[
                  {
                    label: "Group selection",
                    icon: "group",
                    onPick: () => run((e) => e.groupSelection()),
                  },
                  {
                    label: "Ungroup selection",
                    icon: "ungroup",
                    onPick: () => run((e) => e.ungroupSelection()),
                  },
                ]}
              />
            </InspectorRow>
          {/if}
          {#if can.align && engine}
            <InspectorRow label="Align">
              <InspectorIconRow
                buttons={[
                  {
                    label: "Align left",
                    icon: "alignLeft",
                    onPick: () => run((e) => e.alignSelection("left")),
                  },
                  {
                    label: "Align horizontal centres",
                    icon: "alignCenterX",
                    onPick: () => run((e) => e.alignSelection("centerX")),
                  },
                  {
                    label: "Align right",
                    icon: "alignRight",
                    onPick: () => run((e) => e.alignSelection("right")),
                  },
                  {
                    label: "Align top",
                    icon: "alignTop",
                    onPick: () => run((e) => e.alignSelection("top")),
                  },
                  {
                    label: "Align vertical centres",
                    icon: "alignCenterY",
                    onPick: () => run((e) => e.alignSelection("centerY")),
                  },
                  {
                    label: "Align bottom",
                    icon: "alignBottom",
                    onPick: () => run((e) => e.alignSelection("bottom")),
                  },
                ]}
              />
            </InspectorRow>
          {/if}
          {#if can.distribute && engine}
            <InspectorRow label="Distribute">
              <InspectorIconRow
                buttons={[
                  {
                    label: "Distribute horizontally",
                    icon: "distributeX",
                    onPick: () => run((e) => e.distributeSelection("x")),
                  },
                  {
                    label: "Distribute vertically",
                    icon: "distributeY",
                    onPick: () => run((e) => e.distributeSelection("y")),
                  },
                ]}
              />
            </InspectorRow>
          {/if}
        </PanelSection>
      {/if}
    </div>
  {/if}
</aside>

<style>
  .panel {
    position: absolute;
    /*
      The panel's place: under the header, or under the tool bar's own row when the top
      bar has one (`draw-chrome.css`'s `--chrome-panel-top`).
    */
    top: var(--chrome-panel-top, 66px);
    left: 14px;
    /* A desktop's; a tablet's and a phone's keep the narrower one (`draw-chrome.css`). */
    width: var(--chrome-panel-width, 264px);
    padding: 14px;
    border-radius: var(--r-lg);
    /* Down to the zoom bar, which stands on the board's lower edge: 58px to its top, and
       10px of board between the two. */
    max-height: calc(100% - 68px - var(--chrome-panel-top, 66px) - var(--chrome-bottom, 0px));
    overflow-y: auto;
    z-index: 15;
    transition: opacity 0.15s ease;
  }

  /* A tablet's and a phone's board tab: the left edge is their style chrome's. */
  .panel.right {
    top: 64px;
    left: auto;
    right: 12px;
    max-height: calc(100% - 120px - var(--chrome-bottom, 0px));
  }

  /*
    A phone's ends over its dock (`draw-chrome.css` › `.mobile-dock`), as far from the tool
    bar as it starts under the header, 12px: the bar is 54px tall and stands 6px off the
    bottom of the screen, and off what the screen keeps for itself there.
  */
  :global(.draw-chrome.phone) .panel.right {
    max-height: calc(100% - 64px - 72px - env(safe-area-inset-bottom));
  }

  /* What is brought into sight stops under the row that stays. */
  .panel:has(> .tabs.finger) {
    scroll-padding-top: 70px;
  }

  /* The two tabs as one control: a sunk track, and the tab she is on raised out of it. */
  .tabs {
    display: flex;
    gap: 2px;
    margin-bottom: 14px;
    padding: 2px;
    border-radius: 10px;
    background: var(--track);
  }

  .tabs button {
    height: 28px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
  }

  .tabs [role="tab"] {
    flex: 1 1 0;
    min-width: 0;
    padding: 0 8px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tabs [role="tab"]:hover {
    color: var(--fg-strong);
  }

  .tabs [role="tab"].on {
    background: var(--raised);
    color: var(--fg-strong);
    font-weight: 600;
    box-shadow:
      0 0 0 1px var(--glass-ring),
      0 1px 2px rgba(0, 0, 0, 0.14);
  }

  .tabs .close {
    flex: none;
    width: 28px;
    padding: 0;
    font-size: 15px;
  }

  /* On a phone, with undo and redo in the row: a finger's size, not a pointer's. */
  .tabs.finger button {
    height: 40px;
  }

  /*
    And there however far the panel is rolled: the strip that has them is under it. Out to
    the panel's edges, over its padding, with the panel's own colour behind the row: what is
    rolled away goes by neither above it nor beside it.
  */
  .tabs.finger {
    position: sticky;
    top: -14px;
    z-index: 1;
    margin: -14px -14px 0;
    padding: 16px 16px 14px;
    border-radius: 0;
    background: var(--chrome);
  }

  .tabs.finger::before {
    content: "";
    position: absolute;
    inset: 14px 14px 12px;
    z-index: -1;
    border-radius: 10px;
    background: var(--track);
  }

  .tabs.finger .close {
    display: grid;
    place-items: center;
    width: 36px;
  }

  .tabs .close:hover {
    background: var(--raised);
    color: var(--fg-strong);
  }

  .tabs button:focus-visible,
  .board:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .board {
    border-radius: var(--r-sm);
  }

  input[type="range"] {
    width: 100%;
    accent-color: var(--accent);
  }

  .play-here {
    width: 100%;
    height: 30px;
    margin-bottom: 14px;
    border: none;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .play-here:hover,
  .cels button:hover {
    background: var(--bg-hover);
  }

  /* Not `.flip`: that is the arrowhead's mirrored glyph below, and it mirrored these. */
  .cels {
    display: grid;
    gap: 4px;
  }

  .cels button {
    height: 30px;
    border: none;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
  }

  .check {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin-bottom: 14px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--ink);
    cursor: pointer;
  }

  .check input {
    flex: none;
    width: 14px;
    height: 14px;
    margin: 1px 0 0;
    accent-color: var(--accent);
  }

  .cels button:focus-visible,
  .check input:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .play-here:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .arrowheads {
    display: grid;
    gap: 4px;
  }

  .heads {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    padding: 2px;
    background: var(--track);
    border-radius: 10px;
  }

  .heads button {
    flex: 1 1 22px;
    min-width: 22px;
    height: 26px;
    padding: 0;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--fg-strong);
    font-size: 13px;
    line-height: 1;
    cursor: pointer;
  }

  .heads button:hover {
    background: var(--raised);
  }

  .heads button.on {
    background: var(--fill);
    color: #ffffff;
  }

  .polygon-toggle {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border-radius: var(--r-sm);
    border: none;
    background: var(--track);
    color: var(--ink);
    cursor: pointer;
  }

  .polygon-toggle.on {
    color: var(--accent-text);
    background: var(--accent-subtle);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  /* The start head points the other way, so the same glyph is mirrored rather than
     carried as a second set of icons. */
  .flip {
    display: inline-block;
    transform: scaleX(-1);
  }

  .preset-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .preset-chip {
    display: flex;
    align-items: center;
    height: 26px;
    padding: 0 10px;
    border-radius: var(--r-full);
    border: none;
    background: var(--track);
    color: var(--fg-strong);
    font-size: 12px;
    font-weight: 500;
    font-family: inherit;
    cursor: pointer;
    max-width: 120px;
  }

  .preset-chip:hover {
    background: var(--bg-hover);
  }

  .preset-chip > button {
    background: none;
    border: none;
    color: inherit;
    font: inherit;
    padding: 0;
    cursor: pointer;
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
    max-width: 70px;
  }

  .preset-chip--user {
    padding-inline-end: 2px;
    gap: 2px;
  }

  .preset-chip__action {
    color: var(--muted);
    font-size: 10px;
    line-height: 1;
    padding: 2px 3px;
    border-radius: 8px;
  }

  .preset-chip__action:hover {
    background: var(--bg);
    color: var(--fg-strong);
  }

  .preset-chip--add {
    font-weight: 700;
    color: var(--accent-text);
    justify-content: center;
    width: 26px;
    padding: 0;
  }

  .preset-rename {
    height: 26px;
    width: 90px;
    padding: 0 6px;
    border-radius: 13px;
    border: 1px solid var(--accent);
    font-size: 11px;
    font-family: inherit;
    color: var(--ink);
    background: var(--surface);
  }
</style>
