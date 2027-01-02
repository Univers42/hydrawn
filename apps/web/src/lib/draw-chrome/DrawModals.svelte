<script lang="ts">
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { DrawElementDto, OsidrawFile } from "@drawnosaurus/contract";
  import type { Template } from "../templates/index.ts";
  import type { ConnectionStatus, PeerCursor } from "../realtime/realtimeClient.ts";
  import type { ChosenProfile } from "../realtime/collabProfile.ts";
  import type { MenuElementInfo } from "./menu.ts";
  import type { Command } from "./commandPalette.ts";
  import DrawExportModal from "./DrawExportModal.svelte";
  import DrawMermaidModal from "./DrawMermaidModal.svelte";
  import DrawAiModal from "./DrawAiModal.svelte";
  import DrawTemplatesModal from "./DrawTemplatesModal.svelte";
  import DrawShareModal from "./DrawShareModal.svelte";
  import DrawPublicShareModal from "./DrawPublicShareModal.svelte";
  import DrawAiConnectModal from "./DrawAiConnectModal.svelte";
  import type { AiLinkState } from "../ai/aiLink.ts";
  import type { Trouble } from "../host/feature.ts";
  import { takeAnswer } from "../ai/keptAnswer.ts";
  import { tabStorage } from "../reloadGate.ts";
  import DrawShortcutsDialog from "./DrawShortcutsDialog.svelte";
  import DrawCommandPalette from "./DrawCommandPalette.svelte";
  import DrawContextMenu from "./DrawContextMenu.svelte";
  import type { ClipboardFormatName } from "@osionos/draw-engine/types";
  import { BROWSER_MODE } from "../mode.ts";
  import VectorizeDialog from "./VectorizeDialog.svelte";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import DrawVideoModal from "./DrawVideoModal.svelte";
  import type { VideoAnswers } from "../video/newVideo.ts";
  import type { Sentence } from "../video/script.ts";

  let {
    engine,
    darkInk = false,
    onDark = false,
    slug = "",
    peers = [],
    writable = [],
    onWritePrivately,
    connectionStatus = "disconnected",
    secret = null,
    profile = null,
    named = true,
    onProfile,
    onShareLive,
    menu = $bindable(null),
    phone = false,
    showMainMenu = $bindable(false),
    showExport = $bindable(false),
    showMermaid = $bindable(false),
    showAi = $bindable(false),
    showTemplates = $bindable(false),
    showVideo = $bindable(false),
    onMakeVideo = () => {},
    showShare = $bindable(false),
    showAiConnect = $bindable(false),
    aiLink = { status: "off" },
    aiCode = "",
    aiTrouble = null,
    onAiTurnOn = () => {},
    onAiTurnOff = () => {},
    onAiAllow = () => {},
    onAiDeny = () => {},
    onAiNewCode = () => {},
    aiWebTools = null,
    onAiWebTools = () => {},
    showShortcuts = $bindable(false),
    showClear = $bindable(false),
    showPalette = $bindable(false),
    paletteCommands = [],
    paletteRecentId = null,
    vectorizeId = $bindable(null),
    onInsertMermaid,
    onInsertTemplate,
    onEditEmbedLink,
    onCopyStyles,
    onCopyToClipboard,
    onFit,
    onOpenBoard,
    onTracePicture,
    onUntrace,
    onDoneTracing,
    onTurnScene,
    sceneTurned,
    onAddToLibrary,
    onPaletteRun,
    onPicturesRead,
  }: {
    engine: DrawEngine | null;
    /** The canvas draws its ink for a dark sheet (`ink.ts`): an export is the dark picture. */
    darkInk?: boolean;
    /** The sheet is dark and a colour on it is painted as it is stored. */
    onDark?: boolean;
    slug?: string;
    peers?: PeerCursor[];
    /** Which of them can be written to privately, by id, and the way there. */
    writable?: readonly string[];
    onWritePrivately?: ((id: string) => void) | undefined;
    connectionStatus?: ConnectionStatus;
    /** The public build's: the drawing's secret, when it is shared. */
    secret?: Uint8Array | null;
    /** Who this person is to the others, and what to do when they change it. */
    profile?: ChosenProfile | null;
    /** Whether they ever chose a name; until then the Share dialog asks for one. */
    named?: boolean;
    onProfile?: (chosen: ChosenProfile) => void;
    /** The public build's: "Share live", which mints the secret and writes the first copy. */
    onShareLive?: () => Promise<string>;
    menu: {
      x: number;
      y: number;
      element: MenuElementInfo | null;
      tracing: { id: string; inHand: boolean } | null;
      unlockAll: boolean;
    } | null;
    showMainMenu: boolean;
    showExport: boolean;
    showMermaid: boolean;
    /** "Draw with your AI…": its answer is placed as a Mermaid diagram's is. */
    showAi: boolean;
    showTemplates: boolean;
    /** "New video": a script and a shape, made into scenes by the surface. */
    showVideo?: boolean;
    onMakeVideo?: (sentences: Sentence[], answers: VideoAnswers, film: string | null) => void;
    showShare: boolean;
    /** "Connect your AI": the dialog, the link as it stands, and what its buttons do. */
    showAiConnect?: boolean;
    aiLink?: AiLinkState;
    aiCode?: string;
    /** Why what the dialog turns on did not come, when it did not. */
    aiTrouble?: Trouble | null;
    onAiTurnOn?: () => void;
    onAiTurnOff?: () => void;
    onAiAllow?: () => void;
    onAiDeny?: () => void;
    onAiNewCode?: () => void;
    /** WebMCP: null where the browser has no agent of its own to offer the tools to. */
    aiWebTools?: { on: boolean } | null;
    onAiWebTools?: (on: boolean) => void;
    /** The canvas menu is a phone's: no keys to print, and the bars under it. */
    phone?: boolean;
    showShortcuts: boolean;
    /** "Reset the canvas" is asking whether to. */
    showClear?: boolean;
    showPalette: boolean;
    paletteCommands?: Command[];
    /** The one command the palette remembers, owned by the surface so it survives this
     *  dialog closing (`CommandPalette.tsx@1118751f:85` keeps it outside the dialog too). */
    paletteRecentId?: string | null;
    /** The image the Vectorize dialog is open for. Bound, like every other modal flag
     *  here, so the palette's command can open it as well as the context menu's row. */
    vectorizeId?: string | null;
    onInsertMermaid: (elements: DrawElementDto[]) => void;
    /** Puts a template into the open drawing; false when the engine did not take it. */
    onInsertTemplate: (
      file: OsidrawFile,
      template: Template,
      stands: () => boolean,
    ) => Promise<boolean>;
    onEditEmbedLink: (id: string) => void;
    onCopyStyles: () => void;
    /** Copy as a picture to the clipboard; the engine decides what, this reports how. */
    onCopyToClipboard: (format: ClipboardFormatName) => void;
    /** Waits until no picture is still to be read for the lines it is drawn along. */
    onPicturesRead?: () => Promise<void> | undefined;
    /** Shift+1, measured against the chrome where it is now. */
    onFit: () => void;
    /** The canvas menu's "Scenes…": the panel's board tab. */
    onOpenBoard: () => void;
    /** The canvas menu's "Trace over this picture", on the picture it was opened on. */
    onTracePicture: (id: string) => void;
    /** And its rows on one that is traced: an ordinary picture again, or let go of. */
    onUntrace: (id: string) => void;
    onDoneTracing: () => void;
    /** The scene menu's row that turns it over, and whether scene `id` is. */
    onTurnScene: (id: string) => void;
    sceneTurned: (id: string) => boolean;
    /** Keeps the selection in the library. Unset where the host keeps none. */
    onAddToLibrary?: (() => void) | undefined;
    onPaletteRun: (id: string) => void;
  } = $props();

  let templates = $state<ReturnType<typeof DrawTemplatesModal>>();

  /** She closed it, or placed what was in it: the next one opens empty. */
  function closeAi(): void {
    showAi = false;
    takeAnswer(tabStorage());
  }

  /**
   * One Escape handler for every layer instead of one inside each dialog. These stack
   * — export and mermaid are opened *from* the main menu — so the key has to dismiss
   * the topmost one, and a rule that lives in five places drifts. Innermost first;
   * with nothing open the event is left alone for the canvas.
   */
  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;

    if (menu) menu = null;
    else if (vectorizeId) vectorizeId = null;
    else if (showPalette) showPalette = false;
    else if (showExport) showExport = false;
    else if (showMermaid) showMermaid = false;
    else if (showAi) closeAi();
    else if (showTemplates) showTemplates = templates?.back() ?? false;
    else if (showVideo) showVideo = false;
    else if (showShare) showShare = false;
    else if (showAiConnect) showAiConnect = false;
    else if (showShortcuts) showShortcuts = false;
    else if (showMainMenu) showMainMenu = false;
    else return;

    event.preventDefault();
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if showExport}
  <DrawExportModal {engine} {darkInk} {onPicturesRead} onClose={() => (showExport = false)} />
{/if}

{#if showMermaid}
  <DrawMermaidModal onInsert={onInsertMermaid} onClose={() => (showMermaid = false)} />
{/if}

{#if showAi}
  <DrawAiModal onInsert={onInsertMermaid} onClose={closeAi} />
{/if}

{#if showTemplates}
  <DrawTemplatesModal
    bind:this={templates}
    onInsert={onInsertTemplate}
    onClose={() => (showTemplates = false)}
  />
{/if}

{#if showVideo && engine}
  {@const live = engine}
  <DrawVideoModal
    targetMs={(words) => live.targetMs(words)}
    onMake={onMakeVideo}
    onClose={() => (showVideo = false)}
  />
{/if}

{#if showShare}
  <!-- Two Share dialogs, one per build: the server's offers the links it can serve, and
       the public build's the one link the online copy and the relay make. The mode is
       read here, so each build carries only its own dialog. -->
  {#if BROWSER_MODE}
    <DrawPublicShareModal
      {slug}
      {secret}
      onShare={onShareLive}
      {profile}
      {named}
      {onProfile}
      onClose={() => (showShare = false)}
    />
  {:else}
    <DrawShareModal
      {slug}
      {peers}
      {writable}
      onWrite={onWritePrivately}
      {connectionStatus}
      {profile}
      {named}
      {onProfile}
      onClose={() => (showShare = false)}
    />
  {/if}
{/if}

{#if showAiConnect}
  <DrawAiConnectModal
    link={aiLink}
    code={aiCode}
    trouble={aiTrouble}
    onTurnOn={onAiTurnOn}
    onTurnOff={onAiTurnOff}
    onAllow={onAiAllow}
    onDeny={onAiDeny}
    onNewCode={onAiNewCode}
    webTools={aiWebTools}
    onWebTools={onAiWebTools}
    onClose={() => (showAiConnect = false)}
  />
{/if}

{#if showShortcuts}
  <DrawShortcutsDialog onClose={() => (showShortcuts = false)} />
{/if}

{#if showClear}
  <!-- `ActiveConfirmDialog.tsx@1118751f:20-31`, words from `locales/en.json@1118751f:272,487-489`. -->
  <ConfirmDialog
    title="Clear canvas"
    message="This will clear the whole canvas. Are you sure?"
    onCancel={() => (showClear = false)}
    onConfirm={() => {
      showClear = false;
      engine?.clear();
    }}
  />
{/if}

{#if showPalette}
  <DrawCommandPalette
    commands={paletteCommands}
    recentId={paletteRecentId}
    onRun={onPaletteRun}
    onClose={() => (showPalette = false)}
  />
{/if}

{#if vectorizeId}
  <VectorizeDialog {engine} imageId={vectorizeId} {onDark} onClose={() => (vectorizeId = null)} />
{/if}

{#if menu}
  <DrawContextMenu
    {phone}
    x={menu.x}
    y={menu.y}
    element={menu.element}
    tracing={menu.tracing}
    sceneTurned={menu.element?.sceneId ? sceneTurned(menu.element.sceneId) : false}
    onTurnScene={(id) => {
      menu = null;
      onTurnScene(id);
    }}
    unlockAll={menu.unlockAll}
    onPickArrowhead={(patch) => {
      engine?.setArrowheads(patch);
      menu = menu?.element?.linear
        ? { ...menu, element: { ...menu.element, linear: { ...menu.element.linear, ...patch } } }
        : menu;
    }}
    onRun={(action) => {
      if (engine && menu) action(engine, engine.screenToWorld(menu.x, menu.y));
      menu = null;
    }}
    onCopyStyles={() => {
      menu = null;
      onCopyStyles();
    }}
    onCopyToClipboard={(format) => {
      // The menu closes first, exactly as every other row does: a copy is asynchronous, and
      // a menu that stayed up over the canvas would hide the notice the copy reports.
      menu = null;
      onCopyToClipboard(format);
    }}
    onFit={() => {
      menu = null;
      onFit();
    }}
    onOpenBoard={() => {
      menu = null;
      onOpenBoard();
    }}
    onEditLink={(id) => {
      menu = null;
      onEditEmbedLink(id);
    }}
    onVectorize={(id) => {
      menu = null;
      vectorizeId = id;
    }}
    onTrace={(id) => {
      menu = null;
      onTracePicture(id);
    }}
    onUntrace={(id) => {
      menu = null;
      onUntrace(id);
    }}
    onDoneTracing={() => {
      menu = null;
      onDoneTracing();
    }}
    onAddToLibrary={onAddToLibrary &&
      (() => {
        menu = null;
        onAddToLibrary();
      })}
    onClose={() => {
      menu = null;
    }}
  />
{/if}
