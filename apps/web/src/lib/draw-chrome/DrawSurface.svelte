<script lang="ts">
  import { onDestroy, onMount, setContext, tick, untrack } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { DrawCanvas } from "@osionos/draw-engine/svelte";
  import { screenToWorld, worldToScreen } from "@osionos/draw-engine/cameraMath";
  import { EMPTY_SELECTION_STYLE, LIGHT_THEME } from "@osionos/draw-engine/types";
  import type {
    ActPatch,
    Camera,
    ClipboardFormatName,
    DrawTheme,
    DrawTool,
    EraserMode,
    FigureParams,
    FrameRenameRequest,
    Scene,
    StylePatch,
    TextEditRequest,
    SceneBox,
    TurnedScene,
    VoiceFacts,
  } from "@osionos/draw-engine/types";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { DrawPeer, FilmFacts } from "@osionos/draw-engine/types";
  import { cursorForTool } from "./style.ts";
  import { coveredBy, measureViewportOffsets } from "./viewportOffsets.ts";
  import {
    animateCamera,
    boundsOf,
    fitCamera,
    flight,
    focusCamera,
    naturalZoom,
    persistFocusModePreference,
    readFocusModePreference,
    setCameraExact,
    zoomReadout,
    type CameraAnimation,
    type CameraLike,
  } from "./camera.ts";
  import { ViewKeeper } from "./keptView.ts";
  import { readLayout } from "./layoutKeys.ts";
  import { BACK_WORDS } from "./backWords.ts";
  import { escapeStep } from "./escapeOrder.ts";
  import {
    NONE_TURNED,
    NONE_TURNING,
    TURN_MS,
    allTurned,
    anyTurned,
    cardTakes,
    cardToTurnBack,
    cardsOf,
    isCardClick,
    isSecondPress,
    isTurned,
    mayMoveScenes,
    turnAll,
    turnOne,
    BUTTON,
    turners,
    turningNow,
    turnsAsOne,
    underCards,
    roomToWrite,
    WRITING,
    type CardClick,
    type Part,
    type Turned,
  } from "./sceneBacks.ts";
  import { cameClose, viewToGoBackTo, type WritingView } from "./writingView.ts";
  import { ANIMATE_WORDS } from "./animateWords.ts";
  import { animateKey, choiceRowOf, sceneMeant, sceneStep, type AnimateRow } from "./filmKeys.ts";
  import { FIND_WORDS } from "./findWords.ts";
  import { boardPalette, followLink, goToMenu } from "./paletteBoard.ts";
  import type { PaletteMore } from "./paletteMore.ts";
  import {
    CHAT_PLACE,
    focusWhenThere,
    ofTheBoard,
    placeControl,
    placeHeading,
  } from "./panelPlaces.ts";
  import type { PanelPlace } from "./panelPlaces.ts";
  import { modalOpen, watchModal } from "./modalWatch.ts";
  import { reportFromHere } from "./reportIssue.ts";
  import { BOARD, boardTakesKeys, keysHome, overlayOpen } from "./keysHome.ts";
  import { giveKeysBack } from "./textEditor.ts";
  import {
    PRESENT_MARGIN,
    filmStep,
    presentKey,
    slideMargin,
    slideNotes,
    slidesFromScene,
    slidesOfFilm,
    stepSlideIndex,
    type Blank,
    type PresentAction,
    type Slide,
    type SlideElement,
  } from "./presentation.ts";
  import {
    REMOTE_CARD,
    keyForRemote,
    nextStop,
    presentRun,
    remoteFocus,
    remoteKey,
    type RemoteCardUp,
  } from "./presentRun.ts";
  import { remoteOffered, remoteShow } from "../remote/remoteRules.ts";
  import { REMOTE_WORDS } from "../remote/remoteSays.ts";
  import { RENAME_WORDS } from "./renameTitle.ts";
  import type { DeskState, RemoteDesk } from "../remote/remoteDesk.ts";
  import type { ShowView } from "../remote/remoteHost.ts";
  import DrawRemoteCard from "./DrawRemoteCard.svelte";
  import DrawPresentBar from "./DrawPresentBar.svelte";
  import DrawFollowNotice from "./DrawFollowNotice.svelte";
  import PickHint from "./PickHint.svelte";
  import {
    IDLE_PICK,
    applyPick,
    cancelPick,
    holdPick,
    pickCursor,
    pickHint,
    pickLeave,
    pickPose,
    pickRefusal,
    pickWarning,
    pressPick,
    releasePick,
    resumePick,
    selectionPick,
    settlePick,
    startPick,
    swallowsDoubleClick,
    type PickRequest,
    type PickState,
  } from "./canvasPick.ts";
  import { keptPose, sceneToPlay, type AnimateHost, type ScenePlayHost } from "./animateRows.ts";
  import ShapeStrip from "./ShapeStrip.svelte";
  import { isLinearType, switchKey, switchPanelAt, switchTypes } from "./shapeSwitch.ts";
  import type { ConversionType } from "@osionos/draw-engine/types";
  import { INK_SHOWN, withOneInk } from "./ink.ts";
  import { DRAW_WORDS } from "./drawWords.ts";
  import { CLOSING_PRESS, onceBoardHeard } from "./closingPress.ts";
  import { bootPen, persistPenPrefs, readPenPrefs, type PenPrefs } from "./penOptions.ts";
  import { BOARD_ASKS, type BoardAsks } from "./boardAsks.ts";
  import EyeDropper from "./EyeDropper.svelte";
  import { eyeDropPatch } from "./eyeDropper.ts";
  import { TRACE_WORDS } from "./traceWords.ts";
  import { PIECE_WORDS, pieceSays } from "./pieces.ts";
  import {
    chromeForMode,
    DEFAULT_GRID_PREFERENCE,
    DEFAULT_INK,
    persistCanvasBackground,
    persistThemePreference,
    persistGridPreference,
    persistObjectsSnapPreference,
    pickGridMode,
    persistDynamicSizePreference,
    readCanvasBackground,
    readDynamicSizePreference,
    readGridPreference,
    readObjectsSnapPreference,
    readOnionSkinPreference,
    persistOnionSkinPreference,
    paintedTheme,
    readThemePreference,
    resolveThemeMode,
    themeFromCss,
    toggleObjectsSnap,
    type DrawChromeTheme,
    type GridPreference,
    type SnapModes,
    type ThemeMode,
    type ThemePreference,
  } from "./theme.ts";
  import { menuElementFromSelection, type MenuElementInfo } from "./menu.ts";
  import {
    buildCommands,
    withoutKeys,
    type PaletteHost,
    type PaletteSelection,
  } from "./commandPalette.ts";
  import { looksLikeMermaid, mermaidToElements, sceneJson } from "../mermaid/importMermaid.ts";
  import {
    BUILTIN_PRESETS,
    allPresets,
    deleteUserPreset,
    persistUserPresets,
    pickStyleFields,
    presetPatch,
    readUserPresets,
    renameUserPreset,
    saveUserPreset,
    type StylePreset,
  } from "./stylePresets.ts";
  import { migrateLegacyStickyJson } from "../notes/stickyNotes.ts";
  import { EraserTrail } from "../eraser/eraserTrail.ts";
  import {
    bootEraser,
    nextKind,
    nextSize,
    pickEraserMode,
    pickEraserSize,
    readEraserPrefs,
    sizeName,
    type EraserPrefs,
    type EraserState,
  } from "../eraser/eraserOptions.ts";
  import {
    EMBED_ALLOW,
    EMBED_REFERRER_POLICY,
    frameInnerStyle,
    frameSrc,
    frameStyle,
    isClick,
    isFrameCentre,
    oncePerFrame,
    framesToMount,
    parseEmbedFrames,
    playMessage,
    sandboxFor,
    CHAT_PANEL_URL,
    hostPanelOf,
    hostPanelStyle,
    type EmbedFrame,
  } from "./embed.ts";
  import DrawEmbedModal from "./DrawEmbedModal.svelte";
  import {
    IMAGE_ACCEPT,
    describeRejection,
    downscaleImageFile,
    imagesFrom,
    prepareImageFile,
    readImageFile,
  } from "./imageFile.ts";
  import {
    EVERYONE,
    RealtimeChannel,
    peopleOf,
    type ConnectionStatus,
    type Peer,
    type PeerCursor,
  } from "../realtime/realtimeClient.ts";
  import {
    claimSelection,
    previewInterval,
    resolvePeers,
    type Claims,
    type ResolvedPeer,
  } from "../realtime/peerClaims.ts";
  import { syncPeerLasers } from "../realtime/peerLaser.ts";
  import { SMALL_ROOM, previewPace } from "../realtime/roomPacing.ts";
  import {
    DEFAULT_SHAPE,
    PROFILE_COLORS,
    keepChosenProfile,
    profileStore,
    readChosenProfile,
    type ChosenProfile,
  } from "../realtime/collabProfile.ts";
  import { isInvited, rememberJoined, tabStore } from "../realtime/invite.ts";
  import { liveKeyFor } from "../realtime/liveRoom.ts";
  import { importRoomKey } from "../realtime/roomCrypto.ts";
  import { HeldBackBytes } from "../realtime/heldBack.ts";
  import { OwedToCopy } from "../realtime/owedToCopy.ts";
  import { LiveSceneBroadcaster, remotePatchToSceneEvent } from "../realtime/liveBroadcast.ts";
  import type { StampedElement, ScenePatch } from "../autosave/sceneDiff.ts";
  import { liveLabel, type SaveLine } from "./status.ts";
  import type { AiLink, AiLinkState } from "../ai/aiLink.ts";
  import type { AiPointer } from "../ai/aiPointer.ts";
  import type { WebToolsSwitch } from "../ai/webTools.ts";
  import { readWebToolsPreference } from "../ai/webToolsPreference.ts";
  import { aiChip, aiConnectOffered as aiConnectIsOffered } from "./aiConnect.ts";
  import { relayWsUrl } from "../config.ts";
  import { liveSocketUrl } from "../realtime/realtimeProtocol.ts";
  import { sameSecret } from "../sharing/secret.ts";
  import type { SharedLine } from "../sharing/status.ts";
  import DrawHeader from "./DrawHeader.svelte";
  import DrawMainMenu from "./DrawMainMenu.svelte";
  import { downloadBlob } from "./download.ts";
  import DrawToolbar from "./DrawToolbar.svelte";
  import { getBoardHost } from "../board/host.ts";
  import { feature, troubleWith, type Trouble } from "../host/feature.ts";
  import GitHubLink from "./GitHubLink.svelte";
  import WelcomeHints from "./WelcomeHints.svelte";
  import WelcomeTemplates from "./WelcomeTemplates.svelte";
  import { welcomeVisible } from "./welcomeHints.ts";
  import DrawMobileToolbar from "./DrawMobileToolbar.svelte";
  import EraserMenu from "./EraserMenu.svelte";
  import DrawMobileActions from "./DrawMobileActions.svelte";
  import DrawTabletActions from "./DrawTabletActions.svelte";

  import { FILM_UI, type FilmUI } from "./filmUi.ts";
  import { FILMS_WORDS as fw } from "./filmsWords.ts";
  import {
    filmsOf,
    resolveCurrent,
    followSelection,
    filmsMeant,
    scenesMeant,
    filmOfScene,
    freeName,
    readKeptFilm,
    keepFilm,
    isNamed,
    sceneAt,
    type KeptFilm,
    type Film,
    type FilmName,
  } from "./films.ts";
  import { tagged } from "./sceneBacks.ts";
  import FilmMenu from "./FilmMenu.svelte";
  import FilmSplit from "./FilmSplit.svelte";
  import DrawInspector from "./DrawInspector.svelte";
  import RecordingPill from "./RecordingPill.svelte";
  import PanelChat from "./PanelChat.svelte";
  import ExportProgress from "./ExportProgress.svelte";
  import { decodeSound, exportFilm, type FilmFormat } from "../export/boardExport.ts";
  import { filmCan } from "../export/encoders.ts";
  import type { DownloadHost, FilmPicks } from "../export/filmChoice.ts";
  import { FilmDownload, type FilmReady, type FilmState } from "../export/filmDownload.ts";
  import { filmFile, filmLayout, type FilmFile } from "../export/filmFile.ts";
  import { FIRST_PICKS } from "../export/filmChoice.ts";
  import { SOUND_RATE } from "../export/filmSound.ts";
  import { FILM_WORDS } from "../export/words.ts";
  import { browserRecordingSession } from "../recording/boardRecording.ts";
  import { UNSAVED, type RecordingSession, type RecordingState } from "../recording/session.ts";
  import {
    browserChatSession,
    browserNotices,
    forgetEarlierChats,
    tellSeen,
  } from "../chat/boardChat.ts";
  import type { AwayNotices, NoticeSwitch } from "../chat/away.ts";
  import { CHAT_BOX, chatChord, chatPress, showsPreview } from "../chat/chatButton.ts";
  import { makePageKeys } from "../chat/pairKey.ts";
  import { CHAT_WORDS } from "../chat/words.ts";
  import { browserLibrarySession, type LibraryHost } from "../library/boardLibrary.ts";
  import { LIBRARY_WORDS } from "../library/words.ts";
  import type { LibraryStore } from "../library/libraryStore.ts";
  import type { LibrarySession, LibraryState } from "../library/session.ts";
  import {
    ScenePlayer,
    scenesToPlay,
    untilReady,
    type PlayerScene,
    type PlayerState,
  } from "./scenePlayer.ts";
  import { NO_PREVIEW, type AnimatePreview, type PreviewState } from "./animatePreview.ts";
  import { boardPreview, type PreviewHost } from "./previewHost.ts";
  import { arrowGoesOn, rowTakesKey } from "./choiceRow.ts";
  import { showBusy } from "./showBusy.ts";
  import { browserFullscreen, showFullscreen } from "./showFullscreen.ts";
  import { HeldNotes } from "../video/heldNotes.ts";
  import { followingName, rewordedNotice, type Reworded } from "../video/reworded.ts";
  import { VIDEO_WORDS } from "../video/words.ts";
  import { SceneScrub, sameSelection, type Moment } from "../video/scrub.ts";
  import { BandWrites } from "../video/bandWrites.ts";
  import { bandBlocks, takesView } from "./band.ts";
  import DrawBand from "./DrawBand.svelte";
  import { MAX_DRAWING_BYTES } from "@drawnosaurus/store/limits";
  import { browserBoardVoice, type BoardVoice, type VoiceEnd } from "../sound/boardVoice.ts";
  import { soundBytes } from "../sound/clip.ts";
  import { voiceFor, type SceneVoiceHost } from "../sound/voiceHost.ts";
  import type { VoiceState } from "../sound/voiceSession.ts";
  import { SOUND_WORDS } from "../sound/words.ts";
  import VoicePrompter from "./VoicePrompter.svelte";
  import {
    browserSegments,
    scriptRows as rowsOfScript,
    type ScriptRow,
    type Sentence,
  } from "../video/script.ts";
  import type { VideoAnswers } from "../video/newVideo.ts";
  import { openStep } from "../video/steps.ts";
  import { WholeStep } from "./wholeStep.ts";
  import { browserScreen, holdScreenOn } from "../export/wakeLock.ts";
  import { PlanMaker } from "./drawPlans.ts";
  import { ROOM, type ChatSession, type ChatState } from "../chat/session.ts";
  import {
    LOOK_OF_TOOL,
    keepCollapsed,
    lookAfter,
    panelPlan,
    readCollapsed,
    toggleSection,
    type BoardRoll,
    type Look,
    type PanelSectionId,
    type PanelTab,
  } from "./panelTabs.ts";
  import { getShapeActions, isDrawingTool } from "./shapeActions.ts";
  import { afterButton, type KindsButton, type OpenedBy } from "./toolMenu.ts";
  import { ERASER_ICONS } from "./icons.ts";
  import { ERASER_SIZES } from "./inspector.ts";
  import { ERASER_WORDS } from "./eraserWords.ts";
  import { copyAsClipboard, outcomeWords } from "./clipboard.ts";
  import {
    appShortcut,
    eraserKey,
    historyShortcut,
    insideDialog,
    insideOverlay,
    insideOwnKeys,
    isTextField,
    isTyping,
    styleShortcut,
    type AppShortcut,
    type KeyTarget,
  } from "./shortcuts.ts";
  import { chromeVisible } from "./zen.ts";
  import { heldNotice, NOTICE_OFFER, NOTICE_TEXT, reloadWords } from "./notices.ts";
  import { peerAhead } from "../reloadGate.ts";
  import { hardToRead } from "../templates/darkSheet.ts";
  import type { Template } from "../templates/index.ts";
  import { addInSight } from "./addInSight.ts";
  import { addTo } from "../templates/open.ts";
  import { wholeIfNew } from "../templates/whole.ts";
  import { TEMPLATE_WORDS } from "./templateWords.ts";
  import DrawZoomBar from "./DrawZoomBar.svelte";
  import DrawTextEditor from "./DrawTextEditor.svelte";
  import FrameRenameEditor from "./FrameRenameEditor.svelte";
  import { loadTextFaces, watchFonts } from "./fonts.ts";
  import "./fonts.css";
  import DrawModals from "./DrawModals.svelte";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import PeerCursors from "./PeerCursors.svelte";
  import SceneBacks from "./SceneBacks.svelte";
  import CollabProfile from "./CollabProfile.svelte";
  import CollabInvite from "./CollabInvite.svelte";
  import "./draw-chrome.css";
  import { eventOrigin, rootOf } from "./shadowRoot.ts";
  import {
    fieldDone,
    fieldEntered,
    fieldSpoke,
    giveKeysIfNobodys,
    keysOnOpening,
    pressedAway,
    sliderPressed,
  } from "./focusHandback.ts";
  import { EYE_DROP_WORDS, type ColorKind } from "./colors.ts";
  import { formFactorFor, type FormFactor } from "./formFactor.ts";
  import { TITLE_MAX, type TopBarPlan } from "./topBar.ts";
  import { createTouchController, isRestingPress } from "./touchGesture.ts";

  let {
    scene,
    title = "Untitled",
    onRename,
    slug = "",
    status = "idle",
    ariaLabel = "Drawing canvas",
    onSceneChange,
    onReady,
    keepsView = false,
    onBusy,
    onUnreadAway,
    fetchLatest,
    browser = false,
    collaboration = true,
    roomSecret = null,
    onShareLive,
    onPeerJoined,
    onStoreNow,
    isStored = () => false,
    shared = null,
    theme: hostTheme,
    themeRoot,
    themeRevision = 0,
    oneInk = false,
    keptInk = [],
    stopped = false,
    presenting = $bindable(false),
    onNewerPeer,
    library = null,
  }: {
    scene: Scene;
    title?: string;
    /** Gives the drawing another name, and says whether it was kept. Unset, it has the one. */
    onRename?: ((title: string) => Promise<boolean>) | undefined;
    slug?: string;
    status?: SaveLine;
    ariaLabel?: string;
    /**
     * The public build. Passed in: only the routes read `BROWSER_MODE`. There a drawing has
     * no live link until it is shared (`liveRoom.ts`), and its Share dialog is the
     * public build's own (`DrawModals`).
     */
    browser?: boolean;
    /**
     * Whether the drawing can go live and be shared at all. The osionos build cannot: it
     * has no relay and no Share dialog, so neither the socket nor the button exists there.
     */
    collaboration?: boolean;
    /**
     * The public build's: the drawing's secret, when it is shared. A new one starts the
     * live link, so sharing a drawing brings it online without a reload.
     */
    roomSecret?: Uint8Array | null;
    /** The public build's: "Share live" — mints the secret, writes the first copy, goes live. */
    onShareLive?: () => Promise<string>;
    /**
     * The public build's: someone joined, and the online copy must hold what this client
     * had before the newcomer reads it.
     */
    onPeerJoined?: () => Promise<void>;
    /**
     * Writes what this page has to the stored copy now — the server, or the shared
     * drawing's online copy — and rejects when it did not land. Asked when big bytes were
     * held back from the room because no frame carries them (`realtime/heldBack.ts`).
     */
    onStoreNow?: () => Promise<void>;
    /** Whether that copy has all that was done here: its last save landed, and no edit since. */
    isStored?: () => boolean;
    /** What to say about the shared copy, or null when the drawing is not shared. */
    shared?: SharedLine | null;
    /**
     * The host's theme (`mountBoard`). Set, it is followed in place of the preference this
     * browser stored, and a pick from the menu is not stored: the host owns the choice.
     */
    theme?: ThemePreference | undefined;
    /**
     * The element that carries the `dark` class and the theme tokens, and goes full screen
     * to present: `<html>` in the app, the board's own root when mounted in a shadow root.
     */
    themeRoot?: HTMLElement | undefined;
    /**
     * A count the host raises when it changed its own tokens under the same mode
     * (`mountBoard`'s `refreshTheme`): the engine's colours are read off them again.
     */
    themeRevision?: number;
    /**
     * One ink for both themes (`ink.ts`): colours are stored for a light sheet and the
     * canvas filters them under the dark theme.
     */
    oneInk?: boolean;
    /** With `oneInk`: the host's own stored colours the dark theme draws as they are. */
    keptInk?: readonly string[];
    /**
     * The scene changed. `origin` says whose change it is: "local" for the person at the
     * board, "remote" for one that arrived from a peer. Each saves only their own.
     */
    onSceneChange?: (json: string, origin: "local" | "remote") => void;
    onReady?: (engine: DrawEngine) => void;
    /** Whether the view is kept in this browser and found again (`keptView.ts`). */
    keepsView?: boolean;
    /** Whether the board is being shown, recorded or exported (`showBusy.ts`). */
    onBusy?: (busy: boolean) => void;
    /** How many messages of the chat are unread while the tab is hidden; 0 once it is not. */
    onUnreadAway?: (unread: number) => void;
    /**
     * The board as the server has it now, deleted elements included — read after the
     * live connection comes back, to catch up on what peers did while it was down. The
     * page owns the API; this only knows when to ask.
     */
    fetchLatest?: () => Promise<StampedElement[]>;
    /** The tab is behind the site: the host has put the board out of reach (`stopEditing`). */
    stopped?: boolean;
    /** Whether a show is on, for the host to wait for its end. */
    presenting?: boolean;
    /**
     * Someone in the live room runs a newer build than this one: whether this tab is current
     * all the same (`ReloadGate.hear`). Unset, there is no site to ask, and it is.
     */
    onNewerPeer?: (() => Promise<boolean>) | undefined;
    /**
     * Where the library is kept (`docs/reference/library.md`). Passed in: a host whose page
     * the board is mounted in owns that page's storage, and gives none unless it wants one.
     */
    library?: LibraryStore | null;
  } = $props();

  let engine = $state.raw<DrawEngine | null>(null);
  let theme = $state<DrawTheme>(LIGHT_THEME);
  let themeMode = $state<ThemeMode>("light");
  let themePreference = $state<ThemePreference>("light");
  let canvasBackground = $state<string | null>(null);
  let grid = $state<GridPreference>({ ...DEFAULT_GRID_PREFERENCE });
  /** Snapping to other elements while moving. Off until turned on, as in Excalidraw. */
  let objectsSnap = $state(false);
  /** Dynamic size: drawn zoomed out, an element looks as it would at 100%. On until
   *  turned off — the owner's call, beyond Excalidraw (`docs/reference/dynamic-size.md`). */
  let dynamicSize = $state(true);
  let ink = $state("#1e1e1e");
  let tool = $state<DrawTool>("select");
  /**
   * Something has been drawn on this board since it opened, here or by a peer: the welcome
   * goes for good (`welcomeHints.ts`).
   */
  let touched = $state(false);
  /** The project's page, when the host is Hydrawn itself: `board/host.ts`. */
  const boardHost = getBoardHost();
  const { projectHref, galleryHref } = boardHost;
  let toolLocked = $state(false);

  /**
   * The form factor this chrome is drawn for.
   *
   * The class it puts on the root (`.draw-chrome.phone`) is what every phone rule keys
   * off — the oracle's approach — and the box measured is the chrome's own, as the oracle
   * measures its wrapper (`formFactor.ts`). In the app the chrome fills the page, so that
   * box is the window's inner box. Mounted by a host in a pane it is the pane, and a wide
   * window says nothing about a narrow pane: measured from the window, a 472 px pane got
   * the desktop's bars, the tool bar over the title. The window stands in only until the
   * root exists.
   */
  let formFactor = $state<FormFactor>(
    typeof window === "undefined"
      ? "desktop"
      : formFactorFor(window.innerWidth, window.innerHeight),
  );

  $effect(() => {
    const root = chromeRoot;
    if (!root) return;
    // Measured by the observer alone, whose first report comes before the first paint. Read
    // here as well, a root that disagrees with the window took the first bars down in the
    // tick that drew them, and Svelte adds a `pointerdown` listener on the window one
    // microtask after its owner is made: the bar's listener landed after its removal and
    // kept the whole board alive, one more for every board closed in a narrow host.
    // A rotation and a window resize both resize the root, so the observer hears them too.
    const observer = new ResizeObserver(() => {
      formFactor = formFactorFor(root.clientWidth, root.clientHeight);
      // More of the board in view, with the camera and the scene as they were: the engine
      // reports neither, and an embed that came into view was an empty box until a pan,
      // and the way back to the board stood there with the board in sight.
      scheduleView();
    });
    observer.observe(root);
    return () => observer.disconnect();
  });

  // The bars a form factor swap leaves behind are measured chrome: re-measure the room
  // when it settles, so a reveal or a fit counts the bars where they now are.
  $effect(() => {
    void formFactor;
    queueMicrotask(measureRoom);
  });

  let selectedCount = $state(0);

  /**
   * The top bar's plan, and the tool bar's width it is measured against.
   *
   * The header measures the parts it owns and asks the plan what to do with them
   * (`topBar.ts`); the plan's one answer that is not the header's own is whether the
   * tool bar has a row of its own, which is the chrome's business — hence the class on
   * the root.
   */
  let toolbarWidth = $state(0);
  let topBarPlan = $state<TopBarPlan>({
    toolbarOwnRow: false,
    titleMaxWidth: TITLE_MAX,
    foldChips: false,
  });
  /**
   * The engine's `styleRevision()` as last read. It moves on everything that can change
   * what the panel shows — a selection, a style, an undo, a peer's edit to what is
   * selected — so the panel reads the selection once per move and never otherwise.
   */
  let styleRevision = $state(0);
  /** Which picker is open; S, G and Shift+F open them from the keyboard. */
  let openPicker = $state<"stroke" | "background" | "font" | null>(null);

  /**
   * Whether a pointer gesture is in flight on the canvas.
   *
   * The panel's visibility is frozen while one is, which is what stops it appearing
   * mid-drag. Clicking an unselected element selects it *and* starts moving it in the
   * same gesture, so without this the panel pops in under the cursor the instant you
   * start to drag, and pops out again if you drag a marquee across empty space.
   *
   * Set on the **capture** phase. The canvas handles `pointerdown` and changes the
   * selection before the event bubbles this far, so a bubble-phase listener sets the
   * flag a beat too late and the panel has already appeared.
   */
  let dragging = $state(false);

  /**
   * Whether the style panel is on screen.
   *
   * Excalidraw's `showSelectedShapeActions`: a drawing tool is active, so defaults can
   * be set before drawing, or something is selected. Held still during a drag — a panel
   * already open stays open, and one that was closed does not appear until the gesture
   * finishes.
   */
  let panelVisible = $state(false);

  /**
   * Hands the live engine to the dev tools and to the browser tests, and only there.
   *
   * `import.meta.env.DEV` is folded away at build time, so the property does not exist in
   * a production bundle — this is a debugging affordance, not an API. It exists because
   * the alternative for an end-to-end test is to infer the camera from pixels, and a test
   * that reads pixels fails for reasons that have nothing to do with the camera.
   */
  function exposeForDevTools(instance: DrawEngine): void {
    if (!import.meta.env.DEV) return;
    const devWindow = window as unknown as {
      __drawEngine?: DrawEngine;
      __mermaidToElements?: typeof mermaidToElements;
    };
    devWindow.__drawEngine = instance;
    // The Mermaid fuzz suite converts in the page, where Mermaid can lay a diagram out.
    devWindow.__mermaidToElements = mermaidToElements;
  }

  /** Moves when the camera has gone to another scene, which no edit tells the panel of:
   *  the tracing rows are about the scene she is looking at. See `onCameraChange`. */
  let tracingLooks = $state(0);

  /** What the panel shows: one engine call per `styleRevision`, not one per row. */
  const summary = $derived.by(() => {
    void styleRevision;
    void tracingLooks;
    return engine?.selectionStyle() ?? EMPTY_SELECTION_STYLE;
  });
  /**
   * Whether the selection is one whole group, for the panel's "moves as one". The engine's
   * answer, and asked only of a selection that moves: nothing else reads it.
   */
  const wholeGroup = $derived(
    (summary.enter?.motion ?? null) !== null && (engine?.selectionIsGroup() ?? false),
  );
  const shapeActions = $derived(
    getShapeActions(tool, { ...summary, wholeGroup }, summary.backgroundColor ?? "transparent"),
  );

  $effect(() => {
    const want = shapeActions.visible;
    if (!dragging) panelVisible = want;
  });
  let textEdit = $state<TextEditRequest | null>(null);
  /** The editor open over that text. */
  let textEditor = $state.raw<DrawTextEditor | null>(null);
  let frameRename = $state<FrameRenameRequest | null>(null);
  /**
   * Moves when the text being typed may have moved or changed look without a style
   * change — the camera, a face arriving, a peer — so its editor reads it again.
   */
  let editorRevision = $state(0);
  /**
   * Focus mode: Enter on a selected shape eases the camera in on it; leaving the edit
   * eases back. A double-click opens the same editor without moving the camera — see
   * `onFocusModeKeydown`, the only place `pendingKeyboardTextEdit` is set.
   */
  let focusModeEnabled = $state(true);
  /**
   * Zen mode: `Alt+Z`, the palette command and the exit button all land here. A boolean on
   * this chrome and nothing else — the canvas, the camera and the scene are not told, which
   * is what `shortkey.md:384` means by a host-only feature. What it hides is `zen.ts`'s
   * table, read here through `chromeVisible`; the inventory is not restated in this
   * template, so the table stays the one place a decision is written down.
   */
  let zenMode = $state(false);
  let pendingKeyboardTextEdit = false;
  let cameraBeforeFocus: Camera | null = null;
  let focusAnim: CameraAnimation | null = null;
  /**
   * A primary press on the board just ended an edit. A press of the text tool then only
   * ends it, rather than starting another text (`App.tsx@1118751f:9815-9824`).
   */
  let pressEndedEdit = false;

  // Text first laid out in a fallback's widths is re-laid once its face arrives.
  $effect(() => {
    const current = engine;
    if (!current) return;
    return watchFonts(document.fonts, () => {
      current.fontsLoaded();
      // No edit, but the small pictures on the cards are of other letters now.
      drawings += 1;
      editorRevision += 1;
    });
  });
  let zoom = $state(zoomReadout(1));
  let contentVisible = $state(true);
  let currentCamera = $state<Camera | undefined>(undefined);
  let menu = $state<{
    x: number;
    y: number;
    element: MenuElementInfo | null;
    tracing: { id: string; inHand: boolean } | null;
    unlockAll: boolean;
  } | null>(null);
  let eraserTrailSvgPath = $state("");
  // No size here: the trail is as wide as the eraser, and the eraser's size is the
  // engine's (`bootEraser`, `pickEraserSize`).
  const eraserTrail = new EraserTrail({
    decayTime: 220,
    streamline: 0.25,
    onUpdate: (pathD) => {
      eraserTrailSvgPath = pathD;
    },
  });
  /** What this browser stored for the eraser; read on mount, handed to each engine. */
  let eraserPrefs: EraserPrefs = { size: null, mode: null };
  /** The eraser's options as the engine has them, or null before there is an engine. */
  let eraser = $state<EraserState | null>(null);
  /** What opened the eraser's menu, or null while it is shut (`toolMenu.ts`). */
  let eraserMenuBy = $state<OpenedBy | null>(null);
  /** What a key just made of the eraser, for a screen reader. */
  let eraserSaid = $state("");
  const eraserSizeName = $derived(eraser ? sizeName(eraser.size, ERASER_SIZES) : "");
  const eraserButton = $derived<KindsButton>({
    icon: ERASER_ICONS[eraser?.mode ?? "object"],
    about: eraser ? ERASER_WORDS.inHand(eraser.mode, eraserSizeName) : undefined,
    open: eraserMenuBy !== null,
    onAct: (act) => {
      const inHand = tool === "eraser";
      if (!inHand) handleToolSelect("eraser");
      eraserMenuBy = afterButton(eraserMenuBy, act, inHand);
    },
  });

  // Another tool, however it was taken, shuts the eraser's menu; so does the show.
  $effect(() => {
    if (tool !== "eraser" || presenting) eraserMenuBy = null;
  });

  /** Shift+E and the arrows, ahead of the engine (`shortcuts.ts` › `eraserKey`). */
  function onEraserKey(event: KeyboardEvent): boolean {
    if (!engine || !eraser) return false;
    const act = eraserKey(event, {
      tool,
      selected: selectedCount,
      onBoard: (event.target as Element | null)?.matches?.('[role="application"]') ?? false,
    });
    if (act === null) return false;
    event.preventDefault();
    event.stopPropagation();
    if (act === "take") handleToolSelect("eraser");
    else if (act === "nextKind") handleEraserMode(nextKind(eraser.mode));
    else if (act !== "nothing") {
      const sizes = ERASER_SIZES.map((size) => size.value);
      handleEraserSize(nextSize(eraser.size, act === "bigger", sizes));
    }
    if (act !== "nothing") eraserSaid = ERASER_WORDS.said(eraser.mode, eraserSizeName);
    return true;
  }

  /** What this browser stored for the Draw tool; read on mount, handed to each engine. */
  let penPrefs: PenPrefs = { pressure: null, smoothing: null };

  /** Keeps a choice of the Draw tool's for the next visit, the other as it was. */
  function keepPen(chosen: Partial<PenPrefs>): void {
    penPrefs = { ...penPrefs, ...chosen };
    persistPenPrefs(typeof localStorage === "undefined" ? undefined : localStorage, penPrefs);
  }

  function handleSmoothing(smoothing: number): void {
    if (!engine) return;
    keepPen({ smoothing: engine.setPenSmoothing(smoothing) });
    refreshStyle();
  }

  function handleEraserSize(size: number): void {
    if (!engine) return;
    eraser = pickEraserSize(
      engine,
      size,
      eraserTrail,
      typeof localStorage === "undefined" ? undefined : localStorage,
    );
  }

  function handleEraserMode(mode: EraserMode): void {
    if (!engine) return;
    eraser = pickEraserMode(
      engine,
      mode,
      eraserTrail,
      typeof localStorage === "undefined" ? undefined : localStorage,
    );
  }

  // `presenting` is a prop, for the host to read — see the block above `onMount` for the
  // functions that drive it.

  /** The empty board's welcome is up (`welcomeHints.ts`): typeset, `WelcomeHints.svelte`. */
  const welcome = $derived(
    welcomeVisible({
      ready: engine !== null,
      touched,
      emptyScene: scene.toArray().length === 0,
      tool,
      zenMode,
      presenting,
    }),
  );
  let slides = $state<Slide[]>([]);
  let slideIndex = $state(0);
  const currentSlide = $derived<Slide | null>(slides[slideIndex] ?? null);
  let presentAnim: CameraAnimation | null = null;
  let presentRestore: {
    camera: Camera;
    tool: DrawTool;
    toolLocked: boolean;
    boardOpen: boolean;
    look: Look;
  } | null = null;
  /** Who else is presenting, and which slide — from a peer's `present`/`present-end`. */
  let presentingPeer = $state<{ name: string; presenting: string | null } | null>(null);
  let following = $state(false);
  let followAnim: CameraAnimation | null = null;
  /** Set around a camera change this component drove itself, so `onCameraChange` can
   *  tell a follower's own pan (which breaks `following`) from the follow apart. */
  let followDriving = false;
  /** The screen rect the current frame occupies, for the dim overlay — `null` outside
   *  Present, while a video is made (the canvas is then its picture, and nothing is round
   *  it), and for the whole-board slide of a frame-less scene, which has nothing
   *  around it worth dimming. */
  const spotlightRect = $derived.by(() => {
    if (!presenting || filmState?.making || !currentCamera) return null;
    if (!currentSlide?.frameId || !currentSlide.bounds) {
      return null;
    }
    const { minX, minY, maxX, maxY } = currentSlide.bounds;
    const topLeft = worldToScreen(currentCamera, minX, minY);
    const bottomRight = worldToScreen(currentCamera, maxX, maxY);
    return {
      x: topLeft.x,
      y: topLeft.y,
      width: bottomRight.x - topLeft.x,
      height: bottomRight.y - topLeft.y,
    };
  });
  /** Four bands covering everything but `spotlightRect`, each a plain CSS rect — simpler
   *  than an SVG mask, and every length is clamped so a frame partly off-screen never
   *  produces a negative width or height (invalid CSS, silently dropped). */
  const dimBands = $derived.by(() => {
    const r = spotlightRect;
    if (!r) return null;
    const x = Math.max(0, r.x);
    const y = Math.max(0, r.y);
    const w = Math.max(0, r.width);
    const h = Math.max(0, r.height);
    return { top: y, bottom: y + h, left: x, right: x + w, height: h };
  });

  // Modals state
  let showMainMenu = $state(false);
  let showExport = $state(false);
  let showMermaid = $state(false);
  let showAi = $state(false);
  let showTemplates = $state(false);
  /** "New video": the dialog that asks for a script and a shape (`DrawVideoModal`). */
  let films = $state.raw<Film[]>([]);
  let membership = $state.raw<SceneBox[]>([]);
  let current = $state.raw<KeptFilm>({ name: null, frameId: null });
  let filmMenu = $state.raw<{ use: "choose" | "put"; at: DOMRect | null; ids: string[] } | null>(
    null,
  );
  let showSplit = $state(false);
  let moreScenes = $state(false);
  let filmSaid = $state("");
  let cardRows = $state.raw<ScriptRow[]>([]);
  const noTags = new Map<string, string>();
  const chip = $derived(films.find((f) => f.name === current.name));
  const meant = $derived.by(() => {
    void styleRevision;
    return scenesMeant(engine?.getSelectedElements() ?? []);
  });
  const namesMeant = $derived.by(() => {
    return filmsMeant(meant.ids, membership);
  });
  const storageForFilm = () => (typeof localStorage === "undefined" ? null : localStorage);
  function chooseFilm(next: KeptFilm) {
    if (next.name === current.name && next.frameId === current.frameId) return;
    current = next;
    keepFilm(storageForFilm(), slug, next);
    refreshPathStops();
  }
  function refreshFilms() {
    if (!engine) return;
    membership = engine.sceneBoxes();
    if (!filming) sceneBoxes = membership;
    films = filmsOf(membership);
    if (!membership.length) {
      current = { name: null, frameId: null };
      return;
    }
    const before = current;
    chooseFilm(
      resolveCurrent(
        current.frameId ? current : readKeptFilm(storageForFilm(), slug),
        membership,
        () => engine?.sceneInView() ?? null,
      ),
    );
    if (before.frameId && before.name && current.name && before.name !== current.name)
      filmSaid = fw.said.renamed(before.name, current.name);
  }
  function pickFilm(name: FilmName) {
    const film = films.find((f) => f.name === name);
    if (!film) return;
    chooseFilm({ name, frameId: film.scenes[0] ?? null });
    filmMenu = null;
    filmSaid = fw.said.now(name ?? fw.rest, film.scenes.length);
  }
  function openFilms(use: "choose" | "put", at: DOMRect | null = null) {
    if (use === "choose" && filmMenu?.use === "choose") {
      filmMenu = null;
      return;
    }
    const ids = scenesMeant(engine?.getSelectedElements() ?? []).ids;
    filmMenu = { use, at, ids };
    menu = null;
  }
  function putIn(ids: string[], name: FilmName) {
    if (!ids.length) {
      filmMenu = null;
      return;
    }
    const previous = filmsMeant(ids, membership);
    const done = engine?.putScenesInFilm(ids, name) ?? 0;
    refreshFilms();
    filmSaid =
      name === null
        ? fw.said.out(done)
        : done === ids.length
          ? fw.said.put(done, name)
          : fw.said.part(done, ids.length, name);
    const gone = previous.filter((n) => n && !films.some((f) => f.name === n));
    if (gone.length) filmSaid += " " + gone.map((n) => fw.said.gone(n!)).join(" ");
    if (name && done) chooseFilm({ name, frameId: ids[0] ?? null });
    filmMenu = null;
    notify(filmSaid);
  }
  function selectScenes() {
    if (chip) {
      engine?.select(chip.scenes);
      engine?.showInRoom(null);
      filmSaid = fw.said.selected(chip.scenes.length, chip.name ?? fw.rest);
    }
    filmMenu = null;
  }
  setContext<FilmUI>(FILM_UI, {
    get inline() {
      return formFactor === "phone" && filmMenu?.use === "choose" ? filmPicker : undefined;
    },
    get list() {
      return films;
    },
    get chip() {
      return isNamed(films) ? chip : undefined;
    },
    get open() {
      return filmMenu?.use === "choose";
    },
    get meant() {
      return meant;
    },
    get names() {
      return namesMeant;
    },
    get more() {
      return moreScenes;
    },
    openMenu: openFilms,
    put: (name) => putIn(meant.ids, name),
  });
  let showVideo = $state(false);
  $effect(() => {
    if (!showVideo) moreScenes = false;
  });
  let showShare = $state(false);
  /** What Share opens: the dialog of this build — `DrawModals` picks it by the mode. */
  const openShare = $derived(() => (showShare = true));
  /**
   * "Connect your AI": its dialog, and the link to the person's own AI as it stands. The
   * link and its tools (`ai/aiHost.ts`) are loaded when the dialog is first opened, and
   * the link is off until it is turned on there — a board connects to nothing unasked.
   */
  let showAiConnect = $state(false);
  let aiState = $state<AiLinkState>({ status: "off" });
  let aiCode = $state("");
  let aiLink: AiLink | null = null;
  /** The connected AI's cursor, where it last changed something (`ai/aiPointer.ts`). */
  let aiCursor = $state<PeerCursor | null>(null);
  let aiPointer: AiPointer | null = null;
  const aiHost = feature(() => import("../ai/aiHost.ts"), "startAiHost");
  /** Why the dialog has no link to turn on, or no switch that turns: it says so. */
  let aiTrouble = $state.raw<Trouble | null>(null);
  /** What the AI is to the room, after this person's own id (`guestId`). */
  const AI_GUEST = "ai";
  /**
   * WebMCP (`ai/webTools.ts`): whether the board's tools are offered to this browser's own
   * agent — null where the browser has none, and nothing of it is shown. The switch is
   * made on first use; `webToolsGone` is the page going before it was.
   */
  let aiWebTools = $state<{ on: boolean } | null>(null);
  let webToolsSwitch: WebToolsSwitch | null = null;
  let webToolsGone = false;
  /** Where Share is offered and the page can seal a link: see `aiConnectOffered`. */
  const aiConnectOffered = $derived(
    aiConnectIsOffered({
      collaboration,
      canSeal: typeof crypto !== "undefined" && crypto.subtle !== undefined,
    }),
  );

  /** The board as the AI's tools reach it (`ai/aiBoard.ts`): the engine's, and no more. */
  const aiBoard = {
    engine: () => engine,
    viewSize: () => {
      const rect = canvasHost?.getBoundingClientRect();
      return { width: rect?.width ?? 0, height: rect?.height ?? 0 };
    },
    gesturing: () => dragging || textEdit !== null,
    // From the press to the file: a show nobody watches is there for nothing else.
    filming: () => presentQuietly,
    beforeReveal: measureRoom,
    // The AI is told by the error, and the person by the board.
    mermaidToElements: async (code: string) => {
      try {
        return await mermaidToElements(code);
      } catch (error) {
        const trouble = await troubleWith(error, boardHost.reload !== undefined);
        if (trouble.missed) offerReload(trouble);
        throw error;
      }
    },
  };

  /** The AI's cursor: shown here beside the room's, and to the room as a collaborator. */
  async function aiPointerNow(): Promise<AiPointer> {
    if (aiPointer) return aiPointer;
    const { AiPointer } = await aiHost();
    aiPointer ??= new AiPointer(AI_GUEST, (cursor) => {
      // Drawn by the component that draws everyone's, as one more of them.
      aiCursor = cursor ? { ...cursor, pointed: true, lastActive: Date.now() } : null;
      if (cursor) realtime?.sendGuestCursor({ what: AI_GUEST, ...cursor }, cursor.x, cursor.y);
      else realtime?.sendGuestLeave(AI_GUEST);
    });
    return aiPointer;
  }

  /**
   * Offers the board's tools to this browser's own agent, or takes them back. The
   * person's switch, kept per browser; nothing is registered until it is on.
   */
  async function setWebTools(on: boolean): Promise<void> {
    const host = await aiHost();
    const manager = host.toolManagerOf(window);
    if (!manager) return;
    // One switch for the page's life, and whose turn it is settled inside it
    // (`webToolsSwitch`): thrown on and off before the board was ready, off stands.
    webToolsSwitch ??= host.webToolsSwitch(manager, async () => {
      const pointer = await aiPointerNow();
      return host.boardTools({ board: aiBoard, onPoint: (at) => pointer.at(at) });
    });
    if (webToolsGone) {
      webToolsSwitch.stop();
      return;
    }
    try {
      host.persistWebToolsPreference(window.localStorage, on);
    } catch {
      // Private browsing: the choice lasts as long as the page.
    }
    aiWebTools = { on };
    await webToolsSwitch.set(on);
  }

  /** At start-up: the switch is offered where the browser has an agent, and kept on. */
  function offerWebTools(): void {
    if (!aiConnectOffered || !("toolManager" in window)) return;
    aiWebTools = { on: false };
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      // Private browsing: nothing was kept, and the switch starts off.
    }
    // Nobody pressed anything: the switch reads Off, which it is, and pressing it says why.
    if (readWebToolsPreference(storage)) setWebTools(true).catch(console.error);
  }

  /** `step`, taken in the dialog, which says it when it fails. */
  async function inAiDialog(step: Promise<void>): Promise<void> {
    aiTrouble = null;
    try {
      await step;
    } catch (error) {
      aiTrouble = await troubleWith(error, boardHost.reload !== undefined);
      if (!aiTrouble.missed) console.error(error);
    }
  }

  function openAiConnect(): void {
    showAiConnect = true;
    void inAiDialog(startAi());
  }

  async function startAi(): Promise<void> {
    if (aiLink) return;
    const { startAiHost } = await aiHost();
    const pointer = await aiPointerNow();
    if (aiLink) return;
    aiLink = startAiHost({
      relay: liveSocketUrl(relayWsUrl(), window.location.href),
      board: aiBoard,
      onState: (state) => {
        aiState = state;
        // An AI asking to connect is a question for the person: it is put in front of them.
        if (state.status === "asking") showAiConnect = true;
        // Its cursor carries the name it connected under, and goes when it does.
        if (state.status === "connected") pointer.named(state.client);
        else pointer.leave();
      },
      onPoint: (at) => pointer.at(at),
    });
    aiCode = aiLink.code;
  }

  /**
   * "Present from your phone" (`docs/reference/remote.md`): the card over the show, and the
   * phone that drives it. Loaded on the first press; until then there is no socket, and none
   * of its code. The phone asks for what a key asks for, and `runPresent` answers both.
   */
  let remote = $state.raw<DeskState>({ card: null, phone: null });
  let remoteDesk: RemoteDesk | null = null;
  let remoteGone = false;
  let presentBar = $state<DrawPresentBar | undefined>();
  let remoteCard = $state<DrawRemoteCard | undefined>();
  const remoteCardUp = $derived.by((): RemoteCardUp => {
    const at = remote.card?.at;
    return at === undefined ? null : at === "open" || at === "chosen" ? "number" : "other";
  });
  const remoteIsOffered = $derived(
    remoteOffered({
      browser,
      collaboration,
      canSeal: typeof crypto !== "undefined" && crypto.subtle !== undefined,
      phone: formFactor === "phone",
    }),
  );

  /** Where the show is, for the phone. */
  function remoteView(): ShowView {
    const show = remoteShow({
      presenting,
      quietly: presentQuietly,
      filming,
      recordingThePlay,
    });
    return {
      show,
      id: presentId,
      index: slideIndex,
      count: slides.length,
      blank,
      sinceMs: presenting ? Date.now() - presentedAt : 0,
      note: presentNotes[slideIndex] ?? "",
    };
  }

  /**
   * The menu's row, the palette's command and the bar's button. The show comes first in
   * every case: a browser gives full screen only inside the press that asks for it.
   */
  async function presentFromPhone(): Promise<void> {
    if (!presenting && remote.phone === null) void enterPresent();
    const { RemoteDesk } = await import("../remote/remoteDesk.ts");
    // The board or the show was left meanwhile: a code is for a show that is on.
    if (remoteGone || (!presenting && remote.phone === null)) return;
    remoteDesk ??= new RemoteDesk({
      origin: window.location.origin,
      relay: liveSocketUrl(relayWsUrl(), window.location.href),
      shared: () => roomSecret !== null,
      shareLive: () => onShareLive?.() ?? Promise.reject(new Error("nothing to share with")),
      view: remoteView,
      run: runPresent,
      onState: (state) => {
        remote = state;
        // What the code on the card holds, for a browser test to open in a second page.
        if (import.meta.env.DEV) {
          const link = state.card?.at === "open" ? state.card.link : undefined;
          (window as { __remoteLink?: string | undefined }).__remoteLink = link;
        }
      },
    });
    remoteDesk.open();
  }

  // Whatever moved the show, the phone is told: a key, the player, the phone itself.
  $effect(() => {
    void remoteView();
    untrack(() => remoteDesk?.changed());
  });

  // The card has gone, by any way out: the keys go to the bar, and never back to its phone
  // button, where Space would open the card again and not step. With no show, to the board.
  let remoteCardWasUp = false;
  $effect(() => {
    const up = remote.card !== null;
    if (remoteCardWasUp && !up) {
      void tick().then(() => {
        if (presenting) presentBar?.focus();
        else giveKeysBack(rootOf(chromeRoot));
      });
    }
    remoteCardWasUp = up;
  });

  let showShortcuts = $state(false);
  /** The "Reset the canvas" question is open. */
  let showClear = $state(false);
  let showPalette = $state(false);
  /**
   * The one command the palette remembers, kept here rather than in the dialog so it
   * outlives the dialog — the oracle's `lastUsedPaletteItem` sits outside its palette for
   * the same reason (`CommandPalette.tsx@1118751f:85`). In memory only, like the oracle's
   * plain jotai store: a reload starts over, and no board change touches it.
   */
  let paletteRecentId = $state<string | null>(null);
  /** The image the Vectorize dialog is open for — the palette's command as well as the
   *  canvas menu's row opens it. */
  let vectorizeId = $state<string | null>(null);
  /**
   * The panel's board tab — the scenes, and the stops it lists, read while it is open.
   * Which tab the panel shows, and whether it shows at all, is `panelPlan`'s answer.
   */
  let showPath = $state(false);
  let pathStops = $state<Slide[]>([]);
  /**
   * The board tab's Script section: each scene's sentence and the engine's length for
   * it, read with the stops; and whether any scene gives way by flying.
   */
  let scriptRows = $state<ScriptRow[]>([]);
  let scriptFlies = $state(false);
  /** The look that goes ahead of an open board tab: a tool's, then what it made's. */
  let look = $state.raw<Look>(null);
  const boardRoll: BoardRoll = { top: 0, byItself: false };
  const panel = $derived(
    panelPlan({
      selectionVisible: panelVisible,
      boardOpen: showPath,
      lookFirst: look !== null,
      formFactor,
    }),
  );
  const boardShown = $derived(panel.visible && panel.tab === "board");
  /** The panel is drawn (the markup's own condition): on the left on a desktop, else the right. */
  const inspectorShown = $derived(panel.visible && chromeVisible("inspector", zenMode));

  /**
   * A tool was taken: one that draws shows its look, whatever tab was up. On a phone the
   * board panel covers the drawing, so it is shut for any tool that is used on one — the
   * eraser has no look, and there was nothing under it to rub out; its button brings it
   * back.
   */
  function showLookOf(next: DrawTool): void {
    if (formFactor === "phone" && next !== "select") showPath = false;
    if (!isDrawingTool(next)) return;
    look = LOOK_OF_TOOL;
    boardRoll.byItself = true;
  }

  // Read once the engine has said everything it had to say of one act: the tool that ended
  // and what it left selected are two events.
  $effect(() => {
    void styleRevision;
    const now = { draws: isDrawingTool(tool), selected: engine?.getSelection() ?? [] };
    if (leftSelection !== now.selected.join()) leftSelection = null;
    look = lookAfter(
      untrack(() => look),
      now,
    );
  });
  let collapsedSections = $state<PanelSectionId[]>(
    readCollapsed(typeof localStorage === "undefined" ? null : localStorage),
  );

  function toggleSectionFold(section: PanelSectionId): void {
    foldSections(toggleSection(collapsedSections, section));
  }

  /**
   * The sections of the board tab that a step of the strip opens (`video/steps.ts`), in
   * the order they are drawn. **A new section that is a step — Look, Voice — is named
   * here**, drawn in `DrawInspector.svelte` and added to `PANEL_SECTIONS`; the strip then
   * offers its step with nothing else done.
   */
  /** Whether a scene can be given a voice yet: the engine is up, and so is `lib/sound/`. */
  let voiceReady = $state(false);

  const stepSections = $derived.by<PanelSectionId[]>(() => [
    "script",
    "scenes",
    // Drawn once the engine is up: a voice is the engine's to keep.
    ...(voiceReady ? (["voice"] as const) : []),
    // The Video section is drawn only where the browser can record or export.
    ...(recording ? (["video"] as const) : []),
  ]);

  /** The sections folded, all at once: a step of the strip opens one and folds others. */
  function foldSections(collapsed: PanelSectionId[]): void {
    collapsedSections = collapsed;
    keepCollapsed(typeof localStorage === "undefined" ? null : localStorage, collapsedSections);
  }

  function pickPanelTab(tab: PanelTab): void {
    if (tab === "board") openPath();
    else showPath = false;
  }

  /** Opens the panel where `place` is, unfolds its section and gives the keys to it. */
  async function goToPlace(place: PanelPlace): Promise<void> {
    const board = ofTheBoard(place);
    if (board) openPath();
    else if (formFactor === "desktop" && showPath) {
      // She had the scenes open: they come back once she is done with what is selected.
      look = { made: engine?.getSelection() ?? [] };
      boardRoll.byItself = true;
    } else showPath = false;
    foldSections(collapsedSections.filter((section) => section !== place.section));
    const root = chromeRoot;
    if (!root) return;
    if (!board && formFactor !== "desktop") {
      // A tablet's column and a phone's strip open the same rows from a button, which is
      // drawn once the panel over it has gone.
      await tick();
      const opener = root.querySelector<HTMLElement>(`[data-opens="${place.section}"]`);
      if (opener?.getAttribute("aria-expanded") === "false") opener.click();
    }
    focusWhenThere(
      () => placeControl(root, place),
      () => placeHeading(root, place),
    );
  }

  /** M, on the board and in the rows it goes to (`filmKeys.ts`). */
  function onAnimateKey(event: KeyboardEvent): boolean {
    if (presenting) return false;
    const target = eventOrigin(event) as Element | null;
    const onBoard = target?.matches?.(BOARD) === true;
    const row = animateKey(event, { onBoard, row: choiceRowOf(target) });
    if (row === null) return false;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return true;
    if (shapeActions.animate && summary.enter) void goToPlace(ANIMATE_PLACES[row]);
    // Nothing to animate: a key that did nothing and said nothing was taken for broken.
    else if (summary.count > 0 && !summary.scene) notify(ANIMATE_WORDS.noScene);
    else notify(FIND_WORDS.selectForM);
    return true;
  }

  const animatePlace = (id: AnimateRow, row: string): PanelPlace => ({
    id,
    name: id,
    section: "animate",
    control: `[data-row="${row}"] [tabindex="0"]`,
  });
  const ANIMATE_PLACES: Record<AnimateRow, PanelPlace> = {
    appears: animatePlace("appears", "enter"),
    moves: animatePlace("moves", "move-0"),
  };

  /**
   * Recording the board to a video file (`docs/reference/recording.md`). The session
   * decides everything; this holds its last state for the panel and the pill to draw.
   */
  let recordingSession: RecordingSession | null = null;
  let recording = $state<RecordingState | null>(null);

  /**
   * The room's chat (`docs/reference/chat.md`). The session decides everything; this
   * holds its last state for the panel and the top bar's unread mark, and lends it the
   * live link while there is one (`startLive`).
   */
  let chatSession: ChatSession | null = null;
  let chat = $state<ChatState | null>(null);
  /** What is half written in the panel's chat, by conversation: shutting the panel keeps it. */
  const chatDrafts = new SvelteMap<string, string>();
  /** The system's notifications of what she is told while in another tab (`chat/away.ts`). */
  let chatNotices: AwayNotices | null = null;
  let noticeSwitch = $state<NoticeSwitch>("impossible");
  /** This tab is not the one in front: the unread go into its title. */
  let tabHidden = $state(false);
  $effect(() => onUnreadAway?.(tabHidden ? (chat?.unread ?? 0) : 0));

  async function turnNotices(on: boolean): Promise<void> {
    await chatNotices?.turn(on);
    noticeSwitch = chatNotices?.state ?? "impossible";
  }

  /**
   * How many places the chat is on screen: the panel's section, and each box of it pinned
   * on the board. It is being read while there is at least one, and no window lies over it.
   */
  let chatReaders = 0;
  let underWindow = false;
  function readingChat(reading: boolean): void {
    chatReaders = Math.max(0, chatReaders + (reading ? 1 : -1));
    sayReading();
  }
  function sayReading(): void {
    chatSession?.setReading(chatReaders > 0 && !underWindow);
  }

  $effect(() => {
    if (!chromeRoot || !chatOnOffer) return;
    return watchModal(chromeRoot, (open) => {
      underWindow = open;
      sayReading();
      // A frame later: one window may have been shut to open another.
      if (!open) requestAnimationFrame(goToNoticed);
    });
  });
  const chatOnOffer = $derived(chat?.available === true);

  /** The conversation of a notification she pressed while it could not be shown. */
  let noticed: string | null = null;
  /**
   * To the conversation of a pressed notification: now, or once the window over the board is
   * shut or the show is over. Until then it is unread, and the button counts it.
   */
  function goToNoticed(): void {
    if (noticed === null || presenting || modalOpen(chromeRoot)) return;
    chatSession?.openTalk(noticed);
    goToChat();
  }

  const chatShown = $derived(boardShown && !collapsedSections.includes("chat"));

  /** Opens the one panel on the chat, with the keys in its box. */
  function goToChat(): void {
    noticed = null;
    // Zen mode has no panel to open it in (`zen.ts`): asking for the chat is asking out of it.
    if (zenMode) toggleZenMode();
    void goToPlace(CHAT_PLACE);
  }

  /** The Chat button and Alt+C (`chatButton.ts`). */
  function pressChat(): void {
    const has = rootOf(chromeRoot).activeElement;
    const writing = has?.closest("#panel-section-chat") != null;
    if (chatPress({ shown: chatShown, writing }) === "close") showPath = false;
    else {
      chatSession?.openUnread();
      goToChat();
    }
  }

  /** The word of a message by the button: to the conversation it is in. */
  function pressChatPreview(): void {
    if (chat?.preview) chatSession?.openTalk(chat.preview.talk);
    goToChat();
  }

  /** From the people in the Share dialog, which it leaves. */
  function writePrivately(id: string): void {
    showShare = false;
    chatSession?.openTalk(id);
    goToChat();
  }

  // A chat pinned to the board is part of the show: the room's, and nothing private.
  $effect(() => {
    const audience = presenting;
    untrack(() => chatSession?.setAudience(audience));
    if (!audience) requestAnimationFrame(goToNoticed);
  });

  const chatPreviewShown = $derived.by(() =>
    showsPreview({ presenting, filming, zen: zenMode, stopped }) ? (chat?.preview ?? null) : null,
  );

  /** Puts the chat on the board as a box of its own, in the middle of the view. */
  function pinChat(): void {
    if (!engine) return;
    const centre = viewportCentre();
    if (engine.insertEmbed(CHAT_PANEL_URL, centre.x, centre.y) === null) return;
    refreshEmbedFrames();
    refreshStyle();
    // A phone's sheet lies over the drawing: the box is under it, as with the library.
    if (formFactor !== "phone") return;
    showPath = false;
    void tick().then(() => chromeRoot && giveKeysBack(chromeRoot));
  }

  /**
   * The library (`docs/reference/library.md`): the same in every drawing of this browser.
   * The session decides everything; this holds its last state for the panel to draw.
   */
  let librarySession: LibrarySession | null = null;
  let libraryState = $state.raw<LibraryState | null>(null);
  // One function for good: the section says it is shown again whenever it is given another.
  const showLibrary = (shown: boolean): void => void librarySession?.setShown(shown);
  const libraryHost = $derived<LibraryHost | null>(
    libraryState && {
      state: libraryState,
      canAdd: selectedCount > 0,
      onAdd: () => void addToLibrary({ letGo: true }),
      onInsert: (id) => void insertFromLibrary(id),
      onChoose: (id, range) => librarySession?.choose(id, range),
      onLetGo: () => librarySession?.letChoiceGo(),
      onRemove: () => {
        const chosen = libraryState?.chosen ?? [];
        leavingLibrary = chosen.length > 0 ? chosen : "all";
      },
      onShown: showLibrary,
      onRetry: () => void librarySession?.refresh(),
    },
  );

  /** What is to leave the library, while she is asked whether it is. */
  let leavingLibrary = $state.raw<readonly string[] | "all" | null>(null);

  function removeFromLibrary(): void {
    const which = leavingLibrary;
    leavingLibrary = null;
    if (which !== null) void librarySession?.remove(which);
    // The button that asked goes with what it was about.
    void tick().then(() => chromeRoot && giveKeysBack(chromeRoot));
  }

  /** Escape lets go of the chosen items from anywhere in the panel, and with the pointer over
   *  it from the board too (`LibraryMenu.tsx@1118751f:274-317`). */
  const libraryHears = (target: Element | null): boolean =>
    (libraryState?.chosen.length ?? 0) > 0 &&
    (target?.closest(".draw-panel") != null ||
      chromeRoot?.querySelector(".draw-panel:hover #panel-section-library") != null);

  async function addToLibrary(how: { letGo?: boolean } = {}): Promise<void> {
    // A label begun and not ended is in it all the same.
    textEditor?.end(true);
    // So are the words on the back of a scene, which are kept as their field loses the keys.
    if (writingOn !== null && chromeRoot) giveKeysBack(chromeRoot);
    const added = await librarySession?.add(how);
    // The tile with a plus goes with the selection, and the keys would go with it.
    if (added && how.letGo && chromeRoot) giveKeysBack(chromeRoot);
  }

  async function insertFromLibrary(id: string): Promise<void> {
    textEditor?.end();
    if (!(await librarySession?.insert(id))) return;
    // A phone's panel lies over the drawing: what was inserted is under it.
    if (formFactor === "phone") showPath = false;
    await tick();
    if (chromeRoot) giveKeysBack(chromeRoot);
  }

  async function downloadRecording(id: string): Promise<void> {
    const file = await recordingSession?.file(id);
    if (file) downloadBlob(file.name, file.blob);
  }
  /** Each stop's number, where its frame's corner is on screen, while the editor is open. */
  const pathBadges = $derived.by(() => {
    if (!showPath || presenting) return [];
    return sceneBoxes.filter(
      (box) => (box.film ?? null) === current.name && !(cardsUp && isTurned(turned, box.id)),
    );
  });

  // Style presets — built-ins plus whatever the viewer saved, read once on mount.
  let userPresets = $state<StylePreset[]>([]);

  // Realtime
  let peers = $state<PeerCursor[]>([]);
  let liveStatus = $state<ConnectionStatus>("disconnected");
  /**
   * Who this person is to the others, once the drawing is live: the chip and its card
   * (`CollabProfile.svelte`), where a name, a colour and a cursor are changed.
   */
  let ownProfile = $state<ChosenProfile | null>(null);
  /** Whether this person ever chose a name — in the invitation or the Share dialog. Until
   *  then the Share dialog asks, so whoever shares is not a made-up name to the others. */
  let profileNamed = $state(
    typeof window !== "undefined" && readChosenProfile(profileStore()) !== null,
  );
  let profileOpen = $state(false);
  /**
   * Whether whoever opened this page was invited to it — came by a shared link, to a
   * board this tab has not been on (`invite.ts`). Read once, from the address as it
   * arrived: the Docker build writes a room key into every board's address afterwards.
   *
   * Someone invited is greeted (`CollabInvite.svelte`) and the room is not joined until
   * they have said who they are, so nobody in it sees a made-up name arrive and change.
   */
  // svelte-ignore state_referenced_locally
  const invited =
    typeof window !== "undefined" &&
    collaboration &&
    isInvited(tabStore(), slug, window.location.hash);
  let inviteOpen = $state(invited);
  /** What the invitation offers to start from: their last choice, or a colour and no name. */
  const inviteDraft: ChosenProfile = (invited ? readChosenProfile(profileStore()) : null) ?? {
    name: "",
    color: PROFILE_COLORS[Math.floor(Math.random() * PROFILE_COLORS.length)] ?? "#1971c2",
    shape: DEFAULT_SHAPE,
  };
  /** Who the invited person said they are, and the live link's wait for it. */
  let invitedAs: ChosenProfile | null = null;
  let admit: (() => void) | null = null;
  const admitted: Promise<void> | null = invited
    ? new Promise<void>((resolve) => {
        admit = resolve;
      })
    : null;

  function onInviteJoin(chosen: ChosenProfile): void {
    invitedAs = chosen;
    keepChosenProfile(profileStore(), chosen);
    profileNamed = true;
    rememberJoined(tabStore(), slug);
    inviteOpen = false;
    admit?.();
  }

  function onProfileDone(chosen: ChosenProfile | null): void {
    if (!realtime || !chosen) return;
    realtime.setProfile(chosen);
    const { name, color, shape } = realtime.profile;
    ownProfile = { name, color, shape };
    keepChosenProfile(profileStore(), ownProfile);
    profileNamed = true;
  }
  let realtime: RealtimeChannel<StampedElement> | null = null;
  /** Whether the live link has ever come up, and ever failed — see `liveLabel`. */
  let liveHistory = $state({ everConnected: false, everFailed: false });
  /** No live link, by design: a drawing not shared. Nothing to report, so nothing is. */
  let unshared = $state(false);
  /** The live link is closing: a start under way must not open a socket. */
  let liveCancelled = false;
  /** The live link is up: a second start would open a second socket to the same room. */
  let liveStarted = false;
  /** The secret the live link was started with, so it is started once. */
  let liveSecret: Uint8Array | null = null;
  /** What the live link subscribed to, so it can be let go of when the page goes. */
  let unsubPeers: (() => void) | undefined;
  let unsubPeerState: (() => void) | undefined;
  let unsubStatus: (() => void) | undefined;
  let unsubPatch: (() => void) | undefined;
  let unsubOwed: (() => void) | undefined;
  let unsubJoin: (() => void) | undefined;
  let unsubNewer: (() => void) | undefined;
  let unsubOlder: (() => void) | undefined;
  let unsubStored: (() => void) | undefined;
  let unsubChat: (() => void)[] = [];
  const liveText = $derived(
    // Not while the invitation is open: the link is waiting to be asked for, not failing.
    slug && collaboration && !unshared && !inviteOpen ? liveLabel(liveStatus, liveHistory) : null,
  );
  const liveBroadcast = new LiveSceneBroadcaster<StampedElement>();
  /** What peers hold and are doing, as the live link last said — see `syncPeers`. */
  let peerStates: Peer<StampedElement>[] = [];
  /** Who holds what, as {@link syncPeers} last told the engine. */
  let peersTold: readonly ResolvedPeer<StampedElement>[] = [];
  /** What the engine was last told, so a repeat is not a repaint. */
  let toldEngine = "";
  let raf = 0;
  let pending: Camera | null = null;
  // The tool's cursor is the floor; the engine's hover answer wins when it has one, and
  // it only ever has one while the pointer is actually over the canvas.
  const toolCursor = $derived(cursorForTool(tool));

  /**
   * Asks the engine whether the panel's view is stale, and makes it re-read if so. After a
   * write from the panel or a style key it is also what restyles a text being typed: the
   * engine writes into it and moves the revision, and its editor, keyed to the revision,
   * reads the new family, size, colour and box back (`DrawTextEditor`). The panel's
   * buttons and the quick picks keep the focus, so the editor is still open when they write.
   */
  function refreshStyle(): void {
    styleRevision = engine?.styleRevision() ?? 0;
    keepPose();
    choicePreview?.readBack();
  }

  /**
   * Picking a place on the board for the panel (`canvasPick.ts`): "Choose it",
   * "Attach it to…", "Point it at…", "Move it to…", "Reach for…". The state is here and nowhere else — a
   * panel that held it would lose it as it re-renders — and every rule of it is that
   * module's. This only tells it what happened and does what it answers.
   */
  let pick = $state.raw<PickState>(IDLE_PICK);
  /** The button that started it from the keyboard: Escape hands the focus back to it. */
  let pickReturn: HTMLElement | null = null;

  function togglePick(request: PickRequest): void {
    if (!engine || presenting) return;
    stopPlayingHere();
    const focused = (chromeRoot?.getRootNode() as Document | ShadowRoot | undefined)?.activeElement;
    pick = startPick(pick, request, engine.getSelection());
    // What is pointed is shown as it stands, whether or not a pointer was over its rows.
    const pose = pickPose(pick.picking);
    if (pose !== null && shownAct !== pose) previewAct(pose);
    pickReturn =
      pick.picking && focused instanceof HTMLElement && focused.closest(".draw-panel")
        ? focused
        : null;
  }

  /** Over, with nothing done. `handBack` for the key that leaves: the focus goes home. */
  function endPick(handBack = false): void {
    if (pick.picking === null) return;
    pick = cancelPick(pick);
    // The pose an act was being pointed in was held for the pointing.
    previewAct(null);
    if (handBack && pickReturn?.isConnected) pickReturn.focus();
    pickReturn = null;
  }

  /**
   * The pose of an act, shown at rest while its rows are looked at (`rig.md` › "The
   * preview"). A way of looking that any edit ends in the engine, so it is shown again
   * each time the panel is read back, for as long as the selection has that act.
   */
  let shownAct = $state<number | null>(null);

  function previewAct(index: number | null, draft?: ActPatch): void {
    if (!engine) return;
    if (index !== null) stopPlayingHere();
    shownAct = index;
    engine.previewAct(index, draft);
  }

  /**
   * What a choice of the Animate rows looks like on the drawing, tried or just kept
   * (`animatePreview.ts`): held here beside the pose, and let go by what lets a play go.
   */
  let choicePreview: AnimatePreview | null = null;
  let previewing = $state.raw<PreviewState>(NO_PREVIEW);

  const previewHost = $derived.by<PreviewHost>(() => ({
    state: previewing,
    lessMotion: prefersReducedMotion,
    onTry: (choice, by) => {
      // A mouse passing over the panel ends nothing that was started by a press.
      if (by === "mouse" && (playingHere || scrubbed !== null || pick.picking !== null)) return;
      stopPlayingHere();
      endPick();
      if (shownAct !== null) previewAct(null);
      choicePreview?.try(choice, by);
    },
    onLeave: () => choicePreview?.leave(),
    onKeep: (choice, write, playOn) => {
      const scenePlaysOn = playOn && playingHere;
      choicePreview?.keep(choice, () => runOnEngine(write, playOn), scenePlaysOn);
    },
    onShowIt: () => {
      // Only a play: letting go of what is being tried would leave nothing to show.
      if (playingHere || scrubbed !== null) stopPlayingHere();
      choicePreview?.showIt();
    },
    onUndo: () => runOnEngine((board) => board.undo()),
  }));

  /**
   * The keys of a row of choices are that row's, ahead of the board's own. Any other key
   * ends what is shown — and Escape does nothing else while a choice is only pointed at.
   */
  function onChoiceKeydown(event: KeyboardEvent): boolean {
    if ((eventOrigin(event) as Element | null)?.matches?.(BOARD) && arrowGoesOn(event)) return true;
    const itsOwn = rowTakesKey(event);
    if (itsOwn && (event.key !== "Escape" || previewing.trying)) return true;
    const pointedAt = event.key === "Escape" && previewing.trying !== null;
    choicePreview?.stop();
    if (pointedAt) {
      event.preventDefault();
      event.stopPropagation();
    }
    return itsOwn || pointedAt;
  }

  /** What the Animate and Scene rows speak of, brought to where nothing covers it. */
  function bringIntoSight(frameId: string | null): number {
    measureRoom();
    return engine?.showInRoom(frameId) ?? 0;
  }

  /**
   * The scene Play and its slider are for, at the top of the Scene and the Animate rows:
   * the one the selection is, or is in, and how long the engine says it lasts. The plan
   * is asked for once a `styleRevision` and only while such a scene is selected — never
   * once a frame, which is how often the playhead below moves.
   */
  const playScene = $derived.by(() => {
    const frameId =
      summary.scene?.frameId ?? (summary.enter ? sceneToPlay(summary.enter.scene) : null);
    const planned = frameId
      ? engine?.scenePlan().find((scene) => scene.frameId === frameId)
      : undefined;
    return planned ? { frameId: planned.frameId, lengthMs: planned.drawMs + planned.holdMs } : null;
  });
  const scenePlay = $derived.by<ScenePlayHost>(() => {
    const moment = playingHere ? herePlayhead : scrubbed;
    return {
      scene: playScene,
      playing: playingHere,
      at: moment !== null && moment.frameId === playScene?.frameId ? moment.tMs : null,
      onPlay: playSceneHere,
      onScrub: scrubSceneHere,
      turned: playScene !== null && isTurned(turned, playScene.frameId),
      onTurn: turnScene,
    };
  });

  /**
   * The picking and the pose, for the Animate rows of a phone's sheet and a tablet's
   * popover (`animateRows.ts` › `AnimateHost`). Here, where the desktop panel's are: the
   * sheet shuts for the tap it asked for, and the picking has to outlive it.
   */
  const animateHost = $derived.by<AnimateHost>(() => ({
    picking: pick.picking,
    onPick: togglePick,
    shownAct,
    onPreviewAct: previewAct,
    preview: previewHost,
    onOpened: () => bringIntoSight(playScene?.frameId ?? null),
    play: scenePlay,
    voice: voiceHost ?? undefined,
  }));

  /**
   * A press on the board lets the pose go — but not before the engine has read the
   * press. While a pose is shown the engine finds what was pressed **where it is shown**
   * (`engine/mod.rs` › `element_at`): a click on the hand of a raised arm is a click on
   * the hand. Ending the pose first, as this did, snapped the arm back under the click,
   * which then landed on bare paper and shut the panel. The engine lets its own pose go
   * once it has read the press (`engine/pointer.rs`); this only forgets that one was
   * shown, and — for a press the engine is never told of — ends it after the event.
   */
  function letPoseGoAfterPress(): void {
    if (shownAct === null) return;
    shownAct = null;
    queueMicrotask(() => engine?.previewAct(null));
  }

  function keepPose(): void {
    if (shownAct === null || !engine) return;
    shownAct = keptPose(shownAct, engine.selectionStyle().enter?.acts);
    if (shownAct !== null) engine.previewAct(shownAct);
  }

  /** Style patches from the panel: onto the selection, or the next element without one. */
  function applyStyle(patch: StylePatch): void {
    engine?.applyStyle(patch);
    if (engine && patch.variability) keepPen({ pressure: patch.variability });
    refreshStyle();
  }

  function previewStyle(patch: StylePatch): void {
    if (selectedCount > 0) engine?.previewStyle(patch);
    else engine?.setNextStyle(patch);
    refreshStyle();
  }

  /**
   * Picking a colour off the board (`eyeDropper.ts`): which of the two it is for, or `null`.
   * The colour becomes the next element's, or with something selected restyles it — the
   * oracle's own two answers (`App.tsx@1118751f:3090-3150`), and the panel's.
   */
  let eyeDrop = $state<ColorKind | null>(null);
  /** Where a mouse was as it began, so its swatch is there at once. A finger is nowhere. */
  let eyeDropFrom = $state.raw<{ x: number; y: number } | null>(null);

  function pickColour(kind: ColorKind): void {
    if (!engine || presenting) return;
    endPick();
    stopPlayingHere();
    openPicker = null;
    eyeDropFrom = formFactor === "desktop" ? lastPointer : null;
    eyeDrop = kind;
  }

  function pickedColour(color: string, target: ColorKind): void {
    eyeDrop = null;
    applyStyle(eyeDropPatch(target, color));
    // The press was on the board, over a sheet that is gone now: the keys are the board's.
    giveKeysBack(rootOf(chromeRoot));
  }

  setContext(BOARD_ASKS, {
    pickColour,
    traceOver,
    nextPiece,
    playInSteps,
    untrace,
  } satisfies BoardAsks);

  function copyStyles(): void {
    if (engine?.copyStyles()) notify("Copied styles.");
  }

  /**
   * Copy to the clipboard as a picture, and say how it went.
   *
   * The whole of what a copy *is* — the elements, the size, the MIME type, whether to copy
   * at all — is the engine's answer to one call (`clipboard.ts`), and this awaits the
   * browser's write and reports the outcome. **Every outcome is reported, including the
   * failures**: the oracle throws in both arms and both actions' `catch` puts the message
   * on screen (`actionClipboard.tsx@1118751f:176-184, 236-245`), so a copy that quietly
   * did nothing would be a behaviour this app has and the oracle does not.
   *
   * `copied` and the two refusals are the oracle's own sentences, and the success one
   * carries the engine's word for the scope rather than this file's selection count — which
   * is not the same number (`packages/element/src/selection.ts@1118751f:141-143`).
   */
  async function copyToClipboard(format: ClipboardFormatName): Promise<void> {
    if (!engine) return;
    const outcome = await copyAsClipboard(engine, format);
    notify(outcomeWords(outcome, format));
  }

  function pasteStyles(): void {
    engine?.pasteStyles();
    refreshStyle();
  }

  /** A preset by id — built-in or the viewer's own — applied through `applyStyle`, the
   *  same one-undo-step path the panel's own pickers use. */
  function applyStylePresetById(id: string): void {
    const preset = allPresets(userPresets).find((p) => p.id === id);
    if (preset) applyStyle(presetPatch(preset.style));
  }

  /** Captures the first selected element's look, or the next element's with nothing
   *  selected — `engine.getNextStyle()`, the same source `apply_style` itself falls back
   *  to. The font comes from `summary` instead: it is `selectionStyle()`'s own read of
   *  the same two cases (null on a mixed selection, same as every other field), and
   *  neither `DrawElementStyle` nor a `DrawElement` carries the next text's font on its
   *  own. Named generically; the panel's rename control is how it gets a real name. */
  function saveCurrentAsPreset(): void {
    if (!engine) return;
    const source = engine.getSelectedElements()[0] ?? engine.getNextStyle();
    const style = pickStyleFields({
      ...source,
      // What it is on the board, not the width as stored: `presetPatch` gives it back so.
      strokeWidth: summary.strokeWidthKey ?? undefined,
      fontFamily: summary.fontFamily ?? undefined,
      fontSize: summary.fontSizeKey ?? undefined,
      textAlign: summary.textAlign ?? undefined,
      fontWeight: summary.fontWeight ?? undefined,
      letterSpacing: summary.letterSpacing ?? undefined,
      squeeze: summary.squeeze ?? undefined,
    });
    userPresets = saveUserPreset(userPresets, `Preset ${userPresets.length + 1}`, style);
    persistUserPresets(localStorage, userPresets);
  }

  function renamePreset(id: string, name: string): void {
    userPresets = renameUserPreset(userPresets, id, name);
    persistUserPresets(localStorage, userPresets);
  }

  function deletePreset(id: string): void {
    userPresets = deleteUserPreset(userPresets, id);
    persistUserPresets(localStorage, userPresets);
  }

  /**
   * Where a key was pressed. The text being edited on the board is told apart from every
   * other field by its editor's name, because it is the one field a style chord reaches,
   * and an open overlay is told apart from all of them because it is holding the focus:
   * both guards below — the style chords and Enter's focus mode — then leave its keys
   * alone, and neither has to ask the question again.
   */
  function keyTarget(target: EventTarget | null): KeyTarget {
    const typing = textEdit !== null;
    if (typing && (target as Element | null)?.matches?.('textarea[aria-label="Text editor"]')) {
      return "textEditor";
    }
    if (insideOverlay(target) || insideOwnKeys(target)) return "overlay";
    return isTextField(target) ? "field" : "board";
  }

  /** One font size step, on the selection — the text being typed, while it is. */
  function stepFontSize(increase: boolean): void {
    engine?.stepFontSize(increase);
    refreshStyle();
  }

  /**
   * The chrome's style keys, ahead of the engine's: Ctrl/Cmd+Alt+C and +V copy and paste
   * styles, S, G and Shift+F open the pickers, Ctrl/Cmd+Shift+< and > step the font size
   * — see `styleShortcut`, which also declines every key that lands inside an open
   * overlay. On the capture phase, because the engine's listener sits on the canvas below
   * and would otherwise take Ctrl+Alt+C for an element copy and S for the lasso, and the
   * text editor stops every key it is given.
   */
  function onStyleShortcut(event: KeyboardEvent): void {
    const action = styleShortcut(event, {
      selected: summary.count,
      tool,
      strokeRow: panelVisible && shapeActions.strokeColor,
      backgroundRow: panelVisible && shapeActions.backgroundColor,
      fontRow: panelVisible && shapeActions.text,
      tracing: summary.tracing.count > 0,
      target: keyTarget(event.target),
    });
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (action === "copyStyles") copyStyles();
    else if (action === "pickStroke") pickColour("stroke");
    else if (action === "pickBackground") pickColour("background");
    else if (action === "toggleTracing") toggleTracing();
    else if (action === "pasteStyles") pasteStyles();
    else if (action === "fontSizeUp" || action === "fontSizeDown") {
      stepFontSize(action === "fontSizeUp");
    } else if (action === "fontPicker") openPicker = "font";
    else openPicker = action === "strokePicker" ? "stroke" : "background";
  }

  /** Whether the OS is currently asking for a dark UI. */
  function systemPrefersDark(): boolean {
    return (
      typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches
    );
  }

  /**
   * Repaints for the current preference.
   *
   * Split from the click handler because "system" has to be re-applied whenever the OS
   * changes its mind, not only when the user picks something.
   */
  function applyTheme(): void {
    themeMode = resolveThemeMode(themePreference, systemPrefersDark());
    // Before the tokens are read: the class is what swaps them.
    if (typeof document !== "undefined") {
      themeHost().classList.toggle("dark", themeMode === "dark");
    }
    const inkBefore = ink;
    const chrome = inked(
      chromeForMode(
        themeMode,
        canvasBackground,
        themeRoot ? getComputedStyle(themeRoot) : undefined,
        // Read after the class above was set: the accent is the mode's.
        themeRoot || typeof document === "undefined" ? undefined : getComputedStyle(themeHost()),
      ),
    );
    theme = chrome.theme;
    ink = chrome.ink;
    engine?.setTheme(paintedTheme(theme, presenting));
    const cur = engine?.getNextStyle();
    const followsTheme =
      cur?.strokeColor === DEFAULT_INK.light ||
      cur?.strokeColor === DEFAULT_INK.dark ||
      cur?.strokeColor === inkBefore;
    if (cur && followsTheme) {
      engine?.setNextStyle({ strokeColor: ink });
      refreshStyle();
    }
  }

  /** `chrome` as this board keeps its ink: one for both themes when the host asked. */
  function inked(chrome: DrawChromeTheme): DrawChromeTheme {
    return oneInk ? withOneInk(chrome, themeMode, keptInk) : chrome;
  }

  /**
   * The quick picks' theme. With one ink they are the light sheet's under both themes: a
   * pick is stored for a light sheet, and shown as the canvas will draw it (`inkShown`).
   */
  const picksMode = $derived<ThemeMode>(oneInk ? "light" : themeMode);

  // What the canvas draws a stored colour in, for a swatch beside it. Read by the colour
  // picker from the context, so the three inspectors between do not each hand it down.
  const pressOnlyCloses = (): void => engine?.pressOnlyCloses();
  setContext(CLOSING_PRESS, pressOnlyCloses);
  const inkShown = (color: string): string =>
    theme.darkInk === true && engine ? engine.inkOnScreen(color) : color;
  setContext(INK_SHOWN, inkShown);

  function pickTheme(preference: ThemePreference): void {
    themePreference = preference;
    if (hostTheme === undefined) {
      persistThemePreference(
        typeof localStorage === "undefined" ? undefined : localStorage,
        preference,
      );
    }
    applyTheme();
  }

  function themeHost(): HTMLElement {
    return themeRoot ?? document.documentElement;
  }

  // The host changed its theme after the board opened (`mountBoard`'s `setTheme`).
  $effect(() => {
    if (hostTheme === undefined || hostTheme === untrack(() => themePreference)) return;
    themePreference = hostTheme;
    untrack(applyTheme);
  });

  // The host changed its tokens under the same theme (`mountBoard`'s `refreshTheme`).
  let appliedThemeRevision = untrack(() => themeRevision);
  $effect(() => {
    if (themeRevision === appliedThemeRevision) return;
    appliedThemeRevision = themeRevision;
    untrack(applyTheme);
  });

  function pickGrid(patch: Partial<GridPreference>): void {
    applySnapModes(pickGridMode({ objectsSnap, grid }, patch));
  }

  /** `Alt+S` and the menu switch. */
  function flipObjectsSnap(): void {
    applySnapModes(toggleObjectsSnap({ objectsSnap, grid }));
  }

  /** The grid and object snapping change together, because turning one on turns the other off. */
  function applySnapModes(next: SnapModes): void {
    const storage = typeof localStorage === "undefined" ? undefined : localStorage;
    grid = next.grid;
    objectsSnap = next.objectsSnap;
    persistGridPreference(storage, grid);
    persistObjectsSnapPreference(storage, objectsSnap);
    engine?.setGrid(grid);
    engine?.setObjectsSnap(objectsSnap);
  }

  function pickCanvasBackground(color: string): void {
    canvasBackground = color;
    persistCanvasBackground(typeof localStorage === "undefined" ? undefined : localStorage, color);
    applyTheme();
  }

  /** The main menu switch and the palette command. */
  function toggleFocusMode(): void {
    focusModeEnabled = !focusModeEnabled;
    persistFocusModePreference(
      typeof localStorage === "undefined" ? undefined : localStorage,
      focusModeEnabled,
    );
  }

  /** The main menu's "Dynamic size" switch. */
  function toggleDynamicSize(): void {
    dynamicSize = !dynamicSize;
    persistDynamicSizePreference(
      typeof localStorage === "undefined" ? undefined : localStorage,
      dynamicSize,
    );
    engine?.setDynamicSize(dynamicSize);
  }

  /**
   * Zen mode: `Alt+Z`, the palette command and the exit button. Deliberately not persisted
   * — the oracle keeps it in app state and not in storage either
   * (`actionToggleZenMode.tsx@1118751f:18-26`), and a board that came back with its chrome
   * hidden would be a surprise nobody asked for.
   */
  function toggleZenMode(): void {
    zenMode = !zenMode;
  }

  let canvasHost: HTMLDivElement | undefined = $state();
  let chromeRoot: HTMLDivElement | undefined = $state();
  let imageInput: HTMLInputElement | undefined = $state();
  /**
   * Why the last image was refused, if it was.
   *
   * Shown rather than swallowed: a file that simply does not appear looks like the board
   * is broken, and the person who dropped it has no way to tell whether it was too big,
   * the wrong kind, or corrupt. Cleared on a timer so it does not become furniture.
   */
  let imageNotice = $state.raw<{ text: string; offer?: NoticeOffer } | null>(null);
  let imageNoticeTimer = 0;

  /** The one thing a notice can offer to do about what it says. */
  interface NoticeOffer {
    label: string;
    run: () => void;
    /** Whether it still has something to do: the notice goes as soon as it has not. */
    stands?: () => boolean;
    /** Said beside the open panel and not over it: it is no answer to what was done there, and
     *  its button would take the presses meant for the chat's box. */
    besidePanel?: boolean;
  }

  async function rename(next: string): Promise<void> {
    if (!(await onRename?.(next))) notify(RENAME_WORDS.refused);
  }

  function notify(text: string, offer?: NoticeOffer, forMs = offer ? 12_000 : 5_000): void {
    imageNotice = { text, offer };
    if (typeof window === "undefined") return;
    clearTimeout(imageNoticeTimer);
    // Longer with something to press: it is to be read, decided on and reached.
    imageNoticeTimer = window.setTimeout(() => (imageNotice = null), forMs);
  }

  /** A part of the app did not load: said on the board, with the way to have it. */
  function offerReload(trouble: Trouble): void {
    // The bar of a tab that has stopped has the one Reload.
    if (stopped) return;
    const { reload } = boardHost;
    if (trouble.reload === null || !reload) {
      notify(trouble.said);
      return;
    }
    const run = async (): Promise<void> => {
      if (await reload()) return;
      offerReload({ ...trouble, said: reloadWords(navigator.language).siteAway });
    };
    notify(trouble.said, { label: trouble.reload, run: () => void run() });
  }

  /** Counts the times the pen's rows were asked for: a small screen opens them at each. */
  let penRowsAsked = $state(0);

  /** Shows the Pressure row, wherever this screen keeps it. */
  async function showPenRows(): Promise<void> {
    imageNotice = null;
    penRowsAsked += 1;
    if (formFactor !== "desktop") return;
    if (collapsedSections.includes("style")) toggleSectionFold("style");
    await tick();
    chromeRoot
      ?.querySelector(`.draw-panel [role="group"][aria-label="${DRAW_WORDS.pressure.label}"]`)
      ?.scrollIntoView({ block: "center" });
  }

  /** A show begins with nothing said over it: what was said was about drawing. */
  function clearNotice(): void {
    clearTimeout(imageNoticeTimer);
    imageNotice = null;
  }
  $effect(() => {
    if (imageNotice?.offer?.stands?.() === false) clearNotice();
  });
  /** Where a dropped image should land; a picked one lands in the middle of the view. */
  let imageDropAt: { x: number; y: number } | null = null;

  /** A picture file, shrunk and decoded — or `null`, with why said on the board. */
  async function readPicture(file: File): Promise<Awaited<ReturnType<typeof readImageFile>>> {
    // Type, then shrink, then size: see `prepareImageFile` for why the order matters.
    const prepared = await prepareImageFile(file, downscaleImageFile);
    if ("rejection" in prepared) {
      notify(describeRejection(prepared.rejection));
      return null;
    }
    const decoded = await readImageFile(prepared.file);
    if (!decoded) notify(describeRejection("decode"));
    return decoded;
  }

  /**
   * Decode a file and hand it to the engine.
   *
   * Everything about *where* and *how big* on the board is the engine's — see
   * `insertImage` — so this does only what a browser must: check the file is one we can
   * read, shrink it to a size worth storing, decode it, and report the natural size.
   * Returns the new element's id, or null when the file was refused.
   */
  async function placeImageFile(file: File, at: { x: number; y: number }): Promise<string | null> {
    const decoded = await readPicture(file);
    if (!decoded) return null;
    return (
      engine?.insertImage(
        decoded.dataUrl,
        decoded.naturalWidth,
        decoded.naturalHeight,
        at.x,
        at.y,
      ) ?? null
    );
  }

  /**
   * Places image files and finishes the gesture the way Excalidraw's `insertImages` does
   * (it ends in `actionFinalize`, `App.tsx@1118751f:13010-13013`): everything placed is selected,
   * and the tool goes back to Select unless it is locked.
   *
   * The return to Select is not cosmetic. The engine deliberately ignores presses while
   * the image tool is active — a picker may be open — so an image dropped or pasted
   * while the tool was still "image" could not be picked up afterwards, which is exactly
   * "the image cannot be dragged".
   */
  async function placeImages(files: readonly File[], at: { x: number; y: number }): Promise<void> {
    const placed: string[] = [];
    // Several files stack from the point rather than landing on top of one another,
    // because the engine centres each on the point it is given.
    for (const [index, file] of files.entries()) {
      const id = await placeImageFile(file, { x: at.x + index * 24, y: at.y + index * 24 });
      if (id) placed.push(id);
    }
    if (placed.length > 1) engine?.select(placed);
    if (!toolLocked) handleToolSelect("select");
  }

  /** The file picker of the tracing picture, and the scene it was opened for. */
  let traceInput: HTMLInputElement | undefined = $state();
  let traceInto: string | null = null;

  /** "Trace over a picture…": in `frameId`, or with none in the scene she draws in. */
  function traceOver(frameId: string | null): void {
    traceInto = frameId;
    traceInput?.click();
  }

  /**
   * The picture chosen goes under the pen. The file is read as any picture's is; where it
   * lies, how large, how faint and in which scene are the engine's (`insertUnderlay`).
   */
  async function onTraceChosen(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    // As in `onImageChosen`: the same file chosen again has to be a change.
    input.value = "";
    const into = traceInto;
    traceInto = null;
    if (!file) return;
    const read = await readPicture(file);
    if (!read || !engine) return;
    const placed = engine.insertUnderlay(read.dataUrl, read.naturalWidth, read.naturalHeight, into);
    if (!placed) return;
    startTracing();
    // Laid in a scene she is not looking at — one made for it, or the first of a board she
    // was looking past the edge of — she is taken there.
    if (placed.madeScene || engine.tracingFacts().scene !== placed.frameId) {
      void flyToScene(placed.frameId);
    }
  }

  function tracePicture(id: string): void {
    if (engine?.setUnderlay(id, true)) startTracing();
  }

  /** An ordinary picture again, whole and in hand: what it is now in, she is told. */
  function untrace(id: string): void {
    stopPlayingHere();
    handleToolSelect("select");
    if (engine?.setUnderlay(id, false)) notify(TRACE_WORDS.ordinaryNow);
    refreshStyle();
    giveKeysBack(rootOf(chromeRoot));
  }

  /** It is there to be drawn over: the pen is taken, and she is told what it is not in. */
  function startTracing(): void {
    handleToolSelect("freedraw");
    refreshStyle();
    notify(TRACE_WORDS.landed);
    // Chosen from a menu that is gone, through the system's own dialog: her keys are for
    // drawing now, Alt+T the first of them.
    giveKeysBack(rootOf(chromeRoot));
  }

  function toggleTracing(): void {
    if (!engine) return;
    engine.setUnderlaysShown(!engine.getUnderlaysShown());
    refreshStyle();
  }

  /** Moved and resized: the pen again, which lets go of the picture. */
  function doneAdjusting(): void {
    engine?.endAdjusting();
    handleToolSelect("freedraw");
    refreshStyle();
    // The button that was pressed goes with the bar it was in.
    giveKeysBack(rootOf(chromeRoot));
  }

  /**
   * What she draws next begins a piece of the scene (`docs/reference/pieces.md`). The engine
   * notes it and writes nothing, so it is said, every time; and a scene just cut in pieces
   * that does not play in steps is offered to.
   */
  function nextPiece(afterPause: boolean): void {
    if (!engine) return;
    const { text, offer } = pieceSays(engine.nextPiece(afterPause));
    refreshStyle();
    notify(
      text,
      offer === null ? undefined : { label: PIECE_WORDS.inSteps, run: () => playInSteps(offer) },
    );
  }

  function playInSteps(frameId: string): void {
    runOnEngine((e) => e.playInSteps(frameId));
    notify(PIECE_WORDS.nowInSteps);
    // The button that was pressed goes with the notice, or the row, it was in.
    giveKeysBack(rootOf(chromeRoot));
  }

  /** A line that missed the scene she is cutting is said to have, once: it looks like any
   *  other, and is in no piece and no video. */
  const drewOutside = $derived(summary.pieces.outside);
  $effect(() => {
    if (drewOutside) untrack(() => notify(PIECE_WORDS.outside));
  });

  /** Enter on the board with nothing selected: a drawing tool's, and nobody else's. */
  function onPieceKey(afterPause: boolean): boolean {
    if (presenting || playingHere || !isDrawingTool(tool)) return false;
    nextPiece(afterPause);
    return true;
  }

  /** Shows a scene whole, clear of the panel — of the one the pen just taken brings, too. */
  async function flyToScene(frameId: string): Promise<void> {
    await tick();
    pathAnim?.cancel();
    visiting = null;
    measureRoom();
    engine?.zoomToFitScene(frameId);
  }

  /**
   * The tracing pictures are off the board while it is presented, followed or recorded: what
   * is shown and what is filmed are the drawing. From before a take begins, since what is on
   * the canvas as it does is its first picture. The engine keeps them out of a play and a
   * film by itself; a presentation and a recording are the page's to know of.
   */
  const tracingHushed = $derived(
    presenting ||
      (following && presentingPeer !== null) ||
      (recording !== null && recording.status !== "idle"),
  );
  $effect.pre(() => {
    engine?.setUnderlaysHushed(tracingHushed);
    untrack(refreshStyle);
  });

  /** What the canvas is painted in, which it is given again whenever this changes. */
  const canvasTheme = $derived(paintedTheme(theme, presenting));

  /** Off the board, and the board painted without them: a take's first picture is a copy of
   *  the canvas as it stands. A page nobody is looking at paints nothing, so not for ever. */
  async function clearTracing(): Promise<void> {
    if (!engine || engine.tracingFacts().count === 0) return;
    engine.setUnderlaysHushed(true);
    const painted = new Promise<void>((done) => {
      requestAnimationFrame(() => requestAnimationFrame(() => done()));
    });
    await Promise.race([painted, new Promise<void>((done) => setTimeout(done, 200))]);
  }

  function viewportCentre(): { x: number; y: number } {
    const rect = canvasHost?.getBoundingClientRect();
    return rect ? { x: rect.width / 2, y: rect.height / 2 } : { x: 0, y: 0 };
  }

  async function onImageChosen(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    // Cleared before any await: picking the same file twice in a row fires no `change`
    // event unless the value is reset, so the second attempt would silently do nothing.
    input.value = "";
    const at = imageDropAt ?? viewportCentre();
    imageDropAt = null;
    if (file) await placeImageFile(file, at);
    // The picker is the whole gesture; there is nothing to stay in the mode for.
    handleToolSelect("select");
  }

  /**
   * The picker was dismissed without a file.
   *
   * Without this the tool stayed on "image" with nothing to do, and since the engine
   * ignores presses under that tool, the whole board stopped responding until another
   * tool was chosen by hand. Excalidraw resets to Select on the same path
   * (`App.tsx@1118751f:12781-12797`).
   */
  function onImagePickerCancelled(): void {
    imageDropAt = null;
    if (tool === "image") handleToolSelect("select");
  }

  /** Whether an event landed somewhere that owns its own drop or paste — a field, a dialog. */
  function isOwnedElsewhere(target: EventTarget | null): boolean {
    const el = target instanceof Element ? target : null;
    return Boolean(
      el?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], dialog'),
    );
  }

  function hasFiles(event: DragEvent): boolean {
    return Array.from(event.dataTransfer?.types ?? []).includes("Files");
  }

  /**
   * A file dragged over any part of the editor.
   *
   * On the whole editor rather than the canvas alone: the toolbar, the inspector and the
   * zoom bar float *over* the canvas, so a drop that happened to land on one of them used
   * to be ignored — and a file drop nobody cancels is opened by the browser in the tab,
   * replacing the board. Excalidraw puts its handler on the container for the same reason
   * (`App.tsx@1118751f:2452`, `:4225-4236`).
   */
  function onChromeDragOver(event: DragEvent): void {
    // Cancelled everywhere, a dialog included. Whether the drop *places* anything is
    // decided on the drop; whether the browser opens the file in place of the board must
    // never depend on what happened to be under the pointer — an open dialog's backdrop
    // covers the whole editor, and a drop on it used to navigate the tab away.
    if (hasFiles(event)) event.preventDefault();
  }

  async function onChromeDrop(event: DragEvent): Promise<void> {
    if (!hasFiles(event)) return;
    // Cancelled for *any* file, image or not, and wherever it lands. A drop of a PDF
    // that nobody cancels is opened by the browser in this tab, and the board is gone.
    event.preventDefault();
    if (isOwnedElsewhere(event.target)) return;
    const files = imagesFrom(Array.from(event.dataTransfer?.files ?? []));
    if (files.length === 0) {
      notify(describeRejection("type"));
      return;
    }
    // Canvas-relative, whichever element the drop landed on: that is the space the engine
    // places things in.
    const rect = canvasHost?.getBoundingClientRect();
    const at = rect
      ? { x: event.clientX - rect.left, y: event.clientY - rect.top }
      : viewportCentre();
    await placeImages(files, at);
  }

  /** Where the pointer last was over the canvas, canvas-relative. Pasted images land here. */
  let lastPointer: { x: number; y: number } | null = null;

  /**
   * Pasting an image from the clipboard.
   *
   * On the capture phase of the editor, so it runs *before* the engine's own paste
   * listener on its container, and stops the event there when it handles it. That order
   * matters: with an image and no text on the clipboard the engine read no text and fell
   * back to its internal clipboard — so pasting a screenshot after copying some shapes
   * pasted the shapes. Files are read synchronously, before any await: the clipboard is
   * only readable during the event.
   *
   * Leaves pastes into fields and dialogs alone, as Excalidraw does (`App.tsx@1118751f:4772-4783`).
   *
   * A scene copied while a sticky note was four shapes is pasted with the note the engine
   * draws (`stickyNotes.ts`); any other text goes on to the engine's own listener.
   */
  function onChromePaste(event: ClipboardEvent): void {
    if (isOwnedElsewhere(event.target)) return;
    const files = imagesFrom(Array.from(event.clipboardData?.files ?? []));
    if (files.length === 0) {
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if (engine && looksLikeMermaid(text)) {
        event.preventDefault();
        event.stopPropagation();
        void pasteMermaid(engine, text);
        return;
      }
      const nonce = (): number => Math.floor(Math.random() * 0x7fffffff);
      const migrated = text ? migrateLegacyStickyJson(text, Date.now(), nonce) : null;
      if (migrated === null || !engine) return;
      event.preventDefault();
      event.stopPropagation();
      engine.pasteJson(migrated);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    void placeImages(files, lastPointer ?? viewportCentre());
  }

  /**
   * A pasted Mermaid definition goes in as its diagram, at the pointer and with the camera
   * left where it is, as the oracle's paste does (`App.tsx@1118751f:4686-4708`). A definition
   * that does not convert is pasted as the text it is: the oracle warns and falls through to
   * the same `addTextFromPaste` any other text reaches (`App.tsx@1118751f:4704-4708`), where
   * this used to re-paste the engine's internal buffer instead — never the definition. Said
   * only when it is the converter that did not load: nothing is wrong with the text.
   */
  async function pasteMermaid(target: DrawEngine, text: string): Promise<void> {
    const at = lastPointer ?? viewportCentre();
    const world = target.screenToWorld(at.x, at.y);
    try {
      target.insertJson(sceneJson(await mermaidToElements(text)), world);
    } catch (error) {
      if (!target.pasteText(text, world)) target.pasteJson(null, world);
      const trouble = await troubleWith(error, boardHost.reload !== undefined);
      if (trouble.missed) offerReload(trouble);
    }
  }

  /**
   * Choosing the image tool *is* the gesture.
   *
   * Excalidraw opens the picker straight away rather than waiting for a click on the
   * canvas. Hung off the engine's tool change rather than off the toolbar button so that
   * both ways in behave the same — pressing 9 used to set the tool and then sit there,
   * because only the button knew what the tool was for.
   */
  function openImagePicker(): void {
    imageDropAt = null;
    imageInput?.click();
  }

  let showEmbed = $state(false);
  /** The embed whose link the dialog is changing, rather than adding a new one. */
  let editingEmbed = $state<{ id: string; url: string } | null>(null);
  /**
   * The live frames, in screen pixels, as the engine reports them.
   *
   * Recomputed whenever the camera or the scene moves, because an `<iframe>` is a real
   * DOM element sitting over the canvas and has to keep up with the rectangle drawn
   * under it.
   */
  let embedFrames = $state.raw<EmbedFrame[]>([]);

  /**
   * The embed whose page has the pointer, if any.
   *
   * None of them by default. A frame that took every pointer event made the embed a hole
   * in the board: a press on it went to the video, so it could not be selected, moved or
   * resized from anywhere it covered. Now the board owns the pointer and a *click* in an
   * embed's middle hands it to the page — Excalidraw's `activeEmbeddable` — until the next
   * press on the board, or Escape, takes it back.
   */
  let activeEmbed = $state<string | null>(null);
  /** The embed whose middle the pointer rests on, for the "Click to interact" hint. */
  let hoverEmbed = $state<string | null>(null);
  /** The press that may turn out to be a click on an embed. */
  let embedPress: { x: number; y: number; at: number } | null = null;
  const embedIframes: Record<string, HTMLIFrameElement> = {};
  /** The embed the focus is in: it keeps it, in the view or out of it, until she leaves it. */
  let heldEmbed = $state<string | null>(null);

  /**
   * The focus has left an embed. Not when it is the window that lost it, to another one or to
   * another tab: the browser says the same of it, and what was active in the page still is.
   */
  function onEmbedLeft(event: FocusEvent & { currentTarget: HTMLElement }): void {
    if (!event.currentTarget.contains(rootOf(chromeRoot).activeElement)) heldEmbed = null;
  }

  /** Tab from a box that is out of sight goes to the board, and not on through the box. */
  function onEmbedKey(event: KeyboardEvent, frame: EmbedFrame): void {
    if (event.key !== "Tab" || frame.visible !== false) return;
    event.preventDefault();
    giveKeysBack(rootOf(chromeRoot));
  }
  /** The embeds that have been on screen, and so stay mounted — see `framesToMount`. */
  const seenEmbeds = new Set<string>();

  function refreshEmbedFrames(): void {
    // The film's camera is not the board's: the pages stay where they are until it is over.
    if (filming) return;
    embedFrames = engine
      ? framesToMount(parseEmbedFrames(engine.embedFramesJson()), seenEmbeds)
      : [];
    if (activeEmbed && !embedFrames.some((frame) => frame.id === activeEmbed)) {
      activeEmbed = null;
    }
  }

  /** The embed whose middle is at a screen point — and on top there, not under a shape. */
  function embedAt(x: number, y: number): EmbedFrame | null {
    const candidates = embedFrames.filter((frame) => isFrameCentre(frame, x, y));
    if (candidates.length === 0 || !engine) return null;
    const hit = engine.hitTest(x, y);
    return candidates.find((frame) => frame.id === hit?.id) ?? null;
  }

  /** On a click in an embed's middle: hand it the pointer, and start it if it plays. */
  function activateEmbedAt(point: { x: number; y: number }): void {
    const press = embedPress;
    embedPress = null;
    if (!press || tool !== "select" || embedFrames.length === 0) return;
    if (!isClick(press, { ...point, at: performance.now() })) return;
    const frame = embedAt(point.x, point.y);
    if (!frame) return;
    activeEmbed = frame.id;
    hoverEmbed = null;
    const message = playMessage(frame.url);
    const target = embedIframes[frame.id]?.contentWindow;
    if (message && target) target.postMessage(message, new URL(frame.url).origin);
  }

  function trackEmbed(node: HTMLIFrameElement, id: string) {
    embedIframes[id] = node;
    return {
      destroy() {
        if (embedIframes[id] === node) delete embedIframes[id];
      },
    };
  }

  const pageHostname = typeof location === "undefined" ? "" : location.hostname;

  /**
   * Once per frame while something may be moving an embed.
   *
   * The engine reports a change to the scene when a gesture is committed, not at every
   * move of it, so a frame placed only on scene changes stayed where the drag started and
   * jumped at the end — the page looked as if it had come loose from the board.
   */
  const scheduleEmbedRefresh = oncePerFrame(() => {
    refreshEmbedFrames();
    refreshSceneBoxes();
  });

  /**
   * What is read of the board as the window shows it: whether anything on it is in sight,
   * what the panel and the keys go by (whether there is a tracing picture to hide), and
   * where its pages go. Read when the camera moves, when the board comes in, when something
   * on it changes, when the window has a new size and when a film is over.
   */
  function readView(): void {
    contentVisible = engine?.contentInView() ?? true;
    // What a width counts goes by the scene in view until something has been made
    // (`selectionStyle().widthUnit`), and a pan is no scene change.
    styleRevision = engine?.styleRevision() ?? 0;
    if (
      (summary.tracing.count > 0 || shapeActions.nextPiece) &&
      engine?.tracingFacts().scene !== summary.tracing.scene
    ) {
      tracingLooks += 1;
    }
    // An `<iframe>` is a real element over the canvas; it has to keep up with the
    // rectangle drawn under it or it slides away as soon as anyone pans.
    refreshEmbedFrames();
    refreshSceneBoxes();
    refreshDrawnBeside();
  }
  const scheduleView = oncePerFrame(readView);
  // Clear of the zoom bar as well: it is a first look at something nobody has seen yet.
  const scheduleWhole = oncePerFrame(() => {
    const made = engine && wholeIfNew(slug, engine, () => measureRoom(true));
    if (made) sayHardToRead(made);
  });

  /** The template just added, until its window is shut: what is said is said over the board. */
  let templateAdded = $state.raw<Template | null>(null);
  $effect(() => {
    if (showTemplates || templateAdded === null) return;
    const added = templateAdded;
    templateAdded = null;
    untrack(() => sayHardToRead(added));
  });

  /** Under the dark theme, that a template has black ink, with the light theme a press away. */
  function sayHardToRead(template: Template): void {
    // Nor while she writes on the back of a scene, which comes close under where it is said.
    const stands = (): boolean =>
      writingOn === null &&
      hardToRead(template, { mode: themeMode, paper: canvasBackground, oneInk });
    if (!stands()) return;
    // The notice goes with the dark sheet, whoever changes it: this button, the menu, the system.
    const run = (): void => pickTheme("light");
    const label = TEMPLATE_WORDS.lightTheme;
    notify(TEMPLATE_WORDS.hardToRead, { label, run, stands, besidePanel: true });
  }

  const scheduleFilms = oncePerFrame(() => refreshFilms());

  // A scene the page hands in is not reported back — the page already has it — so it is
  // read here. In the next frame: the canvas has taken the scene by then, and has not yet
  // when the engine arrives (`oncePerFrame`), so a read in `onReady` is of an empty board.
  // Nor does the engine report that it has given the board back after a film, in the size
  // the window has by then.
  $effect(() => {
    void scene;
    drawingChanged = true;
    if (engine && !filming) scheduleView();
    if (engine) scheduleWhole();
    if (engine) scheduleFilms();
  });

  function insertEmbed(url: string): void {
    const at = viewportCentre();
    engine?.insertEmbed(url, at.x, at.y);
    refreshEmbedFrames();
    handleToolSelect("select");
  }

  /** The command palette's "Add rectangle / diamond / ellipse": a default-sized shape at
   *  the viewport's centre, selected, one undo step — so Ctrl+Arrow (flowchart) and Enter
   *  (focus mode's type-in-the-node) work on it immediately, keyboard-only. */
  function insertShapeAtViewportCentre(kind: "rectangle" | "diamond" | "ellipse"): void {
    if (!engine) return;
    const at = viewportCentre();
    const id = engine.insertDefaultShape(kind, at.x, at.y);
    if (id) handleToolSelect("select");
    refreshStyle();
  }

  /** The command palette's "Add <figure kind>": queues the figure, then inserts it at the
   *  viewport's centre exactly as `insertShapeAtViewportCentre` does. */
  function insertFigure(figure: FigureParams): void {
    if (!engine) return;
    const at = viewportCentre();
    engine.setNextFigure(figure);
    const id = engine.insertDefaultShape("figure", at.x, at.y);
    if (id) handleToolSelect("select");
    refreshStyle();
  }

  function handleToolSelect(next: DrawTool): void {
    tool = next;
    engine?.setTool(next);
    // Deliberately NOT calling setArrowheads here. It mutates the *current
    // selection*, and after drawing a shape that selection is the shape you just
    // drew — so picking the line tool silently stripped the head off the arrow
    // before it. Picking a tool must never edit an existing element. The engine
    // already defaults an arrow's head from its type (render::default_arrowhead),
    // so this was redundant as well as harmful.
  }

  /**
   * A tool picked on the bar, whose buttons take no focus. Where nothing has it — a board in
   * somebody else's page, just opened — the next key went nowhere. The oracle gives its board
   * the focus on a tool's pick too (`components/App.tsx@1118751f:6180-6182`). A field she is
   * typing in keeps it.
   */
  function pickFromBar(next: DrawTool): void {
    handleToolSelect(next);
    giveKeysIfNobodys(rootOf(chromeRoot));
  }

  /** Returning `true` claims the gesture, so the engine does not also act on it. */
  function handleCanvasPointerDown(
    point: { x: number; y: number },
    event?: PointerEvent,
  ): boolean | void {
    // A click the panel asked for is the panel's: claimed, the engine never hears of it.
    const picked = pressPick(pick, { button: event?.button ?? 0 });
    pick = picked.state;
    cardPress = null;
    pressFrom = point;
    pressTool = tool;
    if (picked.claim) {
      activeEmbed = null;
      embedPress = null;
      return true;
    }
    // Any other press is back to drawing: the show and the pose looked at are let go.
    stopPlayingHere();
    letPoseGoAfterPress();
    if (pressEndedEdit) {
      pressEndedEdit = false;
      if (tool === "text") return true;
    }
    // Any press on the board takes the pointer back from a page: a press inside the
    // page's own frame never reaches the canvas at all.
    activeEmbed = null;
    // On the back of a scene the press is the card's, whatever is drawn under it: a click
    // writes, and a drag does nothing. On its edge it takes the scene, as on the front.
    const again = (event?.button ?? 0) === 0 && isSecondPress(cardClick, point, performance.now());
    const card = again ? { id: cardClick!.id, edge: false } : cardUnder(point);
    if (card?.edge) engine?.pressScene(card.id);
    else if (card) {
      embedPress = null;
      cardPress = { id: card.id, part: again ? cardClick!.part : undefined, ...point };
      // A tap is followed by a mouse's press of its own, which would take the keys back from
      // the words while the card is still turning.
      if (event?.pointerType === "touch") event.preventDefault();
      return true;
    }
    const plain =
      !event ||
      (event.button === 0 && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey);
    embedPress = plain && card === null ? { x: point.x, y: point.y, at: performance.now() } : null;
    if (realtime && engine) {
      // A press on something another person holds does nothing to it; say why, rather
      // than leave it looking like the board stopped responding.
      if (card === null && (tool === "select" || tool === "eraser")) {
        const holder = engine.peerAt(point.x, point.y);
        if (holder) notify(heldNotice(peerStates.find((p) => p.clientId === holder)?.name));
      }
      startPreviews();
    }
    if (tool === "eraser") {
      // Only the trail is drawn here. What the sweep marks, how it fades and what the
      // release deletes are the engine's (`engine/eraser.rs`), so the press goes through
      // to it. This used to claim the gesture and run an eraser of its own, which asked
      // for the topmost element under each sample — so a stack of copies lost one copy
      // per pass, the top one answering every sample while the rest were never reached.
      eraserTrail.start(point.x, point.y);
    }
  }

  function handleCanvasPointerMove(point: { x: number; y: number }): void {
    if (mayMoveScenes(pressTool) && (embedFrames.length > 0 || sceneBoxes.length > 0)) {
      scheduleEmbedRefresh();
    }
    if (tool !== "eraser") return;
    eraserTrail.addPoint(point.x, point.y);
  }

  function handleCanvasPointerUp(point: { x: number; y: number }, event?: PointerEvent): void {
    settleWritingView(point, event);
    const released = releasePick(pick, { type: event?.type ?? "pointerup", ...point });
    pick = released.state;
    if (released.click && engine) {
      // The pointer's own pixels: where that is on the board, and what is there, is the
      // engine's to say.
      const answer = applyPick(engine, released.click);
      pick = settlePick(pick, answer, engine.getSelection(), performance.now());
      if (pick.picking === null) pickReturn = null;
      const refused = pickRefusal(released.click.picking, answer);
      if (refused) notify(refused);
      // A "set" that changed nothing emits nothing: the panel is read back here.
      refreshStyle();
      // Read back, the pose is shown again as the act now is (`keepPose`): only then
      // can the engine say that it shows the selection where its scene does not.
      const warned = pickWarning(released.click.picking, answer, engine.posedOutOfScene());
      if (warned) notify(warned);
      return;
    }
    if (cardPress) {
      const press = cardPress;
      cardPress = null;
      if (event?.type !== "pointercancel" && isCardClick(press, point)) {
        // The press is over, though the canvas host hears of it only after this: the style
        // panel opens for the scene now, so how near to come is asked with it in the way.
        dragging = false;
        const part = press.part ?? partAt(press.id, point.y);
        cardClick = { id: press.id, part, ...point, at: performance.now() };
        void writeOn(press.id, part);
      }
      return;
    }
    // The engine's host ends a gesture whose release never reached the canvas, on the
    // event that showed it (`engine/src/host/pointerInput.ts`). That is the end of a
    // gesture and not a click: no page is handed the pointer for it, and the canvas
    // host's own `pointerup`, which is what lets the style panel move again, is not coming.
    if (event && event.type !== "pointerup") {
      embedPress = null;
      dragging = false;
    }
    activateEmbedAt(point);
    if (tool === "eraser") eraserTrail.stop();
  }

  /** The tool in hand is being put back, and not taken: nothing opens or shuts for it. */
  let keepingTool = false;

  /**
   * Drops the gesture the engine has open, and keeps the tool and the selection.
   *
   * The engine's Escape is the only way to drop a gesture in progress — and it is what
   * the oracle does with a freedraw a second finger interrupts
   * (`App.tsx@1118751f:8618-8630`) — but it also clears the selection, which the
   * oracle's rule does not. So the selection is put back: a pinch is not a reason to
   * forget what was selected. Nor to put the pencil down, which Escape does with the
   * stroke it drops: the tool is put back too, and before the selection, since taking a
   * tool lets go of what is selected.
   *
   * `selected` is what was selected as the first finger landed (`touchGesture.ts` ›
   * `beforePress`), and not what is now: the press that finger made has since taken what
   * was under it, or let go of everything on the open board. Read here, a pinch left the
   * one selected and forgot the other. The oracle does both, its second finger ending the
   * first one's press as a release (`App.tsx@1118751f:8574`, `:9014-9016`, `:11420-11424`);
   * here that press is no click.
   *
   * What the first finger had dragged is not put back: the engine's Escape keeps a drag
   * where it was left (`engine/crates/draw-engine/src/engine/pointer_end.rs` ›
   * `cancel_pointer_step`), and it is the only way out of a gesture the engine gives.
   */
  function cancelEngineGesture(selected: readonly string[]): void {
    if (!engine) return;
    const held = engine.getTool();
    // The press a second finger interrupts is no click, and the selection dropped and
    // put back below is no change of selection.
    pick = holdPick(pick);
    // Nor is it one on a card: the lift of the last finger is still heard, and would write.
    cardPress = null;
    engine.cancelPointer();
    if (engine.getTool() !== held) {
      keepingTool = true;
      engine.setTool(held);
      keepingTool = false;
    }
    if (selected.length > 0 && engine.getSelection().length === 0) {
      engine.select([...selected]);
    }
    pick = resumePick(pick, engine.getSelection());
  }

  /**
   * The tab is about to stop editing until it is reloaded (`board/Board.svelte`): what was
   * being typed is kept, a gesture under way ends as Escape ends it, the others get back
   * what this person held, and their AI is let go. Whatever was open over the board is shut:
   * out of reach, it could not be.
   *
   * A show goes on, and so does a video being made (it is a show nobody watches): there is
   * no field and no gesture to end in either, and the focus stays where it is, because it is
   * what their keys are heard on — Escape first of all.
   *
   * Whether something typed is on no scene and never will be: it was waiting for one
   * somebody else has (`heldNotes`).
   */
  export function stopEditing(): boolean {
    if (!presenting) {
      textEditor?.end();
      // A frame's name, a number in the panel: a field keeps its value when it is left.
      const active = rootOf(chromeRoot).activeElement;
      if (active instanceof HTMLElement && chromeRoot?.contains(active)) active.blur();
      stopPlayingHere();
      // The engine's Escape: a shape or a stroke half drawn goes, one being moved stays
      // where it has got to.
      engine?.cancelPointer();
    }
    endPick();
    dragging = false;
    engine?.clearSelection();
    aiLink?.turnOff();
    aiPointer?.leave();
    webToolsGone = true;
    webToolsSwitch?.stop();
    closeWhatIsOpen();
    // Out of reach with the rest, and it may offer a Reload of its own.
    clearNotice();
    // The last save has these bytes, and is the board's to try again.
    heldBack?.dispose();
    const [notes, abouts] = [heldNotes.forget(), heldAbouts.forget()];
    return notes || abouts;
  }

  function closeWhatIsOpen(): void {
    showMainMenu = showExport = showMermaid = showAi = showAiConnect = false;
    showTemplates = showShare = showShortcuts = showClear = showPalette = showEmbed = false;
    // What she wrote in it is kept as she writes it (`video/newVideo.ts` › `keepDraft`).
    showVideo = false;
    filmMenu = null;
    showSplit = false;
    eraserMenuBy = null;
    profileOpen = inviteOpen = false;
    editingEmbed = null;
    vectorizeId = null;
    openPicker = null;
    menu = null;
    remoteDesk?.close();
    closeShapeSwitch();
  }

  /**
   * Ends a recording under way and keeps it, once the board is out of reach and its Stop
   * with it. Not in `stopEditing`: a show goes on to its end, and so does its recording.
   */
  export async function endRecording(): Promise<void> {
    await recordingSession?.finish();
  }

  /**
   * Ends a voice being given to a scene, and keeps it: the prompter's Stop is out of reach
   * too. What became of it, or `null` at once when there is none.
   */
  export function finishVoice(): Promise<VoiceEnd> | null {
    return boardVoice?.finish() ?? null;
  }

  /** A take this browser could not keep, which goes with the page unless it is downloaded. */
  export function hasUnkeptRecording(): boolean {
    return recording !== null && recording.unsaved !== null;
  }

  export function downloadUnkeptRecording(): void {
    void downloadRecording(UNSAVED);
  }

  /**
   * The canvas menu at a point, the way a long press opens it.
   *
   * The board's own menu path opens it: a `contextmenu` event on the canvas, which the
   * engine's pointer input turns into a hit test, a selection and a menu
   * (`engine/host/pointerInput.ts`). A menu of our own would be a second menu, with its
   * own rows and its own drift from the oracle's.
   *
   * The gesture the finger started is dropped first — the engine's Escape again — and
   * the selection it clears is put back afterwards, unless the menu's own hit test
   * found something to select instead.
   */
  let touchMenuSelection: readonly string[] | null = null;

  function openCanvasMenuAt(x: number, y: number): void {
    const canvas = canvasHost?.querySelector("canvas");
    if (!canvas || !engine) return;
    // A finger held down is no click: its lift writes nothing.
    cardPress = null;
    const selected = engine.getSelectedElements().map((element) => element.id);
    pick = holdPick(pick);
    engine.cancelPointer();
    const rect = canvas.getBoundingClientRect();
    touchMenuSelection = selected;
    try {
      canvas.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: rect.left + x,
          clientY: rect.top + y,
          button: 2,
        }),
      );
    } finally {
      touchMenuSelection = null;
    }
    if (selected.length > 0 && engine.getSelectedElements().length === 0) {
      engine.select(selected);
    }
    pick = resumePick(pick, engine.getSelection());
  }

  /**
   * Two fingers on the canvas.
   *
   * The controller owns the geometry (`touchGesture.ts`) and the engine owns the
   * camera: the zoom goes through `zoomAt` and the pan through `panBy`, so the camera
   * is moved the same way a mouse moves it and the board's own zoom-to-fit and
   * follow-the-presenter keep working.
   *
   * The listeners are on the **capture** phase of the canvas host, so a touch the
   * gesture claims is stopped before the engine's own pointer handling sees it: the
   * board draws nothing under two fingers, and a stroke the first finger began is
   * dropped rather than committed.
   */
  $effect(() => {
    const host = canvasHost;
    if (!host) return;
    const mayOpenMenu = (): boolean => {
      const held = engine?.getTool();
      return held === "select" || held === "lasso";
    };
    const controller = createTouchController({
      zoomAt: (x, y, factor) => engine?.zoomAt(x, y, factor),
      panBy: (dx, dy) => engine?.panBy(dx, dy),
      // The ids alone, and none of the elements: this is asked at every touch.
      beforePress: () => engine?.getSelection() ?? [],
      cancelGesture: cancelEngineGesture,
      openContextMenu: openCanvasMenuAt,
      mayOpenMenu,
    });
    const point = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      return {
        pointerId: event.pointerId,
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
        pointerType: event.pointerType,
      };
    };
    const swallow = (event: Event, result: { swallow: boolean }): void => {
      if (!result.swallow) return;
      event.stopPropagation();
      event.preventDefault();
    };
    const onDown = (event: PointerEvent): void => swallow(event, controller.down(point(event)));
    const onMove = (event: PointerEvent): void => swallow(event, controller.move(point(event)));
    const onUp = (event: PointerEvent): void => swallow(event, controller.up(point(event)));
    /**
     * The click a long press's lift produces.
     *
     * The menu opens under the finger that opened it, and the browser's compatibility
     * click — the one every touch produces — lands on the menu's own backdrop, which
     * would close the menu the long press had just opened. The click cannot be
     * prevented at the source (the press was not, and the engine needs it), so it is
     * swallowed here, on the window's capture phase, before the backdrop sees it.
     */
    const onClick = (event: MouseEvent): void => {
      if (!controller.consumeClick()) return;
      event.stopPropagation();
      event.preventDefault();
    };
    /** Android opens its own menu on a long press: refused as the controller's is. */
    const onMenu = (event: MouseEvent): void => {
      if (isRestingPress(event)) swallow(event, { swallow: !mayOpenMenu() });
    };
    // On the window, before the board's: the next press may be on the menu's backdrop.
    const onAnyDown = (): void => controller.pressed();
    window.addEventListener("pointerdown", onAnyDown, true);
    host.addEventListener("contextmenu", onMenu, true);
    host.addEventListener("pointerdown", onDown, true);
    host.addEventListener("pointermove", onMove, true);
    host.addEventListener("pointerup", onUp, true);
    host.addEventListener("pointercancel", onUp, true);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("pointerdown", onAnyDown, true);
      host.removeEventListener("contextmenu", onMenu, true);
      host.removeEventListener("pointerdown", onDown, true);
      host.removeEventListener("pointermove", onMove, true);
      host.removeEventListener("pointerup", onUp, true);
      host.removeEventListener("pointercancel", onUp, true);
      window.removeEventListener("click", onClick, true);
    };
  });

  /**
   * Reads the line plans of the pictures a scene draws in, and has the engine keep each
   * with its picture (`drawPlans.ts`, `docs/reference/playback.md` › "A picture is drawn
   * in"). Told to look whenever the board may hold a picture that wants one: once it is
   * loaded, at every change made here or by a peer, and when who holds what changes.
   */
  let planMaker: PlanMaker | null = null;
  $effect(() => {
    // The board as it was loaded: the canvas hands it to the engine as it arrives.
    void scene;
    if (engine) planMaker?.nudge();
  });

  function handleSceneChange(json: string): void {
    refreshFilms();
    touched = true;
    refreshStyle();
    planMaker?.nudge();
    onSceneChange?.(json, "local");
    drawingChanged = true;
    drawings += 1;
    scheduleView();
    refreshPathStops();
    refreshVoices();
    // An undo, most often, under a moment that is up: the same moment of what it now is.
    sceneScrub?.again(sceneLength);
    if (shapeSwitch) placeShapeSwitch();
    // Stopped, nothing goes out: a picture still being read when the tab stopped lands here.
    if (!realtime || stopped) return;
    liveBroadcast.observe(json);
    flushLive();
  }

  /**
   * Sends peers what they do not have yet — when it can be sent.
   *
   * Diffed against what peers already have: tombstones synthesised for soft-deletes,
   * and an explicit order when z-order moved without stamp changes. Nothing is taken
   * while the link is down, so what is drawn offline goes out on reconnect instead of
   * being marked as sent and dropped.
   */
  function flushLive(): void {
    if (!realtime || realtime.connectionStatus !== "connected") return;
    const patch = liveBroadcast.takePatch();
    if (patch) realtime.sendPatch(patch);
    tellOfHeldBack();
  }

  /**
   * A picture or a scene's voice too long for a frame of the live link went without its
   * bytes (`liveBroadcast.ts` › `FRAME_BLOB_CHARS`): the stored copy takes them, and the
   * room is told to read it once it has (`realtime/heldBack.ts`).
   */
  let heldBack: HeldBackBytes | null = null;

  function tellOfHeldBack(): void {
    if (liveBroadcast.takeHeldBack()) heldBack?.note();
  }

  /** What the room lacks of ours that only the stored copy brings it (`realtime/owedToCopy.ts`). */
  const owedToCopy = new OwedToCopy({
    isSaved: () => isStored(),
    announce: () => realtime?.sendStored(EVERYONE),
  });

  /** Everything done here is in the stored copy, by a save that came in its own time. */
  export function copySaved(): void {
    owedToCopy.saved();
  }

  /**
   * Tells the engine who holds what and what they are doing, once every claim has been
   * settled against ours — see `peerClaims.ts`. Only when that changed: the engine
   * repaints on every call.
   */
  function syncPeers(): void {
    if (!engine || !realtime) return;
    const resolved = resolvePeers(
      { clientId: realtime.profile.clientId, claims: realtime.ownClaims },
      peerStates,
    );
    const told = JSON.stringify(resolved);
    if (told === toldEngine) return;
    toldEngine = told;
    peersTold = resolved;
    engine.setPeers(resolved as unknown as DrawPeer[]);
    editorRevision += 1;
    sceneHolders = new Map(
      resolved.flatMap((peer) => peer.holds.map((id) => [id, peer.name] as const)),
    );
    // Where a peer is taking a scene or a page is in no scene change: it is a preview.
    if (sceneBoxes.length > 0 || embedFrames.length > 0) scheduleEmbedRefresh();
    tellOfLostWords([...heldNotes.lost(noteOf), ...heldAbouts.lost(aboutOf)].join("\n"));
    for (const { frameId, note } of heldNotes.due((id) => holderOf(id) !== undefined, noteOf)) {
      setSceneNote(frameId, note);
    }
    for (const { frameId, note } of heldAbouts.due((id) => holderOf(id) !== undefined, aboutOf)) {
      setSceneAbout(frameId, note);
    }
    waitingLooks += 1;
    // A sound that could not be put back on a scene somebody held (`onNotYet`).
    if (voicesRead === "") refreshVoices();
    // A picture somebody held is given no plan, and letting go of it changes nothing on the
    // board, so nothing else would have it looked at again.
    planMaker?.nudge();
  }

  /** The peer who holds element `id`, as the engine was last told. */
  function holderOf(id: string): { name: string } | undefined {
    return peersTold.find(
      (peer) => peer.holds.includes(id) || peer.preview.some((element) => element.id === id),
    );
  }

  /** How long the engine says scene `frameId` is; `null` when there is none. */
  function sceneLength(frameId: string): number | null {
    const scene = engine?.scenePlan().find((each) => each.frameId === frameId);
    return scene ? scene.drawMs + scene.holdMs : null;
  }

  /** Whether someone else holds scene `frameId`, saying whose it is when they do. */
  function sayHeld(frameId: string): boolean {
    const holder = holderOf(frameId);
    if (holder) notify(heldNotice(holder.name));
    return holder !== undefined;
  }

  /** Says what we now hold: the selection, each element with when it was taken. */
  function claimSelected(ids: readonly string[]): void {
    if (!realtime) return;
    const previous: Claims = realtime.ownClaims;
    const next = claimSelection(previous, ids, Date.now());
    const same =
      Object.keys(next).length === Object.keys(previous).length &&
      Object.keys(next).every((id) => id in previous);
    if (same) return;
    realtime.setClaims(next);
    // Ours changed, so who wins a race may have too.
    syncPeers();
  }

  // What a flowchart reveal or a fit keeps clear of, measured the oracle's way at the
  // keypress or click that moves the camera (`App.viewport.ts@1118751f:502`) — the chrome
  // may have moved since the last one. The engine eases the camera itself.
  function measureRoom(corners = false): void {
    if (!engine || !canvasHost || !chromeRoot) return;
    engine.setViewportOffsets(measureViewportOffsets(chromeRoot, canvasHost, corners));
  }

  /** The room for what was just added, once the panel has opened for it, and clear of the zoom bar
   *  as well: a first look, as `scheduleWhole` is. */
  const roomForAdded = (): Promise<void> => tick().then(() => measureRoom(true));

  /**
   * A diagram into this drawing, all of it in sight (`addInSight.ts`). Its way in is the AI's
   * answer's too, and a scene of it plays where it says (`insertScenes`). A template is put in
   * sight the same way once its typefaces are there (`templates/open.ts`), but as a paste is:
   * its scenes start off the path.
   */
  function addToView(scene: string): boolean {
    if (engine === null) return false;
    const board = engine;
    return addInSight(board, scene, viewportCentre(), roomForAdded, (json, at) =>
      board.insertScenes(json, at),
    );
  }

  /** Rows have opened over the board: what they are about is moved out from under them. */
  function showSelectionBeside(rows: Element): void {
    if (!engine || !canvasHost) return;
    measureRoom();
    engine.showSelectionBeside(coveredBy(rows, canvasHost));
  }

  function measureRevealRoom(event: KeyboardEvent): void {
    const reveal =
      event.key.startsWith("Arrow") && (event.ctrlKey || event.metaKey || event.altKey);
    const fit = event.shiftKey && /^Digit[123]$/.test(event.code);
    if (reveal || fit) measureRoom();
  }

  // Shift+1, Shift+2 and Shift+3 by click: the zoom bar, the board menu and the palette.
  function zoomToFit(): void {
    measureRoom();
    engine?.zoomToFit();
  }

  // Extra the oracle lacks: a small floating strip beside the node being created offers
  // the same 1/2/3 shape choice by click. Shown only while a cluster is pending
  // (`onFlowchartCreatingChange`) and positioned from the pending cluster's own bounds —
  // recomputed on every keypress that can move or grow it (`onFlowchartCreatingChange`
  // fires on every Ctrl/Cmd+Arrow, held-and-repeated included) and as the reveal moves
  // the camera under it.
  let flowchartCreating = $state(false);
  let flowchartStripPos = $state<{ x: number; y: number } | null>(null);

  function updateFlowchartStripPosition(): void {
    if (!engine || !currentCamera) {
      flowchartStripPos = null;
      return;
    }
    const bounds = boundsOf(engine.pendingFlowchartElements());
    if (!bounds) {
      flowchartStripPos = null;
      return;
    }
    const centre = worldToScreen(currentCamera, bounds.x + bounds.width / 2, bounds.y);
    flowchartStripPos = { x: centre.x, y: centre.y };
  }

  function chooseFlowchartShape(shape: ConversionType): void {
    // The strip is only ever given the three closed shapes, and a node has no arrow
    // form; a linear type reaching here would be a binding that had drifted, and is
    // dropped rather than cast into a shape the flowchart does not have.
    if (isLinearType(shape)) return;
    engine?.flowchartSetShape(shape);
  }

  // Tab's shape switch (`shapeSwitch.ts`): open from the first Tab over the board until
  // Escape, a press on the canvas, or a selection left with nothing to switch — and kept
  // under the selection as the camera, the shapes and their type move.
  const SHAPE_SWITCH = "Switch shape";
  let shapeSwitch = $state<{
    x: number;
    y: number;
    current: ConversionType | null;
    types: readonly ConversionType[];
  } | null>(null);

  function onShapeSwitchKey(event: KeyboardEvent): void {
    if (!engine || presenting) return;
    const action = switchKey(event, {
      open: shapeSwitch !== null,
      switchable: engine.canConvertSelection(),
      onBoard: (event.target as Element | null)?.matches?.('[role="application"]') ?? false,
    });
    if (!action) return;
    // Escape still does its own job below: it closes the switch on the way.
    if (action === "close") {
      closeShapeSwitch();
      return;
    }
    event.preventDefault();
    if (action === "open") engine.beginConversion();
    else engine.convertSelection(null, action === "forward");
    placeShapeSwitch();
  }

  function placeShapeSwitch(): void {
    if (!engine || !currentCamera) return;
    const selected = engine.getSelectedElements();
    const bounds = boundsOf(selected);
    if (!bounds) {
      closeShapeSwitch();
      return;
    }
    // The type and the types on offer are the engine's reading of the selection — see
    // `shapeSwitch.ts`. A selection with nothing switchable closes the panel, as the
    // oracle's does rather than offering a choice between two families.
    const current = engine.sharedConversionType();
    const types = switchTypes(current);
    if (!types.length) {
      closeShapeSwitch();
      return;
    }
    shapeSwitch = { ...switchPanelAt(bounds, currentCamera), current, types };
  }

  function closeShapeSwitch(): void {
    if (!shapeSwitch) return;
    shapeSwitch = null;
    engine?.endConversion();
  }

  // Our gesture in progress, streamed to peers while it runs so a shape moves on their
  // screens as it moves on ours. At most once per `previewInterval`, only when something
  // changed and someone is there to see it, and ended once the gesture is: after its
  // commit, which went out as a patch from the pointer-up itself.
  let previewRaf = 0;
  let previewSent = false;
  let previewJson = "";
  let previewAt = 0;

  function startPreviews(): void {
    if (!previewRaf) previewRaf = requestAnimationFrame(previewTick);
  }

  function previewTick(): void {
    previewRaf = 0;
    if (!engine || !realtime) return;
    // A text being typed is a gesture too (`engine/text_session.rs`): the words appear on
    // everyone's screen as they are written, and it is held while they are.
    const running = dragging || engine.linearInProgress() || textEdit !== null;
    if (!running || peers.length === 0) {
      if (previewSent) {
        realtime.sendPreviewEnd();
        previewSent = false;
        previewJson = "";
      }
      if (!running) return;
    } else if (
      realtime.connectionStatus === "connected" &&
      performance.now() - previewAt >=
        Math.max(previewInterval(previewJson.length), previewPace(peers.length))
    ) {
      const elements = engine.gestureElements() as unknown as StampedElement[];
      const json = JSON.stringify(elements);
      if (elements.length > 0 && json !== previewJson) {
        realtime.sendPreview(elements);
        previewSent = true;
        previewJson = json;
        previewAt = performance.now();
      }
    }
    previewRaf = requestAnimationFrame(previewTick);
  }

  /** Merges a peer's patch — from the socket, or from the server when catching up. */
  function applyRemote(incoming: ScenePatch<StampedElement>): void {
    if (!engine) return;
    if (!incoming.elements?.length && !incoming.order?.length) return;
    // Pictures its sender left off, because this client has them: put back before
    // anything reads the patch, or the autosave would save an image without its picture.
    // And of a copy behind the one here, only what the one here lacks: the page's own
    // record takes whatever it is handed, and an edit made here would be out of the save.
    const elements = liveBroadcast.taken(liveBroadcast.withPictures(incoming.elements ?? []));
    const patch: ScenePatch<StampedElement> = incoming.order
      ? { elements, order: incoming.order }
      : { elements };
    // Merge by id, never paste. `pasteJson` mints fresh ids, so feeding remote edits
    // through it duplicated every one of them — and because the result was then
    // broadcast back, two clients grew the board without bound.
    //
    // `applyRemotePatch` emits no scene event, so nothing echoes back to the peer that
    // sent it. We still feed the host `onSceneChange` so `live` / autosave see peer
    // deletes and updates.
    const payload: {
      type: string;
      version: number;
      elements: StampedElement[];
      order?: string[];
    } = {
      type: "osidraw",
      version: 1,
      elements: patch.elements ?? [],
    };
    if (patch.order) payload.order = patch.order;
    if (!engine.applyRemotePatch(JSON.stringify(payload))) return;
    refreshFilms();
    touched = true;
    refreshStyle();
    planMaker?.nudge();
    liveBroadcast.adoptRemote(patch);
    // Order-only patches carry no elements; exportJson is the safe host sync.
    // Otherwise a delta keeps tombstones visible to the autosave tracker.
    onSceneChange?.(
      patch.order?.length ? engine.exportJson() : remotePatchToSceneEvent(patch),
      "remote",
    );
    drawingChanged = true;
    drawings += 1;
    scheduleView();
    refreshPathStops();
    refreshVoices();
    sceneScrub?.again(sceneLength);
  }

  /**
   * After the live link comes back: what peers did while it was down reached the
   * server but not us, and nothing would ever resend it. Read the board and merge it —
   * the merge keeps whichever copy of each element is newer, so what we did offline
   * stands. Best effort: if the read fails, the next reconnect tries again.
   */
  async function catchUp(): Promise<void> {
    if (!fetchLatest) return;
    // One read at a time, and at most one more after it: in a crowded room several people
    // say "the copy has it" within a moment of each other, and each is the same copy.
    if (catchingUp) {
      catchUpAgain = true;
      return;
    }
    catchingUp = true;
    try {
      do {
        catchUpAgain = false;
        let elements: StampedElement[];
        try {
          elements = await fetchLatest();
        } catch {
          return;
        }
        // The copy may be behind this screen by the second an edit takes to be saved:
        // `applyRemote` takes only what is newer, and what is here lacks.
        applyRemote({ elements });
      } while (catchUpAgain);
    } finally {
      catchingUp = false;
    }
  }

  let catchingUp = false;
  let catchUpAgain = false;
  /** The crowded room's one late read of the online copy after joining — see `startLive`. */
  let lateCatchUp: ReturnType<typeof setTimeout> | null = null;

  /**
   * Presentation mode: the board's frames as slides, shown one at a time.
   *
   * Everything that decides *which* slide and *what to do with a key* is pure, in
   * `presentation.ts`; everything here is wiring it to the engine, the camera and the
   * live link. Nothing can be edited while presenting — the tool is forced to `laser`,
   * which the engine already treats as a gesture with nothing behind it
   * (`engine/pointer.rs`), and every key but `Tab` is caught before it reaches the
   * engine's own listener (see `onPresentKeydown`).
   */

  /** `prefers-reduced-motion`, read fresh each time: it is a standing OS setting, not
   *  something that changes mid-session, but reading it once at module load would miss
   *  a browser started before the preference existed. */
  function prefersReducedMotion(): boolean {
    return (
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  /** The board area a slide is fit into — `canvasHost`'s own box, which is what the
   *  camera's `x`/`y`/`scale` are already relative to (see `viewportCentre`). */
  function viewportSize(): { width: number; height: number } {
    const rect = canvasHost?.getBoundingClientRect();
    return { width: rect?.width ?? 0, height: rect?.height ?? 0 };
  }

  /**
   * Captured ahead of the engine's own key listener — same reason and same technique as
   * `onStyleShortcut` — because the engine's `onRequestTextEdit` carries no origin: a
   * double-click and an Enter both arrive as the identical request. Set unconditionally
   * on a plain Enter over the board, and cleared by the following microtask whether or
   * not this press turns out to open an edit at all, so a later double-click is never
   * mistaken for a keyboard one.
   */
  function onFocusModeKeydown(event: KeyboardEvent): void {
    if (
      event.key === "Enter" &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      keyTarget(event.target) === "board"
    ) {
      pendingKeyboardTextEdit = true;
      // Not `queueMicrotask`: the DOM runs a microtask checkpoint after *every* listener in
      // one event's dispatch, capture and bubble alike, so a microtask queued here would
      // reset the flag before the engine's own bubble-phase listener — several callbacks
      // later in the same dispatch — ever ran. `setTimeout` waits for the whole chain to
      // settle instead, same as `pressEndedEdit`'s reset below.
      setTimeout(() => (pendingKeyboardTextEdit = false));
    }
  }

  /** Eases the camera in on the shape just entered from the keyboard. */
  function enterFocusMode(): void {
    if (!engine) return;
    const entered = engine.getSelectedElements();
    const bounds = boundsOf(entered);
    if (!bounds) return;
    // Where the camera is headed, not where it is: Enter pressed while a reveal still
    // eases, or the way back from the last label, would otherwise come back to a camera
    // halfway there — and leave the board zoomed in a little further after each label.
    cameraBeforeFocus = focusAnim?.heading() ?? engine.cameraTarget;
    const target = focusCamera(bounds, viewportSize(), cameraBeforeFocus, {
      natural: naturalZoom(entered),
    });
    focusAnim?.cancel();
    focusAnim = animateCamera(engine.camera, target, (camera) => setCameraExact(engine!, camera), {
      reducedMotion: prefersReducedMotion(),
      source: engine,
    });
  }

  /** Eases back to the camera from before `enterFocusMode`, if it ran. */
  function exitFocusMode(): void {
    if (!engine || !cameraBeforeFocus) return;
    const restore = cameraBeforeFocus;
    cameraBeforeFocus = null;
    focusAnim?.cancel();
    focusAnim = animateCamera(engine.camera, restore, (camera) => setCameraExact(engine!, camera), {
      reducedMotion: prefersReducedMotion(),
      source: engine,
    });
  }

  /** The live scene's elements, as `presentation.ts` needs them. */
  function currentSlideElements(): SlideElement[] {
    if (!engine) return [];
    const parsed = JSON.parse(engine.exportJson()) as { elements?: SlideElement[] };
    return parsed.elements ?? [];
  }

  /** A step by hand waits for its slide's pictures, and flies once all are here. */
  let wholeStep: WholeStep | null = null;

  /** Animates (or, for reduced motion, jumps) the camera to `index`, and tells the live
   *  link — a peer's `sendPresent` in `enterPresent`, this component's own on every
   *  later move. Clamped, so a stale index from a resize never goes out of range.
   *  `played`: the player asks, which has the scene's pictures ready already; a step by
   *  hand goes once they are (`wholeStep.ts`). */
  function showSlide(
    index: number,
    options: { instant?: boolean; played?: boolean; onDone?: () => void } = {},
  ): void {
    if (!engine) return;
    slideIndex = Math.min(Math.max(index, 0), Math.max(slides.length - 1, 0));
    const slide = slides[slideIndex];
    presentAnim?.cancel();
    const go = (fly: boolean): void => {
      if (!slide?.bounds) {
        options.onDone?.();
        return;
      }
      presentAnim = flyCamera(fitCamera(slide.bounds, viewportSize(), slideMargin(slide)), {
        instant: options.instant || !fly,
        onDone: options.onDone,
      });
    };
    if (options.played || !wholeStep) {
      wholeStep?.cancel();
      go(true);
    } else {
      wholeStep.to(slide?.frameId ?? null, go);
    }
    if (realtime) realtime.sendPresent(slide?.frameId ?? null);
  }

  /**
   * A scene's voice (`docs/reference/recording.md` › "A voice on each scene"): recorded or
   * brought in from its row, written on its frame by the engine, and heard with the scene
   * whenever the scene is played. Everything of it is `lib/sound/`; this holds what the
   * rows are drawn from and forwards what they ask.
   */
  let boardVoice: BoardVoice | null = null;
  let voiceState = $state<VoiceState>({
    status: "idle",
    frameId: null,
    ms: 0,
    level: 0,
    notice: null,
    about: null,
  });
  /**
   * The scenes' voices as the engine lists them, read again when the scene changes — and
   * before anything is played or shown of them: a drawing opened with voices on it changes
   * nothing, and was silent until something did.
   */
  let sceneVoices = $state.raw<VoiceFacts[]>([]);
  let voicesRead = "";
  /** Scenes with no voice for which this browser keeps a take (`sound/takeStore.ts`). */
  let voiceOffers = $state<string[]>([]);

  function refreshVoices(): void {
    if (!engine || !boardVoice) return;
    const voices = engine.sceneVoices();
    const read = JSON.stringify(voices);
    if (read === voicesRead) return;
    voicesRead = read;
    sceneVoices = voices;
    // A voice came, went or lost its sound: what this browser keeps is looked at again.
    lookForLostVoices();
  }

  function lookForLostVoices(): void {
    void boardVoice?.lookForLost().then((offers) => (voiceOffers = offers));
  }

  /**
   * The take's state, for the rows. What went wrong is said on the row of its scene
   * (`SceneVoiceRow.svelte`); where no such row is on screen — the scene was undone while
   * she recorded it, from its own rows — over the board, as every other refusal is.
   */
  function onVoiceState(state: VoiceState): void {
    voiceState = state;
    const { notice, about } = state;
    if (notice === null) return;
    const listed = showPath && !collapsedSections.includes("voice");
    if (!listed && !(about && engine?.getSelection().includes(about))) notify(notice);
  }

  /** The scene a take is being recorded for, while the microphone is asked for or on. */
  const promptedId = $derived(
    voiceState.status === "asking" || voiceState.status === "recording" ? voiceState.frameId : null,
  );
  /**
   * That scene's place in the film, its name and its sentence: what the prompter shows.
   * Read once a take, not once a tick of its clock — it reads the whole scene.
   */
  const prompted = $derived.by(() => {
    if (promptedId === null) return null;
    const all = currentSlideElements() as (SlideElement & { scene?: { note?: string } })[];
    const stops = slidesOfFilm(all, filmOfScene(membership, promptedId) ?? null).filter(
      (stop) => stop.frameId,
    );
    const at = stops.findIndex((stop) => stop.frameId === promptedId);
    return {
      title: SOUND_WORDS.scene(at + 1, stops[at]?.name ?? ""),
      sentence: all.find((element) => element.id === promptedId)?.scene?.note ?? "",
    };
  });

  const voiceHost = $derived.by<SceneVoiceHost | null>(() => {
    const voice = boardVoice;
    if (!voiceReady || !voice) return null;
    return {
      voices: sceneVoices,
      state: voiceState,
      canRecord: voice.canRecord,
      offers: voiceOffers,
      listening: playingHere ? (playing[0]?.frameId ?? null) : null,
      onRecord: (frameId) => {
        if (sayHeld(frameId)) return;
        voice.wake();
        void voice.session.record(frameId);
      },
      onStop: () => void voice.session.stop(),
      onCancel: () => voice.session.cancel(),
      onBringIn: (frameId, file) => {
        if (sayHeld(frameId)) return;
        stopPlayingHere();
        void voice.session.bringIn(frameId, file);
      },
      onRemove: (frameId) => {
        if (sayHeld(frameId)) return;
        stopPlayingHere();
        void voice.remove(frameId);
      },
      onTrim: (frameId, from, to) => {
        if (sayHeld(frameId)) return;
        stopPlayingHere();
        if (engine?.trimSceneVoice(frameId, from, to)) voiceWritten();
      },
      onListen: playSceneHere,
      onPutBack: (frameId) => {
        if (!sayHeld(frameId)) void voice.putBack(frameId);
      },
      onDismiss: () => voice.session.dismiss(),
      onWake: () => voice.wake(),
    };
  });

  /** The engine wrote a voice: the panel and the lengths that follow from it are read again. */
  function voiceWritten(): void {
    refreshStyle();
    refreshVoices();
    refreshPathStops();
  }

  /**
   * Whether scene `frameId` can be shown whole **and heard**: its pictures decoded
   * (`engine.sceneReady`) and its voice (`sound/voiceBank.ts`). Both are polls that start
   * the work when first asked, so both are asked every time — and the voice of the scene
   * after it too, which is then decoded while this one plays.
   */
  function sceneWhole(frameId: string): boolean {
    const pictures = engine?.sceneReady(frameId) ?? true;
    const voice = boardVoice?.bank.ready(frameId) ?? true;
    const next = playing[playing.findIndex((scene) => scene.frameId === frameId) + 1];
    if (next) boardVoice?.bank.ready(next.frameId);
    return pictures && voice;
  }

  /**
   * Playing the board as a video (`scenePlayer.ts`, `docs/reference/playback.md`): the
   * presentation, with each scene drawn in and held and the next one followed on its own.
   * The player owns the clock; what a scene looks like at a moment is the engine's.
   */
  let scenePlayer: ScenePlayer | null = null;
  let play = $state<PlayerState>({ status: "idle", index: 0 });
  /** A film is on: playing, or paused. */
  const filmOn = $derived(play.status === "playing" || play.status === "paused");
  /** The scenes being played, so a scene's index is turned back into its slide. */
  let playing: { frameId: string }[] = [];
  /** A recording that was started to capture this play, and ends when it does. */
  let recordingThePlay = $state(false);

  /**
   * One scene played where it is, from the Animate section's "Play this scene": no
   * presenting, no camera, the panel left where it was. The same player; the show is let
   * go by the next thing a person does to the board or the panel.
   */
  let playingHere = $state(false);

  /** When the scene played here is in sight: its clock waits for the view to get there. */
  let hereInSight = 0;

  /** `atOnce` for a voice being recorded over it: the clock is the recording's own. */
  function playSceneHere(frameId: string, atOnce = false): void {
    if (!engine || !scenePlayer || presenting) return;
    clearNotice();
    // Inside her press: a browser gives no sound that is asked for a frame later.
    boardVoice?.wake();
    if (playingHere) {
      stopPlayingHere();
      return;
    }
    const scene = engine.scenePlan().find((each) => each.frameId === frameId);
    if (!scene) return;
    refreshVoices();
    endPick();
    if (shownAct !== null) previewAct(null);
    choicePreview?.stop();
    // A moment being looked at gives way to the play, which starts the scene over.
    sceneScrub?.stop();
    hereInSight = performance.now() + (atOnce ? 0 : bringIntoSight(frameId));
    playing = [scene];
    playingHere = true;
    scenePlayer.play([scene], 0);
  }

  function stopPlayingHere(): void {
    // A moment looked at from the slider is let go by the same things a play is, and so
    // is a choice shown on the drawing.
    sceneScrub?.stop();
    choicePreview?.stop();
    boardVoice?.player.stop();
    if (!playingHere) return;
    playingHere = false;
    herePlayhead = null;
    scenePlayer?.stop();
  }

  /**
   * One moment of a scene, from the slider beside "Play this scene" (`video/scrub.ts`):
   * the board shows the scene as it is that long after it began, until the next thing a
   * person does to the board or the panel. Like a play, it is a way of looking — the
   * engine writes nothing while it lasts.
   */
  let sceneScrub: SceneScrub | null = null;
  let scrubbed = $state<Moment | null>(null);
  /** Where the scene played here has got to: what the slider follows. */
  let herePlayhead = $state<Moment | null>(null);

  function scrubSceneHere(frameId: string, tMs: number | null): void {
    if (!engine || !sceneScrub || presenting) return;
    boardVoice?.wake();
    if (tMs === null) {
      sceneScrub.stop();
      return;
    }
    if (playingHere) {
      playingHere = false;
      herePlayhead = null;
      scenePlayer?.stop();
    }
    endPick();
    if (shownAct !== null) previewAct(null);
    choicePreview?.stop();
    sceneScrub.to(frameId, tMs);
  }

  /**
   * What the panel, a phone's sheet and a tablet's popover write through: an engine
   * action, and the panel read back.
   *
   * The engine writes nothing while a scene is played, so a scene played from the Animate
   * section goes first — unless the write is one of **how a thing keeps moving**
   * (`playOn`, a motion's row of `AnimateRows.svelte`): then the show steps aside for the
   * write and plays on with the change in it (`scenePlayer.ts` › `aside`). A motion is
   * only ever seen in a show; a pick that ended the show left nothing to see the pick by.
   */
  function runOnEngine(action: (engine: DrawEngine) => void, playOn = false): void {
    const board = engine;
    if (!board) return;
    if (playOn && playingHere && scenePlayer) {
      scenePlayer.aside(() => action(board));
    } else {
      stopPlayingHere();
      action(board);
    }
    refreshStyle();
  }

  /** Starts playing from the slide at `from`. Presenting already. */
  function beginPlay(from: number): void {
    if (!engine || !scenePlayer) return;
    // The player gets its own scenes ready, two at a time.
    wholeStep?.cancel();
    clearNotice();
    boardVoice?.wake();
    refreshVoices();
    const scenes = scenesToPlay(slides, engine.scenePlan());
    playing = scenes;
    const frameId = slides[from]?.frameId;
    scenePlayer.play(
      scenes,
      Math.max(
        0,
        scenes.findIndex((scene) => scene.frameId === frameId),
      ),
    );
  }

  /** Presents, and plays: from the selected scene when asked and there is one, else the first. */
  async function playScenes(fromSelection: boolean): Promise<void> {
    if (!engine) return;
    // Before anything is waited for: this is still her press.
    boardVoice?.wake();
    const selected = fromSelection
      ? engine.getSelectedElements().find((element) => element.type === "frame")?.id
      : undefined;
    if (!presenting)
      await enterPresent({
        film: selected ? (filmOfScene(membership, selected) ?? null) : current.name,
      });
    beginPlay(
      Math.max(
        0,
        slides.findIndex((slide) => slide.frameId === selected),
      ),
    );
  }

  /** The presentation bar's Play: pauses and resumes a play, or starts one from this slide. */
  function togglePlay(): void {
    boardVoice?.wake();
    if (filmOn) scenePlayer?.toggle();
    // Over, it is the film that is played again, and not its last scene.
    else beginPlay(play.status === "ended" ? 0 : slideIndex);
  }

  /** Records the whole board as a video: plays it from the first scene, and stops with it. */
  async function recordVideo(): Promise<void> {
    if (!engine || !recordingSession || recording?.status !== "idle") return;
    boardVoice?.wake();
    refreshVoices();
    if (!presenting) await enterPresent();
    // The chrome has left and the canvas has its presenting size: now it is the picture.
    await tick();
    // The first scene's pictures, decoded before anything is filmed: the player shows
    // nothing of a scene that is not whole, and the take would open on the board as it
    // is edited until it was.
    const first = scenesToPlay(slides, engine.scenePlan())[0];
    if (first) {
      await untilReady(
        () => engine?.sceneReady(first.frameId) ?? true,
        (run) => requestAnimationFrame(run),
      );
    }
    // The voices are heard as it plays, and recorded with it.
    const voice = sceneVoices.length > 0 ? boardVoice : null;
    await recordingSession.start(voice ? (microphone) => voice.tap(microphone) : undefined);
    if (recordingSession.current.status !== "recording") return;
    recordingThePlay = true;
    beginPlay(0);
  }

  /** The page above is told when the board is shown, recorded or exported, and when not. */
  const busyShowing = $derived.by(() =>
    showBusy({
      presenting,
      // A moment looked at from the slider is a show too: the board is not as drawn.
      playingHere: playingHere || scrubbed !== null,
      exporting: filming,
      recording: recording?.status ?? null,
    }),
  );
  $effect(() => {
    onBusy?.(busyShowing);
    if (!busyShowing) void librarySession?.free();
  });

  /**
   * The flipbook's onion skin (`docs/reference/playback.md` › Flipbook): the frame before,
   * ghosted under each flipbook frame to draw over. A way of looking, kept per browser.
   */
  let onionSkin = $state(true);

  function setOnionSkin(on: boolean): void {
    onionSkin = on;
    persistOnionSkinPreference(typeof localStorage === "undefined" ? undefined : localStorage, on);
    engine?.setOnionSkin(on);
  }

  /** Adds the flipbook frame after the selected one, and brings it into view. */
  function addNextFrame(copy: boolean): void {
    if (!engine || engine.addNextFrame(copy) === null) return;
    refreshStyle();
    measureRoom();
    engine.zoomToFitSelectionInViewport();
  }

  /**
   * Download: the board made into a video, a picture at a time (`export/filmDownload.ts`,
   * `docs/reference/export.md` › "Download"). What it makes and what it says is decided
   * there and in `export/filmChoice.ts`; this lends it the board and hands the rows what
   * the engine says of the film.
   */
  let filmDownload: FilmDownload | null = null;
  let filmState = $state<FilmState | null>(null);
  /** While its pictures are taken the engine has the film's size and camera. */
  const filming = $derived((filmState?.making ?? null) !== null);

  /**
   * Which scenes are turned over to what is said (`docs/reference/flip.md`), and where each
   * scene is painted. The first is this page's, for this visit; the second the engine's, read
   * with the embeds and for their reason: a card is a real element over the canvas.
   */
  let turned = $state.raw(NONE_TURNED);
  let sceneBoxes = $state.raw<SceneBox[]>([]);

  function refreshSceneBoxes(): void {
    if (filming) return;
    sceneBoxes = engine?.sceneBoxes() ?? [];
  }

  /** The scenes with a drawing where their button would be. Read at once when the drawing has
   *  changed, and when the camera has come to rest: it is a look at every element. */
  let drawnBeside = $state.raw<ReadonlySet<string>>(new Set());
  let drawingChanged = true;
  /** Counted up with it: a picture taken of the drawing is of one of these. */
  let drawings = $state(0);
  let besideWait: ReturnType<typeof setTimeout> | undefined;
  const turnPointer = $derived(formFactor === "desktop" ? "mouse" : "touch");

  function readDrawnBeside(): void {
    drawingChanged = false;
    if (!engine || filming || sceneBoxes.length === 0) return;
    drawnBeside = new Set(engine.scenesDrawnBeside(BUTTON.gap, BUTTON.size[turnPointer]));
  }

  function refreshDrawnBeside(): void {
    clearTimeout(besideWait);
    if (drawingChanged) readDrawnBeside();
    else if (sceneBoxes.length > 0) besideWait = setTimeout(readDrawnBeside, 120);
  }

  /** Every show has the front: hers, which a film is made in, somebody else's she follows, a
   *  scene played here or looked at, a voice, and a place being picked on the drawing. */
  const cardsUp = $derived(
    !presenting &&
      !(following && presentingPeer !== null) &&
      !playingHere &&
      scrubbed === null &&
      previewing.trying === null &&
      pick.picking === null &&
      voiceState.status !== "asking" &&
      voiceState.status !== "recording",
  );
  /** The cards turning now, and what is said of the last that did. */
  let turning = $state.raw(NONE_TURNING);
  let turnSaid = $state("");
  let turnEnds: ReturnType<typeof setTimeout> | undefined;

  const covered = $derived(underCards(sceneBoxes, turned));
  const scenesInSight = $derived(
    cardsUp ? sceneBoxes.filter((box) => box.visible && !covered.has(box.id)) : [],
  );
  const sceneCards = $derived(
    new Map(
      cardsOf(
        scenesInSight,
        turned,
        {
          rows: cardRows,
          waiting: (id, part) => (
            void waitingLooks,
            (part === "note" ? heldNotes : heldAbouts).waitingFor(id)
          ),
          voiced: (id) => voiceFor(sceneVoices, id) !== null,
          holder: (id) => sceneHolders.get(id) ?? null,
        },
        turning,
      ).map((card) => [card.box.id, card]),
    ),
  );
  const turnButtons = $derived(
    new Set(
      zenMode ? [] : turners(scenesInSight, turnPointer, drawnBeside, turned).map((box) => box.id),
    ),
  );

  /** Who else has which scene, and that words wait for one: neither is a change of the board. */
  let sceneHolders = $state.raw<ReadonlyMap<string, string>>(new Map());
  let waitingLooks = $state(0);

  /** The scene whose words are being written on its back, and the press that may begin it. */
  let writingOn = $state<string | null>(null);
  let cardPress: { id: string; part?: Part | undefined; x: number; y: number } | null = null;
  /** The last click on a card: a press just after it, there, is the card's too. */
  let cardClick: CardClick | null = null;

  /**
   * Begins to write on the back of scene `id`, which is then selected: that is what tells the
   * others it is taken, as it does for anything else here. A card too small to write on, or
   * whose words are not all in sight, is gone to, and written on as it comes.
   */
  async function writeOn(id: string, part: Part = "note"): Promise<void> {
    if (!engine || !sceneBoxes.some((each) => each.id === id)) return;
    if (tool !== "select") handleToolSelect("select");
    if (holderOf(id) === undefined) engine.select([id]);
    writingOn = id;
    await tick();
    const card = backOf(id);
    const field = card?.querySelector<HTMLTextAreaElement>(
      part === "about" ? "[data-shows] textarea" : "textarea",
    );
    // Reached with Tab, a field has the keys already and its cursor where it was.
    if (field && !card?.contains(rootOf(field).activeElement)) {
      field.focus({ preventScroll: true });
      field.setSelectionRange(field.value.length, field.value.length);
    }
    // Asked now: the panel may have opened for the scene, over its card.
    readCardRoom();
    const box = sceneBoxes.find((each) => each.id === id);
    if (box && !roomToWrite(box)) comeCloseToWrite(id);
  }

  /** The view the writing took her from (`writingView.ts`), and the press it may end with. */
  let writingView: WritingView | null = null;
  let pressFrom: { x: number; y: number } | null = null;
  /** The tool of the press under way: a key can pick another while a scene is dragged. */
  let pressTool: DrawTool = "select";
  let backAfterPress = false;

  /** Goes near enough to scene `id` to write on its card. How near is the engine's. */
  function comeCloseToWrite(id: string): void {
    if (!engine) return;
    const from = pathAnim?.heading() ?? engine.cameraTarget;
    pathAnim?.cancel();
    visiting = null;
    measureRoom();
    engine.zoomToWriteOn(id, WRITING.width, WRITING.height);
    writingView = cameClose(writingView, from, engine.cameraTarget);
    // There already, for who asks for less motion: what was heard of it was not hers.
    keepHerView(engine.camera);
  }

  /** A letter typed where it cannot be seen, on a card she has zoomed or panned away from. */
  function typedOn(id: string): void {
    // As they are now: she may have zoomed since they were read.
    refreshSceneBoxes();
    const box = sceneBoxes.find((each) => each.id === id);
    if (box && !roomToWrite(box)) comeCloseToWrite(id);
  }

  /** She is done writing: the view that came close for it goes back, if it is still that one. */
  function leaveWritingView(): void {
    if (!engine || writingOn !== null) return;
    // Another window has the keys, and the field has them again when she is back.
    if (rootOf(chromeRoot).activeElement?.closest("[data-back]")) return;
    const back = viewToGoBackTo(writingView, engine.cameraTarget);
    writingView = null;
    if (back === null) return;
    pathAnim?.cancel();
    pathAnim = animateCamera(engine.camera, back, (camera) => setCameraExact(engine!, camera), {
      reducedMotion: prefersReducedMotion(),
      source: engine,
    });
  }

  /**
   * Ends what the page is doing with the view, for a show that borrows it: the writing it came
   * close for, on a card or of a label, the way back from it, and a flight to a scene. Coming
   * close and going back are finished for her: the view is where that was going. A flight to a
   * scene is cut short and is over where it is (`docs/reference/export.md`,
   * `e2e/filmCamera.spec.ts`): the next key goes on from the scene in view.
   */
  function takeHerView(board: DrawEngine): Camera {
    // Begun from her phone, no press has ended the label being written: it ends here.
    textEditor?.end();
    const back = focusAnim?.heading() ?? null;
    const flight = pathAnim?.heading() ?? null;
    const going = back ?? flight ?? board.cameraTarget;
    const toScene = back === null && flight !== null && visiting !== null;
    const hers = viewToGoBackTo(writingView, going) ?? (toScene ? board.camera : going);
    writingView = null;
    focusAnim?.cancel();
    pathAnim?.cancel();
    visiting = null;
    return hers;
  }

  /** The press that ended the writing is over. A click was only that; with a drag, or a
   *  right-click, she has gone on working here, and the board is not to move under it. */
  function settleWritingView(point?: { x: number; y: number }, event?: PointerEvent): void {
    const from = pressFrom;
    pressFrom = null;
    if (!backAfterPress) return;
    backAfterPress = false;
    const click = event?.type === "pointerup" && from && point && isCardClick(from, point);
    if (click && tool === "select") void tick().then(leaveWritingView);
    else if (writingView) {
      writingView = null;
      // The one that came close is hers now, and nothing will move to say so.
      if (engine) keepHerView(engine.camera);
    }
  }

  const backOf = (id: string): HTMLElement | null =>
    chromeRoot?.querySelector<HTMLElement>(`[data-back="${CSS.escape(id)}"]`) ?? null;

  /** Which part of the card was clicked: the page's own, laid out by the browser. */
  function partAt(id: string, y: number): Part {
    const canvas = canvasHost?.querySelector("canvas")?.getBoundingClientRect();
    const shows = backOf(id)?.querySelector("[data-shows]")?.getBoundingClientRect();
    return canvas && shows && canvas.top + y >= shows.top ? "about" : "note";
  }

  /**
   * The field of card `id` has lost the keys. With the card gone too — turned, off the
   * window, deleted by somebody — nothing has them, and they are the board's.
   */
  async function stopWritingOn(id: string): Promise<void> {
    writingOn = null;
    await tick();
    const active = rootOf(chromeRoot).activeElement;
    if (!sceneCards.has(id) && (active === null || active === document.body)) {
      giveKeysBack(rootOf(chromeRoot));
    }
    if (dragging) backAfterPress = true;
    // In a task of its own: with Tab, this field has lost the keys before the next has them.
    else setTimeout(leaveWritingView);
  }

  /** Where the words of a card go keeps clear of the chrome, as it is now. */
  function readCardRoom(): void {
    measureRoom();
    refreshSceneBoxes();
  }
  $effect(() => {
    if (!anyTurned(turned)) return;
    void [panelVisible, showPath, bandShown, formFactor, zenMode];
    void tick().then(readCardRoom);
  });

  /** The card a point of the canvas is on, by its back or its edge, when a press there is its. */
  function cardUnder(point: { x: number; y: number }): TurnedScene | null {
    if (sceneCards.size === 0 || !engine) return null;
    const card = engine.turnedSceneAt([...sceneCards.keys()], point.x, point.y);
    if (card === null || !cardTakes(tool, engine.hoverCursor(point.x, point.y))) return null;
    return card;
  }

  /** Enter on the board, with one scene selected and turned over: her next words are on it. */
  function onCardKey(event: KeyboardEvent): boolean {
    if (event.key !== "Enter" || event.metaKey || event.ctrlKey || event.altKey) return false;
    if ((eventOrigin(event) as Element | null)?.matches?.(BOARD) !== true) return false;
    const [only, ...others] = engine?.getSelection() ?? [];
    if (only === undefined || others.length > 0 || !sceneCards.has(only)) return false;
    event.preventDefault();
    event.stopPropagation();
    void writeOn(only);
    return true;
  }

  /** Turns scene `id` over to what is said, or back to its drawing. */
  function turnScene(id: string): void {
    const name = sceneBoxes.find((box) => box.id === id)?.name ?? "";
    turnTo(turnOne(turned, id), name, [id]);
  }

  function turnTo(next: Turned, what: string, ids: readonly string[]): void {
    turning = turningNow(
      turned,
      next,
      scenesInSight.map((box) => box.id),
    );
    clearTimeout(turnEnds);
    turnEnds = setTimeout(() => (turning = NONE_TURNING), TURN_MS);
    turned = next;
    turnSaid = allTurned(next, ids) ? BACK_WORDS.saidBack(what) : BACK_WORDS.saidFront(what);
    putDownWhatIsUnder();
    refreshPathStops();
  }

  /** Every scene of the film at once, on the screen or not. */
  function turnScenes(): void {
    refreshSceneBoxes();
    turnTo(turnAll(turned, sceneIds), BACK_WORDS.allScenes, sceneIds);
  }
  const sceneIds = $derived(chip?.scenes ?? []);
  const scenesTurned = $derived(allTurned(turned, sceneIds));

  /** What is selected in a scene that is now turned is out of sight: Delete would take it. */
  function putDownWhatIsUnder(): void {
    if (!engine) return;
    const selected = engine.getSelectedElements() as {
      id: string;
      frameId?: string | null;
    }[];
    const seen = selected.filter(
      ({ frameId }) => frameId == null || !(isTurned(turned, frameId) || covered.has(frameId)),
    );
    if (seen.length < selected.length) engine.select(seen.map((element) => element.id));
    activeEmbed = null;
  }

  /** Alt+R and the palette: the scene meant (`filmKeys.ts`), the selected one first. */
  function turnSceneNow(): void {
    const id = sceneNow();
    if (id === null) notify(FIND_WORDS.noScene);
    else turnScene(id);
  }

  /** The card Escape would turn back, with the keys on `target`. */
  function cardMeant(target: Element | null): string | null {
    if (!cardsUp || tool !== "select" || dragging) return null;
    const pressed = target?.closest?.<HTMLElement>("[data-turn]")?.dataset.turn;
    if (pressed !== undefined && isTurned(turned, pressed)) return pressed;
    const there = new Set(sceneBoxes.map((box) => box.id));
    return cardToTurnBack(
      turned,
      engine?.getSelection() ?? [],
      (id) => there.has(id) && !covered.has(id),
    );
  }

  /** The film as the board has it, read again when the scene changes (`refreshPathStops`). */
  let filmFacts = $state<FilmFacts>({ rate: 30, paper: null });
  /** The scenes in the order they are played, as of the same reading. */
  let filmScenes = $state.raw<PlayerScene[]>([]);

  function refreshFilm(scenes: PlayerScene[]): void {
    if (!engine) return;
    filmFacts = engine.filmFacts();
    filmScenes = scenes;
  }

  /**
   * The file there would be in a format, worked out when it is asked for. Derived from the
   * readings above, so that another scene, another rate or another pick is asked again.
   */
  const filmIn = $derived.by<(format: FilmFormat) => FilmFile | null>(() => {
    const [board, picks, scenes, facts] = [engine, filmState?.picks, filmScenes, filmFacts];
    return (format) => (board && picks && facts ? filmFile(board, scenes, picks, format) : null);
  });

  const downloadHost = $derived.by<DownloadHost | null>(() => {
    if (!filmState || pathStops.length === 0) return null;
    const said = pathStops.map((stop) => voiceFor(sceneVoices, stop.frameId ?? ""));
    return {
      film: filmState,
      facts: filmFacts,
      file: filmIn,
      board: {
        voices: said.filter((voice) => voice !== null).length,
        onTheWay: said.flatMap((voice, at) => (voice && !voice.hasSound ? [at + 1] : [])),
        barred: (format) => filmIn(format)?.barred ?? 0,
      },
      canRecord: (recording?.formats.length ?? 0) > 0,
      onAsk: () => filmDownload?.ask(),
      onPick: (patch) => filmDownload?.pick(patch),
      onFilm: (patch) => {
        runOnEngine((board) => board.setFilm(patch));
        refreshPathStops();
      },
      onMake: (format, voiced, withoutUnheard) =>
        void filmDownload?.make(format, voiced, withoutUnheard),
      onRecord: () => void recordVideo(),
    };
  });

  /**
   * Gets the board ready to be filmed and hands it over. The chrome leaves as it does for
   * a presentation — without the presentation: nobody else is told, and the window stays
   * the size it is.
   */
  async function readyToFilm(
    format: FilmFormat,
    picks: FilmPicks,
    voiced: boolean,
  ): Promise<FilmReady | null> {
    if (!engine || recording?.status !== "idle") return null;
    const board = engine;
    // A press on the panel leaves a text open, and it would stay over the film. The camera
    // is taken back from the label at once, which ends its flight there: the board is given
    // back after the film where it is now.
    textEditor?.end();
    const back = focusAnim?.heading();
    if (back) setCameraExact(board, back);
    if (!presenting) await enterPresent({ quietly: true });
    scenePlayer?.stop();
    wholeStep?.cancel();
    choicePreview?.forget();
    presentAnim?.cancel();
    // A flight to a scene ends where it is, and the next key goes on from what is in view.
    pathAnim?.cancel();
    visiting = null;
    // A picture still waiting for its plan would be scribbled in on this machine and
    // drawn along its lines on the next, and a text whose face has not come would be in
    // another: the video waits for both, and only then asks how long each scene is.
    await planMaker?.settled();
    const faces = (id?: number): string => board.fontFamily(id);
    if (await loadTextFaces(document.fonts, currentSlideElements(), faces)) board.fontsLoaded();
    const canvas = canvasHost?.querySelector("canvas");
    const scenes = scenesToPlay(slides, board.scenePlan());
    const file = filmFile(board, scenes, picks, format);
    if (!canvas || !file) return null;
    const voices = board.sceneVoices();
    const ofScene = (index: number) => voiceFor(voices, scenes[index]!.frameId);
    return {
      width: file.width,
      height: file.height,
      rate: file.rate,
      scenes,
      canvas,
      engine: board,
      ...(voiced
        ? {
            sound: {
              voiced: (index) => ofScene(index) !== null,
              clip: async (index) => {
                const plan = ofScene(index)?.plan;
                const bytes = soundBytes(board.sceneSound(scenes[index]!.frameId) ?? "");
                if (!plan || !bytes) return null;
                try {
                  const channels = await decodeSound(bytes, SOUND_RATE);
                  return { channels, fromMs: plan.fromMs, toMs: plan.toMs, gain: plan.gain };
                } catch {
                  return null;
                }
              },
            },
          }
        : {}),
    };
  }

  async function saveFilm(blob: Blob, ext: FilmFormat, durationMs: number): Promise<string | null> {
    const name =
      (await recordingSession?.keep(blob, ext, durationMs, {
        saved: true,
        title: current.name ?? undefined,
      })) ?? null;
    if (name !== null) downloadBlob(name, blob);
    return name;
  }

  function onPlayChange(state: PlayerState): void {
    play = state;
    // The voice has no clock of its own: paused it waits, and a show that is over or
    // was left is silent (`sound/voicePlayer.ts`).
    if (state.status === "paused") boardVoice?.player.hold();
    else if (state.status !== "playing") boardVoice?.player.stop();
    if (playingHere && state.status !== "playing") {
      // Played to its end where it stood: the board is what is being drawn on again.
      playingHere = false;
      herePlayhead = null;
      if (state.status !== "idle") scenePlayer?.stop();
      return;
    }
    if (state.status === "idle") recordingThePlay = false;
    if (state.status !== "ended" || !recordingThePlay) return;
    recordingThePlay = false;
    // The last scene has had its hold: the recording ends with it, and so does the show.
    void (async () => {
      await recordingSession?.stop();
      await exitPresent();
    })();
  }

  /**
   * Flies the camera to `target` the way Prezi travels between stops — out and back in on
   * van Wijk & Nuij's path (`flight` in `camera.ts`), for as long as its length asks — or
   * jumps there for reduced motion. Lands with `setCameraExact`, so a stop is exact.
   */
  function flyCamera(
    target: CameraLike,
    options: { instant?: boolean; onDone?: () => void } = {},
  ): CameraAnimation | null {
    if (!engine) return null;
    const way = flight(engine.camera, target, viewportSize());
    return animateCamera(engine.camera, target, (camera) => setCameraExact(engine!, camera), {
      durationMs: way.durationMs,
      path: way.at,
      reducedMotion: options.instant || prefersReducedMotion(),
      source: engine,
      onDone: options.onDone,
    });
  }

  /** The scenes the board tab and the timeline list: the frames, in path order. */
  function refreshPathStops(): void {
    if (!(showPath || bandOpen || anyTurned(turned)) || !engine) return;
    const elements = currentSlideElements();
    pathStops = slidesOfFilm(elements, current.name).filter((s) => s.frameId);
    // The Script section's rows, from the same read: the sentences are the frames' own,
    // the lengths the engine's plan.
    const plan = engine.scenePlan();
    cardRows = rowsOfScript(slidesFromScene(elements), elements, plan);
    const listed = new Set(pathStops.map((s) => s.frameId));
    scriptRows = cardRows.filter((row) => listed.has(row.frameId));
    scriptFlies = scenesToPlay(pathStops, plan).some((scene) => scene.transition === "fly");
    refreshFilm(scenesToPlay(pathStops, plan));
  }

  /**
   * "New video": the scenes of a script, made by the engine in one step
   * (`engine.addScenes`), fitted in the view, with the board tab on its Script step.
   * **Each answer of the dialog is used here** (`video/newVideo.ts`): the shape sizes the
   * scenes; a look, once there is one, is one more call after `addScenes`.
   */
  async function makeVideo(
    sentences: Sentence[],
    answers: VideoAnswers,
    film: FilmName,
  ): Promise<void> {
    if (!engine) return;
    stopPlayingHere();
    const ids = engine.addScenes(answers.shape, sentences, film ?? undefined);
    if (!ids.length) return;
    refreshFilms();
    chooseFilm({ name: film, frameId: ids[0]! });
    refreshStyle();
    // On the first step: her sentences, each with its length, and the total.
    foldSections(openStep(collapsedSections, "script", stepSections));
    boardRoll.top = 0;
    openPath();
    // Beside the panel, which has to be there to be measured.
    await tick();
    measureRoom();
    engine?.zoomToFitSelectionInViewport();
  }

  /**
   * A sentence changed in the Script section: the engine works its scene's length out, and
   * its name follows while it is still the one the old sentence gave it (`reworded.ts`).
   */
  function setSceneNote(frameId: string, note: string): void {
    if (!engine) return;
    if (sayHeld(frameId)) {
      heldNotes.keep(frameId, note, noteOf(frameId) ?? "");
      waitingLooks += 1;
      return;
    }
    heldNotes.drop(frameId);
    waitingLooks += 1;
    const was = frameOf(frameId);
    // Deleted by somebody while she typed on it.
    if (!was) return tellOfLostWords(note);
    stopPlayingHere();
    const after = engine.setSceneNote(frameId, note, wordsIn(note), followingName(was, note));
    const told = rewordedNotice(was, after, VIDEO_WORDS.kept);
    if (told) notify(told);
    refreshStyle();
    refreshPathStops();
  }

  /** What a scene shows, written on the back of its card: as a sentence is, but for its length
   *  and its name, which go by what is said. */
  function setSceneAbout(frameId: string, about: string): void {
    if (!engine) return;
    if (sayHeld(frameId)) {
      heldAbouts.keep(frameId, about, aboutOf(frameId) ?? "");
      waitingLooks += 1;
      return;
    }
    heldAbouts.drop(frameId);
    waitingLooks += 1;
    if (!frameOf(frameId)) return tellOfLostWords(about);
    stopPlayingHere();
    engine.setSceneAbout(frameId, about);
    refreshStyle();
    refreshPathStops();
  }

  /** Words whose scene is gone are on no board: she is told, and may have them all back. */
  function tellOfLostWords(words: string): void {
    if (words.trim() === "") return;
    const first = words.length > 90 ? `${words.slice(0, 90).trimEnd()}…` : words;
    notify(BACK_WORDS.gone(first), {
      label: BACK_WORDS.copy,
      run: () => void navigator.clipboard.writeText(words).catch(() => notify(words)),
    });
  }

  /** Sentences typed for a scene someone else holds, for when they let go. */
  const heldNotes = new HeldNotes();
  const heldAbouts = new HeldNotes();

  /** The scene `frameId` as it is on the board; `undefined` when there is no such scene. */
  function frameOf(frameId: string): (SlideElement & Reworded) | undefined {
    const all = currentSlideElements() as (SlideElement & Reworded)[];
    return all.find((element) => element.id === frameId && !element.isDeleted);
  }

  /** Its sentence, "" when it has none. */
  function noteOf(frameId: string): string | undefined {
    const frame = frameOf(frameId);
    return frame && (frame.scene?.note ?? "");
  }

  /** What it shows, "" with nothing written of it. */
  function aboutOf(frameId: string): string | undefined {
    const frame = frameOf(frameId);
    return frame && (frame.text ?? "");
  }

  /** How many words a sentence has, by the browser's own rules (`video/script.ts`). */
  let segments: ReturnType<typeof browserSegments> | null = null;
  function wordsIn(text: string): number {
    segments ??= browserSegments(navigator.language);
    return segments.words(text);
  }

  function openPath(): void {
    showPath = true;
    look = null;
    boardRoll.byItself = false;
    refreshPathStops();
    refreshVoices();
  }

  /** "Scenes…": the board tab, and in one that is open already the scenes themselves. */
  function openScenes(): void {
    const root = chromeRoot;
    const there = boardShown;
    openPath();
    if (!there || !root) return;
    foldSections(collapsedSections.filter((section) => section !== "scenes"));
    focusWhenThere(
      () => root.querySelector<HTMLElement>("#panel-section-scenes .stop"),
      () => placeHeading(root, { section: "scenes" }),
    );
  }

  /** A click on a scene in the board tab: the camera flies to its frame, as it will
   *  when presenting. */
  let pathAnim: CameraAnimation | null = null;
  /** The scene the camera is on its way to: the next key goes on from it. */
  let visiting: string | null = null;
  /** What was selected when she went to a scene, until something else is (`sceneMeant`). */
  let leftSelection: string | null = null;
  function visitStop(frameId: string, stops = pathStops): void {
    const bounds = stops.find((stop) => stop.frameId === frameId)?.bounds;
    if (!bounds) return;
    // Over the drawing on a phone, it would hide the scene she asked to see.
    if (formFactor === "phone") showPath = false;
    pathAnim?.cancel();
    visiting = frameId;
    goneTo(frameId);
    broughtTo = frameId;
    pathAnim = flyCamera(fitCamera(bounds, viewportSize(), PRESENT_MARGIN), {
      onDone: () => (visiting = null),
    });
  }

  /** She has gone to scene `frameId`: what is selected in another is no longer what is meant. */
  function goneTo(frameId: string): void {
    const inHand = playScene?.frameId === frameId;
    leftSelection = inHand ? null : (engine?.getSelection().join() ?? null);
  }

  /** The scene meant when none is named, for every key and command (`filmKeys.ts`). */
  function sceneNow(): string | null {
    return sceneMeant({
      flyingTo: visiting,
      selected: playScene?.frameId ?? null,
      left: leftSelection !== null,
      inView: () => {
        measureRoom();
        return engine?.sceneInView() ?? null;
      },
    });
  }

  /** Alt+P: plays the scene meant where it is, or stops what is being played there. */
  function playOrStop(): void {
    // What is shown while a voice is recorded over it is the recording's to end.
    if (voiceState.status === "asking" || voiceState.status === "recording") return;
    const frameId = sceneNow();
    if (playingHere) stopPlayingHere();
    else if (frameId !== null) playSceneHere(frameId);
    else notify(FIND_WORDS.noScene);
  }

  function hasScenes(): boolean {
    return (engine?.scenePlan().length ?? 0) > 0;
  }

  /** Alt+Shift+P: the whole film, from its first scene. */
  function playFilm(): void {
    if (hasScenes()) void playScenes(false);
    else notify(FIND_WORDS.noScene);
  }

  /** Alt+Page Up and Page Down: to the scene before or after the one meant. */
  function stepScene(by: 1 | -1): void {
    const id = sceneNow();
    const own = filmOfScene(membership, id);
    const stops = slidesOfFilm(
      currentSlideElements(),
      own === undefined ? current.name : own,
    ).filter((stop) => stop.frameId);
    const order = stops.flatMap((stop) => stop.frameId ?? []);
    if (order.length === 0) notify(FIND_WORDS.noScene);
    const to = sceneStep(order, id, by);
    if (to !== null) visitStop(to, stops);
  }

  /**
   * The timeline along the bottom (`DrawBand.svelte`, `docs/reference/band.md`). Closed
   * until she opens it, on this board and in this visit; under Present and zen mode it is
   * out of the way and still open.
   */
  let bandOpen = $state(false);
  let band = $state<ReturnType<typeof DrawBand> | null>(null);
  const bandOffered = $derived(formFactor !== "phone" && chromeVisible("band", zenMode));
  const bandShown = $derived(bandOpen && bandOffered && !presenting);

  // Out of the way — presenting, zen mode, a window made as narrow as a phone — while it has
  // the keys: they are the board's before it is gone, and never nobody's. Its button goes
  // with it, so they are not that one's.
  $effect.pre(() => {
    if (!bandShown) untrack(() => band?.giveKeys(true));
  });

  /** `byKey`: from the keyboard, so the keys go to it, and it hands them back. */
  function toggleBand(byKey = false): void {
    if (presenting || !bandOffered) return;
    if (bandOpen) {
      band?.giveKeys();
      bandOpen = false;
      return;
    }
    bandOpen = true;
    refreshPathStops();
    refreshVoices();
    if (byKey) void tick().then(() => band?.takeKeys());
  }

  /** The film along time, as the video would be made: the Download line's own length. */
  const bandLayout = $derived.by(() => {
    // The rate is read from the board, and `filmFacts` is when it was last looked at.
    void filmFacts;
    if (!bandShown || !engine) return null;
    return filmLayout(engine, filmScenes, filmState?.picks ?? FIRST_PICKS);
  });
  const blocksOfBand = $derived.by(() => {
    const names = new Map(pathStops.map((stop) => [stop.frameId ?? "", stop.name]));
    return bandBlocks(filmScenes, bandLayout?.places ?? [], names, sceneVoices);
  });
  /** The scene that is selected with nothing else. */
  const sceneAlone = $derived.by(() => {
    void styleRevision;
    const ids = bandShown ? (engine?.getSelection() ?? []) : [];
    const [only] = ids;
    return ids.length === 1 && filmScenes.some((scene) => scene.frameId === only) ? only! : null;
  });

  const bandWrites = new BandWrites({
    run: (action) => {
      // The scene written to is selected by that, and the view has gone nowhere.
      const viewed = broughtTo;
      runOnEngine(action);
      broughtTo = viewed;
      refreshPathStops();
    },
    held: sayHeld,
    aside: (write) => {
      if (sceneScrub) sceneScrub.aside(write, sceneLength);
      else write();
    },
  });

  /** The scene the view was last brought to, by a look in the timeline or by `visitStop`,
   *  since the one selected was picked. */
  let broughtTo: string | null = null;
  /** What was selected when the board last said. */
  let selectedIds: readonly string[] = [];

  /**
   * The timeline takes the view to scene `frameId`: a flight to another ends here, and that
   * scene is the one the next key means (`sceneNow`), selected or only looked at.
   */
  function goFromBand(frameId: string): void {
    pathAnim?.cancel();
    visiting = null;
    goneTo(frameId);
    bringIntoSight(frameId);
  }

  function pickFromBand(frameId: string): void {
    if (!engine) return;
    stopPlayingHere();
    // The engine takes a scene somebody else holds out of any selection, which would leave
    // hers empty: it is shown to her and said to be theirs, and what she has she keeps.
    const theirs = sayHeld(frameId);
    if (!theirs) {
      const ids = engine.getSelection();
      if (ids.length !== 1 || ids[0] !== frameId) engine.select([frameId]);
      refreshStyle();
    }
    goFromBand(frameId);
    broughtTo = theirs ? frameId : null;
  }

  function lookFromBand({ frameId, tMs }: Moment): void {
    const shown = (scrubbed ?? herePlayhead)?.frameId;
    if (takesView(frameId, { shown, selected: sceneAlone, brought: broughtTo })) {
      goFromBand(frameId);
      broughtTo = frameId;
    }
    scrubSceneHere(frameId, tMs);
  }

  function reorderPath(frameIds: string[]): void {
    if (!engine) return;
    engine.setPresentationPath(frameIds);
    refreshPathStops();
  }

  function stepPresent(step: "next" | "prev" | "home" | "end"): void {
    if (filmOn) {
      // The film goes there, and stays what it was: playing, or paused.
      const to = filmStep(step, play.index, playing.length);
      if (to !== null) scenePlayer?.goTo(to);
      return;
    }
    // A step by hand takes the show back from the player.
    scenePlayer?.stop();
    showSlide(stepSlideIndex(step, slideIndex, slides.length));
  }

  /** `quietly`: only the chrome leaves — for a video being made, which nobody presents. */
  async function enterPresent({ quietly = false, film = current.name } = {}): Promise<void> {
    if (!engine || presenting) return;
    clearNotice();
    endPick();
    eyeDrop = null;
    stopPlayingHere();
    if (following) {
      following = false;
      followAnim?.cancel();
    }
    const elements = currentSlideElements();
    slides = slidesOfFilm(elements, film);
    presentNotes = slideNotes(elements, slides);
    presentQuietly = quietly;
    presentId += 1;
    presentedAt = Date.now();
    const hers = takeHerView(engine);
    viewKeeper?.write(hers);
    presentRestore = {
      camera: hers,
      tool,
      toolLocked: engine.getToolLocked(),
      boardOpen: showPath,
      look,
    };
    presenting = true;
    handleToolSelect("laser");
    // The header and the rest of the chrome leave layout the instant `presenting` is
    // set, which is also the instant `canvasHost` grows to fill the space they held —
    // `showSlide` reads that box, so it has to wait for Svelte to apply the change first.
    await tick();
    if (quietly) return;
    if (isNamed(films)) filmSaid = fw.said.presenting(film ?? fw.rest, slides.length);
    // A talk may stay minutes on one slide with nobody touching the computer.
    letScreenGo ??= holdScreenOn(browserScreen());
    presentShared = true;
    showSlide(0, { instant: false });
    const show = presentId;
    await showScreen.enter(() => presenting && presentId === show);
  }

  /** This show: which one it is, when it began, and what each slide's scene says. */
  let presentId = 0;
  let presentedAt = 0;
  let presentNotes: string[] = [];
  /** Presenting for a film, which nobody watches. */
  let presentQuietly = $state(false);
  let letScreenGo: (() => Promise<void>) | null = null;

  /** Whether the others in the room were told of this presentation, and so of its end. */
  let presentShared = false;

  /** The fullscreen Present asks for, whose end is the show's (`showFullscreen.ts`). */
  const showScreen = showFullscreen(browserFullscreen(themeHost));

  /** A blanked screen while presenting (B / W), and the slide number typed so far. */
  let blank = $state<Blank | null>(null);
  let typedSlide = "";

  /** The browser keeps Esc for itself while fullscreen: the key that ends the show never
   *  reaches the page — only the end of the fullscreen it was shown in does. */
  function onFullscreenChange(): void {
    if (presenting && showScreen.lost()) void exitPresent();
  }

  async function exitPresent(): Promise<void> {
    if (!presenting) return;
    scenePlayer?.stop();
    wholeStep?.stop();
    presentAnim?.cancel();
    presenting = false;
    presentQuietly = false;
    void letScreenGo?.();
    letScreenGo = null;
    slides = [];
    blank = null;
    typedSlide = "";
    const restore = presentRestore;
    presentRestore = null;
    if (engine && restore) {
      setCameraExact(engine, restore.camera);
      handleToolSelect(restore.tool);
      if (engine.getToolLocked() !== restore.toolLocked) engine.setToolLocked(restore.toolLocked);
      // Giving the tool back is not taking it: the panel is as the show found it.
      showPath = restore.boardOpen;
      look = restore.look;
      // Nobody opened it: it comes back without taking the keys.
      boardRoll.byItself = true;
    }
    if (realtime && presentShared) realtime.sendPresentEnd();
    presentShared = false;
    await showScreen.leave();
    await tick();
    if (!presenting) boardTakesKeys(chromeRoot);
  }

  /** What a peer's `present`/`present-end` last said, folded into the Follow notice and,
   *  while `following`, into this camera. Called from `onPeerState` — see `onMount`. */
  function syncPresence(list: Peer<StampedElement>[]): void {
    const presenter = list.find((peer) => peer.presenting !== undefined) ?? null;
    presentingPeer = presenter
      ? { name: presenter.name, presenting: presenter.presenting ?? null }
      : null;
    if (!presentingPeer) {
      following = false;
      return;
    }
    if (following) followTo(presentingPeer.presenting);
  }

  /** Tracks a presenter's slide: the same fit, the same animation, from this client's own
   *  scene — the wire only ever carries a frame id, never its bounds. */
  function followTo(frameId: string | null): void {
    if (!engine) return;
    // A follower can be watching a different presentation.
    const slide = slidesFromScene(currentSlideElements()).find((s) => s.frameId === frameId);
    if (!slide?.bounds) return;
    followAnim?.cancel();
    // Left running, a way back from a card she wrote on moves first, and this one yields to it.
    pathAnim?.cancel();
    visiting = null;
    followDriving = true;
    followAnim = flyCamera(fitCamera(slide.bounds, viewportSize(), PRESENT_MARGIN), {
      onDone: () => {
        followDriving = false;
      },
    });
  }

  function toggleFollow(): void {
    following = !following;
    if (following && presentingPeer) followTo(presentingPeer.presenting);
    else followAnim?.cancel();
  }

  /**
   * Escape, one step a press, in the one order there is (`escapeOrder.ts`). Ahead of
   * everything, on the capture phase: the engine's own Escape drops the selection, and
   * with it the rows that were being set. False where the key is somebody else's to hear —
   * an open menu's, the engine's, a text's.
   */
  function onEscape(event: KeyboardEvent): boolean {
    if (event.key !== "Escape") return false;
    if (eyeDrop !== null) {
      // The sheet is over all the rest, and the next press on the board is its own.
      event.preventDefault();
      event.stopPropagation();
      eyeDrop = null;
      return true;
    }
    if (presenting || following) return false;
    const target = eventOrigin(event) as Element | null;
    // A choice being tried is let go by its own row's keys (`onChoiceKeydown`).
    if (previewing.trying !== null) return false;
    const speaking = voiceState.status === "asking" || voiceState.status === "recording";
    const playing = playingHere || scrubbed !== null;
    // A cursor left in a text stays there while the timeline's mark is dragged: what is shown
    // is let go from there too. All the rest of the text's Escape is its own.
    if (isTyping(target) && (speaking || !(playing || pick.picking !== null))) return false;
    if (
      remote.card !== null &&
      chromeRoot !== undefined &&
      !overlayOpen(chromeRoot, `[${REMOTE_CARD}]`)
    ) {
      // The remote's card with no show on: closed wherever the focus is, as during one.
      event.preventDefault();
      event.stopPropagation();
      remoteDesk?.close();
      return true;
    }
    const card = cardMeant(target);
    const step = escapeStep({
      overlay: chromeRoot !== undefined && overlayOpen(chromeRoot),
      show: speaking || pick.picking !== null || playing,
      message: imageNotice !== null,
      choice: libraryHears(target),
      // A card's own button is as good as the board: the card is what the key is about.
      home: target?.matches?.(BOARD) !== true && target?.closest?.("[data-turn]") == null,
      card: card !== null,
      selection:
        selectedCount > 0 ||
        tool !== "select" ||
        dragging ||
        activeEmbed !== null ||
        summary.tracing.adjusting !== null,
      panel: boardShown,
    });
    if (step === null || step === "overlay" || step === "selection") return false;
    event.preventDefault();
    event.stopPropagation();
    if (step !== "home") choicePreview?.stop();
    if (step === "message") clearNotice();
    else if (step === "choice") librarySession?.letChoiceGo();
    else if (step === "home") giveKeysBack(rootOf(chromeRoot));
    else if (step === "panel") showPath = false;
    else if (step === "card") {
      if (card !== null) turnScene(card);
      giveKeysBack(rootOf(chromeRoot));
    }
    // What is said over a scene is kept: only Cancel throws a take away.
    else if (voiceState.status === "recording") voiceHost?.onStop();
    else if (speaking) voiceHost?.onCancel();
    else if (pick.picking !== null) endPick(true);
    else stopPlayingHere();
    return true;
  }

  /**
   * Presentation's own keys, ahead of everything else: on the capture phase, like
   * `onStyleShortcut`, and for the same reason — the engine's listener sits on the
   * canvas below and must never see a key while presenting, or a stray "2" would swap
   * the laser for the rectangle tool and start editing mid-show.
   *
   * Every key is caught, `Tab` excepted: that is the one key that still has a job, which
   * is keeping the presenter bar's own controls reachable from the keyboard.
   */
  /** What a key asks for, and what the presenter's phone does. */
  function runPresent(action: PresentAction | null): void {
    const run = presentRun(action, blank);
    if (run?.do === "exit") void exitPresent();
    else if (run?.do === "blank") blank = run.to;
    else if (run?.do === "pause") togglePlay();
    else if (run?.do === "step") stepPresent(run.step);
    else if (run?.do === "goto") {
      // A slide asked for by its number takes the show back from the player, as an arrow does
      // not while a film is on (`stepPresent`): the player would otherwise wait for a flight
      // that this one has just cancelled.
      scenePlayer?.stop();
      showSlide(run.index);
    }
  }

  /** Tab, with the remote's card up: round the card and the bar, and nowhere behind them. */
  function tabInRemote(event: KeyboardEvent): void {
    const stops = [
      ...(chromeRoot?.querySelectorAll<HTMLElement>(
        `.present-bar button, [${REMOTE_CARD}] :is(input, button:not([disabled]))`,
      ) ?? []),
    ];
    const card = stops.findIndex((stop) => stop.closest(`[${REMOTE_CARD}]`));
    if (card < 0) return;
    event.preventDefault();
    const at = stops.indexOf(event.target as HTMLElement);
    stops[nextStop(stops.length, card, at, event.shiftKey)]?.focus();
  }

  function onPresentKeydown(event: KeyboardEvent): boolean {
    if (!presenting && !following) return false;
    if (event.key === "Tab") {
      if (presenting) presentBar?.wake();
      if (presenting && remoteCardUp !== null && !filmState?.making) tabInRemote(event);
      return false;
    }
    // An export is stepping the board through the video: a key must not step it too.
    // Escape cancels, and nothing else does anything.
    if (filmState?.making) {
      event.preventDefault();
      event.stopPropagation();
      // The one button there is, pressed from the keyboard, is Cancel.
      const pressed =
        (event.key === "Enter" || event.key === " ") && event.target instanceof HTMLButtonElement;
      if (event.key === "Escape" || pressed) filmDownload?.cancel();
      return true;
    }
    if (presenting) {
      event.stopPropagation();
      const focus = remoteFocus(event.target as Element | null);
      const key = keyForRemote(event);
      const whose = remoteKey(key, focus, remoteCardUp);
      // Left to the browser: a digit in the remote's box, a press on its button. Not the
      // digit of a key that types another sign, which the box is given like one from outside.
      if ((whose === "type" && key === event.key) || whose === "press") return true;
      event.preventDefault();
      if (whose === "close") remoteDesk?.close();
      if (whose === "box" || whose === "type") remoteCard?.type(key);
      // The timeline's Alt+B, which there is none of here, is not the B that blanks the screen.
      if (whose !== "show" || appShortcut(event, false) === "band") return true;
      const { action, typed } = presentKey(event, typedSlide, play.status);
      typedSlide = typed;
      // While a film is on, a key the show answers brings the bar back. Stepped by hand it
      // does not: the bar is there for as long as it has the keys, and once a press on the
      // picture has taken them, it is the pointer that asks for it.
      if (filmOn && (action !== null || typed !== "")) presentBar?.wake();
      runPresent(action);
      return true;
    }
    // Following, not presenting: only Esc is presentation's to take, so a peer's own
    // typing or shortcuts are never touched.
    if (event.key !== "Escape") return false;
    event.preventDefault();
    event.stopPropagation();
    following = false;
    followAnim?.cancel();
    return true;
  }

  function onWindowResize(): void {
    // A film's show has no slide to fit: the camera is the film's, or is kept for after it;
    // nor is anyone told of that show.
    if (!presenting || presentQuietly) return;
    showSlide(slideIndex, { instant: true, played: filmOn });
    // That cancelled any flight the player was waiting on, and a cancelled flight never
    // lands: the camera is on the slide now, so the player is told.
    scenePlayer?.arrive();
  }

  onMount(() => {
    // Apply the stored choice *before* reading the tokens: themeFromCss resolves the
    // canvas colours off the host CSS variables, and the `dark` class is what swaps
    // them. Reading first would hand the engine a white canvas under dark chrome.
    themePreference = hostTheme ?? readThemePreference(localStorage);
    canvasBackground = readCanvasBackground(localStorage);
    grid = readGridPreference(localStorage);
    objectsSnap = readObjectsSnapPreference(localStorage);
    dynamicSize = readDynamicSizePreference(localStorage);
    focusModeEnabled = readFocusModePreference(localStorage);
    userPresets = readUserPresets(localStorage);
    eraserPrefs = readEraserPrefs(localStorage);
    penPrefs = readPenPrefs(localStorage);
    onionSkin = readOnionSkinPreference(localStorage);
    engine?.setOnionSkin(onionSkin);
    recordingSession = browserRecordingSession({
      canvas: () => canvasHost?.querySelector("canvas") ?? null,
      slug: () => slug,
      title: () => current.name ?? title,
      clearBoard: clearTracing,
      onChange: (state) => (recording = state),
    });
    void recordingSession.load();
    void readLayout();
    chatSession = browserChatSession({
      who: () => {
        const mine = realtime?.profile ?? ownProfile;
        return { name: mine?.name ?? "", color: mine?.color ?? "" };
      },
      send: (message) => realtime?.sendChat(message),
      sendSync: (to, messages) => realtime?.sendChatSync(to, messages),
      onChange: (state) => (chat = state),
      onUnread: (talk, message) => {
        if (!document.hidden || presenting || filming) return;
        chatNotices?.tell(talk, message, talk !== ROOM);
        noticeSwitch = chatNotices?.state ?? "impossible";
      },
      // Not over a show: its audience is not to read whom she writes to. The conversation
      // itself goes on saying it.
      onKeyAlarm: (name, alarm) => {
        if (!presenting) notify(CHAT_WORDS.keyNotice[alarm](name), undefined, 15_000);
      },
    });
    if (library) {
      librarySession = browserLibrarySession({
        store: library,
        engine: () => engine,
        run: runOnEngine,
        centre: (board) => {
          const at = viewportCentre();
          return board.screenToWorld(at.x, at.y);
        },
        busy: () => busyShowing,
        say: notify,
        onChange: (state) => (libraryState = state),
      });
      libraryState = librarySession.current;
    }
    chat = chatSession.current;
    chatNotices = browserNotices(slug, (talk) => {
      noticed = talk;
      goToNoticed();
    });
    noticeSwitch = chatNotices.state;
    tabHidden = document.hidden;
    void forgetEarlierChats();
    filmDownload = new FilmDownload({
      can: filmCan,
      ready: readyToFilm,
      release: exitPresent,
      film: async (job) => {
        // A long film left alone must not die with the screen (`export/wakeLock.ts`).
        const letScreenGo = holdScreenOn(browserScreen());
        cameraIsFilms = true;
        try {
          return await exportFilm(job);
        } finally {
          cameraIsFilms = false;
          await letScreenGo();
        }
      },
      save: saveFilm,
      storage: typeof localStorage === "undefined" ? undefined : localStorage,
      onChange: (state) => (filmState = state),
      words: FILM_WORDS,
    });
    filmState = filmDownload.current;
    boardVoice = browserBoardVoice({
      slug: () => slug ?? "",
      engine: () => engine,
      voices: () => sceneVoices,
      held: (frameId) => holderOf(frameId) !== undefined,
      // Looked at again at the next change, as a voice that came or went is.
      onNotYet: () => (voicesRead = ""),
      prompt: (frameId) => {
        stopPlayingHere();
        playSceneHere(frameId, true);
      },
      unprompt: stopPlayingHere,
      onChange: onVoiceState,
      onWritten: voiceWritten,
      onKept: lookForLostVoices,
    });
    voiceReady = engine !== null;
    refreshVoices();
    scenePlayer = new ScenePlayer({
      now: () => performance.now(),
      raf: (run) => requestAnimationFrame(run),
      caf: (handle) => cancelAnimationFrame(handle),
      goTo: (index, cut, landed) => {
        // Played where it is: the camera stays, unless something covers the scene.
        if (playingHere) {
          const wait = hereInSight - performance.now();
          if (wait > 0) setTimeout(landed, wait);
          else landed();
          return;
        }
        const frameId = playing[index]?.frameId;
        const slide = slides.findIndex((each) => each.frameId === frameId);
        showSlide(Math.max(0, slide), { instant: cut, played: true, onDone: landed });
      },
      show: (frameId, tMs, showMs) => {
        engine?.setPlayback(frameId, tMs, showMs);
        // Its voice, wherever the scene's clock is.
        boardVoice?.player.follow(frameId, tMs);
        // Played where it stands: the panel's slider follows the scene's clock.
        if (playingHere) herePlayhead = { frameId, tMs };
      },
      ready: sceneWhole,
      clear: () => engine?.clearPlayback(),
      onChange: onPlayChange,
    });
    wholeStep = new WholeStep({
      slideReady: (frameId) => engine?.sceneReady(frameId) ?? true,
      allReady: () => engine?.picturesReady() ?? true,
      release: () => engine?.clearPlayback(),
      raf: (run) => requestAnimationFrame(run),
      caf: (handle) => cancelAnimationFrame(handle),
    });
    choicePreview = boardPreview({
      engine: () => engine,
      frameId: () => (summary.enter ? sceneToPlay(summary.enter.scene) : null),
      measureRoom,
      lessMotion: prefersReducedMotion,
      onChange: (state) => (previewing = state),
    });
    sceneScrub = new SceneScrub({
      ready: sceneWhole,
      show: (frameId, tMs, showMs, again) => {
        engine?.setPlayback(frameId, tMs, showMs);
        // A short piece of what is said there, as the picture is a moment of what is drawn.
        // Not again for a moment that was only set aside for a write, and is back.
        if (!again) boardVoice?.player.blip(frameId, tMs);
      },
      clear: () => engine?.clearPlayback(),
      raf: (run) => requestAnimationFrame(run),
      caf: (handle) => cancelAnimationFrame(handle),
      onChange: (at) => (scrubbed = at),
    });
    // In case the engine was ready first; `onReady` covers the usual order.
    engine?.setObjectsSnap(objectsSnap);
    engine?.setDynamicSize(dynamicSize);
    if (engine) eraser = bootEraser(engine, eraserPrefs, eraserTrail);
    themeMode = resolveThemeMode(themePreference, systemPrefersDark());
    themeHost().classList.toggle("dark", themeMode === "dark");

    const resolved = inked(
      themeFromCss(getComputedStyle(themeHost()), undefined, canvasBackground),
    );
    theme = resolved.theme;
    ink = resolved.ink;

    // "System" is a standing instruction, so it has to keep following the OS while the
    // board is open — not only at the moment it was chosen.
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemThemeChange = (): void => {
      if (themePreference === "system") applyTheme();
    };
    media.addEventListener("change", onSystemThemeChange);

    if (slug) {
      // Whoever opened the board without an invitation is on it: a reload, with the room
      // key the page writes into the address by then, does not greet them as a guest.
      if (collaboration && !invited) rememberJoined(tabStore(), slug);
      // Seed the broadcaster from the loaded scene so the first stroke is a diff.
      liveBroadcast.reset(scene.toArray() as StampedElement[]);
      // Fragment room key never leaves the browser. Mint one if the URL has none so
      // the share link becomes a capability URL; peers who open the same #room=
      // derive the same AES key. The API only sees opaque sealed frames. None at all for
      // a drawing not shared: no channel, no socket.
      //
      // The public build does not come here: its live link starts when the drawing's
      // secret arrives, so sharing a drawing brings it online without a reload.
      if (!browser && collaboration) {
        void (async () => {
          const raw = await liveKeyFor({
            browser,
            slug,
            location: window.location,
            secret: null,
          });
          if (raw === null) {
            unshared = true;
            return;
          }
          await startLive(raw);
        })();
      }
    }

    return () => {
      liveCancelled = true;
      media.removeEventListener("change", onSystemThemeChange);
      if (lateCatchUp) clearTimeout(lateCatchUp);
      unsubPeers?.();
      unsubPeerState?.();
      unsubStatus?.();
      unsubPatch?.();
      unsubOwed?.();
      unsubJoin?.();
      unsubNewer?.();
      unsubOlder?.();
      unsubStored?.();
      heldBack?.dispose();
      unsubChat.forEach((off) => off());
      realtime?.disconnect();
    };
  });

  /**
   * The engine, when it is up — and it is not up for a moment: the WASM module it is
   * made of has to arrive and be compiled first.
   *
   * Until it is, the canvas cannot answer a draw, and a patch from a peer has nowhere to
   * go: `applyRemote` returns when there is no engine, and the patch is lost for good.
   * So the live link waits for it, and the room is joined by a page that can answer.
   */
  let engineUp: Promise<void> | null = null;
  let engineUpNow: (() => void) | null = null;

  function whenEngineUp(): Promise<void> {
    engineUp ??= new Promise<void>((resolve) => {
      engineUpNow = resolve;
    });
    return engineUp;
  }

  /**
   * The live link, under the drawing's secret: the key comes from the secret, and every
   * frame is sealed with it. The relay sees the drawing's id and nothing else.
   *
   * Started when a `roomSecret` arrives, so sharing a drawing brings it online without a
   * reload, and once only: a second call would open a second socket.
   *
   * Started when the engine is up, though: a link that joins the room before the engine
   * can answer drops every patch that arrives in the meantime, and a person whose board
   * cannot be drawn on is in the room as if it could.
   */
  async function startLive(raw: Uint8Array): Promise<void> {
    if (liveStarted || liveCancelled) return;
    liveStarted = true;
    // The engine, if it is not up yet. `engine` is the engine itself, and it is set the
    // moment the engine is up: a link that starts after that must not wait for a promise
    // nobody is left to resolve.
    if (!engine) await whenEngineUp();
    if (liveCancelled) return;
    // Someone invited joins once they have said who they are (`CollabInvite.svelte`).
    if (admitted) await admitted;
    if (liveCancelled) return;
    // Made before the room is joined, so that the join itself says it can be written to.
    const [roomKey, chatKeys] = await Promise.all([importRoomKey(raw), makePageKeys()]);
    if (liveCancelled) return;
    // Seeded again from the board as it is now. With no link, scene changes are not
    // folded into the broadcaster (`handleSceneChange`), so on the public build — whose
    // link starts at the share, not the load — whatever was drawn before the share was
    // unknown to it, and deleting it afterwards sent the room no tombstone.
    if (engine) {
      const { elements } = JSON.parse(engine.exportJson()) as { elements: StampedElement[] };
      liveBroadcast.reset(elements);
    }
    realtime = new RealtimeChannel(slug, roomKey);
    realtime.announceChat(chatKeys?.publicKey ?? null);
    chatSession?.begin({ id: realtime.profile.clientId, keys: chatKeys, slug, secret: raw });
    // Said again rather than read back from the store: a browser that keeps nothing
    // would otherwise join under a made-up name.
    if (invitedAs) realtime.setProfile(invitedAs);
    {
      const { name, color, shape } = realtime.profile;
      ownProfile = { name, color, shape };
    }
    unsubPeers = realtime.onPeers((list) => {
      // Before `peers` is overwritten: this diffs against the outgoing list, so a
      // peer's laser trail gets its final `down: false` when they leave mid-stroke.
      if (engine) syncPeerLasers(peers, list, engine.peerLaser.bind(engine));
      peers = list;
    });
    unsubPeerState = realtime.onPeerState((list) => {
      peerStates = list;
      chatSession?.setPeople(peopleOf(list));
      syncPeers();
      syncPresence(list);
    });
    // What was selected before the link existed is held from now.
    if (engine) claimSelected(engine.getSelectedElements().map((element) => element.id));
    // Whoever joins is sent what they lack, and this client is on joining: the
    // server has only what has been saved. Sent first, so all of it is known here.
    realtime.setSceneSync({
      inventory: () => {
        flushLive();
        return liveBroadcast.inventory();
      },
      missing: (have, bytes) => {
        flushLive();
        const lacking = liveBroadcast.missing(have, bytes);
        // What a frame could not bring them, the stored copy does.
        tellOfHeldBack();
        return lacking;
      },
    });
    heldBack?.dispose();
    heldBack = new HeldBackBytes({
      store: () => onStoreNow?.() ?? Promise.reject(new Error("nowhere to store it")),
      announce: () => realtime?.sendStored(EVERYONE),
      later: (ms, run) => setTimeout(run, ms),
      cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
    });
    unsubStatus = realtime.onStatus((next) => {
      const reconnected = next === "connected" && liveHistory.everConnected;
      if (liveStatus === "connecting" && next === "disconnected") {
        liveHistory.everFailed = true;
      }
      if (next === "connected") liveHistory.everConnected = true;
      liveStatus = next;
      chatSession?.setLink(next === "connected");
      if (next === "connected") {
        // Ours first — what was drawn offline — then theirs, from the server.
        flushLive();
        if (reconnected) void catchUp();
        // In a crowded room only a few of those here bring a newcomer up to date
        // (`answersJoin`). What anyone else had not yet saved when this client joined
        // reaches the online copy within its autosave, so the copy is read once more.
        if (next === "connected" && !lateCatchUp) {
          lateCatchUp = setTimeout(() => {
            lateCatchUp = null;
            if (peers.length > SMALL_ROOM) void catchUp();
          }, 5_000);
        }
      }
    });
    unsubOwed = realtime.onOwedToCopy(() => owedToCopy.note());
    unsubPatch = realtime.onRemotePatch(applyRemote);
    // Someone joined: the online copy is written with what this client had, and the
    // newcomer is told to read it. A sync brings no more than one frame carries, so
    // without this the newcomer would never see all of a drawing bigger than that.
    unsubJoin = realtime.onJoin((clientId, answers) => {
      if (!onPeerJoined) return;
      void (async () => {
        try {
          await onPeerJoined();
        } catch {
          // The copy could not be written: the newcomer keeps what it has.
        }
        // Everyone writes what they had; in a crowded room only a few say so
        // (`answersJoin`) — a hundred "read the copy" for one join are one too many each.
        if (answers) realtime?.sendStored(clientId);
      })();
    });
    unsubNewer = realtime.onNewerPeer(
      peerAhead(onNewerPeer, () =>
        notify(reloadWords(navigator.language).newerPeer, undefined, 15_000),
      ),
    );
    // Said once, and for longer than the others: it asks for something of someone else.
    let toldOfOlder = false;
    unsubOlder = realtime.onOlderPeer(() => {
      if (toldOfOlder || stopped) return;
      toldOfOlder = true;
      notify(reloadWords(navigator.language).olderPeer, undefined, 15_000);
    });
    // The copy has what this client had: read it, and take what the newcomer lacks.
    unsubStored = realtime.onStored(() => {
      void catchUp();
    });
    // The chat rides the same link: what the room says, what a newcomer is told.
    unsubChat = [
      realtime.onChat((message, from) => chatSession?.hear(message, from)),
      realtime.onChatSync((messages) => chatSession?.hearSync(messages)),
      realtime.onJoin((clientId, answers) => chatSession?.joined(clientId, answers)),
    ];
    chatSession?.setAvailable(true);
    realtime.connect();
    // Shared from inside its show ("Present from your phone"): the room is told of the slide
    // that is on, which nobody was there to hear of.
    if (presenting && presentShared) realtime.sendPresent(currentSlide?.frameId ?? null);
  }

  /**
   * The public build's live link: it starts when the drawing's secret arrives, and the
   * first one wins — a second call would open a second socket to the same room.
   */
  $effect(() => {
    const raw = roomSecret;
    if (!browser) return;
    if (!raw || !slug) {
      // Not shared: there is no live link, and nothing to say about one.
      unshared = true;
      return;
    }
    unshared = false;
    if (liveSecret !== null && sameSecret(liveSecret, raw)) return;
    liveSecret = raw;
    void startLive(raw);
  });

  onDestroy(() => {
    if (raf) cancelAnimationFrame(raf);
    if (cursorRaf) cancelAnimationFrame(cursorRaf);
    if (previewRaf) cancelAnimationFrame(previewRaf);
    wholeStep?.cancel();
    presentAnim?.cancel();
    followAnim?.cancel();
    pathAnim?.cancel();
    eraserTrail.clear();
    realtime?.disconnect();
    chatSession?.dispose();
    // Leaving mid-take ends the take and keeps it.
    void recordingSession?.finish();
    librarySession?.end();
    planMaker?.stop();
    boardVoice?.dispose();
    boardVoice = null;
    aiLink?.turnOff();
    aiPointer?.leave();
    webToolsGone = true;
    clearTimeout(besideWait);
    clearTimeout(turnEnds);
    webToolsSwitch?.stop();
    remoteGone = true;
    remoteDesk?.dispose();
    void letScreenGo?.();
  });

  /**
   * Whether the engine looks through a film's camera: from `beginFilm` to `endFilm`, which
   * are the first and the last thing `exportFilm` does. Not `filming`, which goes on while
   * the file is saved, with the board's camera back and hers to move.
   */
  let cameraIsFilms = false;

  /**
   * Her view, where it is not the engine's camera: the one from before a label zoomed in or a
   * card came close to be written on, and where an eased move of the page's is going. Null when
   * it is the camera. A pan asks at every frame: the engine is asked where it is going only
   * while a card's view is there to compare.
   */
  function herViewElsewhere(): Camera | null {
    if (cameraBeforeFocus) return cameraBeforeFocus;
    const going = focusAnim?.heading() ?? pathAnim?.heading() ?? null;
    if (!writingView || !engine) return going;
    return viewToGoBackTo(writingView, going ?? engine.cameraTarget) ?? going;
  }

  /** The camera is at `camera`, or what it is for has changed: her view is to be kept. Not a
   *  show's nor a followed one. A film being played or made is a show. */
  function keepHerView(camera: Camera): void {
    if (!presenting && !following) viewKeeper?.moved(herViewElsewhere() ?? camera);
  }

  /** Her view of this drawing, kept in this browser. */
  const viewKeeper = untrack(() =>
    keepsView && slug
      ? new ViewKeeper({
          slug,
          storage: typeof localStorage === "undefined" ? undefined : localStorage,
          heading: () =>
            !engine || presenting || following ? null : (herViewElsewhere() ?? engine.cameraTarget),
        })
      : null,
  );
  onDestroy(() => viewKeeper?.leave());

  function onCameraChange(camera: Camera): void {
    // What moved is the film's. The board's is kept by the engine and given back without a
    // word, so what the page has of it stays right for as long as nothing here replaces it.
    if (cameraIsFilms) return;
    // A follower's own pan — not `following`'s own drive, which sets `followDriving`
    // around every camera change it makes — is the "pan" that ends following.
    if (following && !followDriving) following = false;
    keepHerView(camera);
    if (textEdit) editorRevision += 1;
    pending = camera;
    currentCamera = camera;
    if (flowchartCreating) updateFlowchartStripPosition();
    if (shapeSwitch) placeShapeSwitch();
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const latest = pending;
      pending = null;
      if (!latest) return;
      zoom = zoomReadout(latest.scale);
      readView();
    });
  }

  // Peer-cursor broadcast, rAF-coalesced.
  //
  // This used to run on every raw mousemove — ~120/s on a high-polling mouse — and each
  // one did `engine.screenToWorld`, followed by an unthrottled WebSocket frame. The
  // arithmetic in that method was TypeScript, and the camera it reads still is not: it
  // goes through the `camera` getter (`engine/src/engine.ts:70`), which crosses into Rust
  // for `cameraJson` and parses the camera back out of JSON in JS. It also fired while the
  // pointer was merely over the toolbar, because the handler sat on the outermost chrome
  // div.
  //
  // Now: bound to the canvas, at most one computation per frame, skipped entirely when
  // the pointer has not moved a whole pixel, and the camera comes from the `currentCamera`
  // the engine already pushes to us — so `screenToWorld`, the engine's own
  // `screen_to_world` reached from `@osionos/draw-engine/cameraMath`, needs no camera read
  // and no `JSON.parse`. The free function rather than the method, for that reason alone:
  // the method reads the camera through the `camera` getter (`engine/src/engine.ts:70`),
  // which crosses into Rust for `cameraJson`. It is a WASM call now either way, and a
  // cheap one — five numbers across and two back, once a frame.
  let cursorRaf = 0;
  let cursorPending: { x: number; y: number } | null = null;
  let lastSent = { x: Number.NaN, y: Number.NaN };

  // What the pointer is over, asked of the engine rather than guessed from the tool.
  //
  // The canvas is a single element, so the cursor is the only way to say that this pixel
  // resizes and that one moves. Without it the difference is discovered by dragging,
  // which is how a resize that was meant to be a move happens.
  let hoverCursor = $state<string | null>(null);
  /** Whether a button was down at the last hover sample: no hint during a drag. */
  let hoverButtons = false;
  let hoverPending: { x: number; y: number } | null = null;

  function onCanvasPointerMove(e: MouseEvent): void {
    const target = e.currentTarget as HTMLElement | null;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    hoverPending = { x: sx, y: sy };
    hoverButtons = e.buttons !== 0;
    lastPointer = { x: sx, y: sy };

    if (realtime && currentCamera) {
      const world = screenToWorld(currentCamera, sx, sy);
      cursorPending = { x: world.x, y: world.y };
    }

    if (cursorRaf) return;
    cursorRaf = requestAnimationFrame(() => {
      cursorRaf = 0;

      // One hover query per frame, not per raw mousemove — a high-polling mouse emits
      // several times more events than there are frames to show them in.
      const at = hoverPending;
      hoverPending = null;
      if (at && engine) {
        const card = cardUnder(at);
        if (card === null) hoverCursor = engine.hoverCursor(at.x, at.y);
        else hoverCursor = card.edge ? "move" : "text";
        const over =
          card === null && !hoverButtons && tool === "select" && embedFrames.length > 0
            ? embedAt(at.x, at.y)
            : null;
        hoverEmbed = over && over.id !== activeEmbed ? over.id : null;
        if (hoverEmbed) hoverCursor = "pointer";
      }

      const next = cursorPending;
      cursorPending = null;
      if (!next || !realtime) return;
      // Half a *screen* pixel. It was one board unit, which zoomed in is many pixels: the
      // others saw this cursor move in steps the size of the zoom.
      const least = 0.5 / (currentCamera?.scale || 1);
      if (Math.abs(next.x - lastSent.x) < least && Math.abs(next.y - lastSent.y) < least) return;
      lastSent = next;
      realtime.sendCursor(next.x, next.y, tool === "laser" ? "laser" : "pointer", dragging);
    });
  }

  /**
   * Down and up, sent at once rather than waiting for the next `onCanvasPointerMove` —
   * which the 1px dedup above can skip outright (a click with no drag), and which may
   * never come again after a release. Only while the laser is the active tool: every
   * other tool's cursor is unaffected, exactly as it was before this existed.
   */
  function sendLaserCursorEdge(e: PointerEvent, down: boolean): void {
    if (!realtime || !currentCamera || tool !== "laser") return;
    const target = e.currentTarget as HTMLElement | null;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const next = screenToWorld(currentCamera, e.clientX - rect.left, e.clientY - rect.top);
    lastSent = next;
    realtime.sendCursor(next.x, next.y, "laser", down);
  }

  function onCanvasPointerLeave(): void {
    hoverCursor = null;
    hoverEmbed = null;
  }

  let mainMenu = $state.raw<DrawMainMenu | null>(null);

  /**
   * Ctrl/Cmd+S: the board's own, and the text editor's — which ends the edit first, as
   * the oracle's Ctrl/Cmd+S submits before it saves (`textWysiwyg.tsx@1118751f:683-686`).
   */
  function saveAsFile(): void {
    if (!engine) return;
    downloadBlob("drawing.osidraw", new Blob([engine.exportJson()], { type: "application/json" }));
  }

  function openFile(): void {
    showMainMenu = true;
    queueMicrotask(() => mainMenu?.openFile());
  }

  /**
   * The shortcuts the main menu advertises.
   *
   * They live here rather than in the engine's key handler because they are application
   * actions — open a file, save one, open a dialog — not canvas edits. A menu that
   * prints "Ctrl+O" next to an item and then ignores the key is worse than one that
   * prints nothing, which is why the menu below is not in the guard after Escape: the
   * main menu *is* a `role="menu"` and holds the focus, and these four chords are the
   * ones it prints (`DrawMainMenu.svelte:193`, `:204`, `:215`, `:314`).
   *
   * Skipped while a text field has focus, so typing in the title or the text editor is
   * never intercepted, and while a key lands inside an open *dialog* — which is the
   * narrower question `insideDialog` asks. `Ctrl+/` used to open the palette on top of
   * the shortcuts dialog, and `?` to stack a second one.
   */
  function onAppShortcut(event: KeyboardEvent): void {
    // The board is out of reach, but the window is not: these are heard on it.
    if (stopped) return;
    const target = eventOrigin(event) as Element | null;
    // Mounted in a host's page (`themeRoot` set), the board hears only the keys typed into
    // it: the window is the host's, and so are the keys typed anywhere else on it.
    if (themeRoot && !themeRoot.contains(target)) return;
    if (undoFromOutside(event, target)) return;
    if (appShortcut(event, false) === "chat") {
      onChatChord(event, target);
      return;
    }
    if (isTyping(target)) return;

    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    // Snap, grid, Present, zen mode and the palette's own toggle chord are decided by the
    // pure, tested `appShortcut` (`shortcuts.ts`) — the registry's proof runs real events
    // through it, which an inline condition here could not offer. A key typed into a text
    // has gone by here already.
    const shortcut = appShortcut(event, presenting);

    if (event.key === "Escape") {
      // With the focus outside the chrome nothing has read the key yet: inside it,
      // `onEscape` has.
      if (!chromeRoot?.contains(target) && onEscape(event)) return;
      // The engine lets the eraser's marks go on the same key; the trail goes with them.
      // Left out of the guard below on purpose: Escape is how an overlay is dismissed,
      // and `DrawModals.svelte` decides which one, innermost first.
      eraserTrail.stop();
      activeEmbed = null;
    } else if (insideDialog(target)) {
      return;
    } else if (mod && event.shiftKey && key === "e") {
      event.preventDefault();
      showExport = true;
    } else if (mod && key === "o") {
      event.preventDefault();
      // The file picker lives inside the menu, so the menu has to exist to open it.
      openFile();
    } else if (mod && key === "s") {
      event.preventDefault();
      saveAsFile();
    } else if (shortcut) {
      runAppShortcut(shortcut, event);
    } else if (!mod && event.key === "?") {
      event.preventDefault();
      showShortcuts = true;
    }
  }

  /** Alt+C, wherever it was pressed (`chatButton.ts` › `chatChord`). */
  function onChatChord(event: KeyboardEvent, target: Element | null): void {
    const inChat = target?.closest?.(CHAT_BOX) != null;
    const answer = chatChord({
      typing: isTyping(target),
      inChat,
      composing: event.isComposing,
      repeat: event.repeat,
      window: modalOpen(chromeRoot) || insideDialog(target),
      presenting,
    });
    if (answer === "press") runAppShortcut("chat", event);
    else if (answer === "nothing" && inChat) event.preventDefault();
  }

  /**
   * The undo and redo keys, pressed anywhere but on the board, which has had its own by now
   * (`historyShortcut`). Whether the key was one of them, and was answered.
   */
  function undoFromOutside(event: KeyboardEvent, target: EventTarget | null): boolean {
    if (event.defaultPrevented || presenting || !engine) return false;
    if (modalOpen(chromeRoot)) return false;
    const step = historyShortcut(event, target);
    if (step === null) return false;
    // The browser's own undo would go to the last text box she typed in.
    event.preventDefault();
    runOnEngine((board) => board[step]());
    return true;
  }

  /**
   * What each of `appShortcut`'s verdicts does. Split out of `onAppShortcut` because that
   * chain had outgrown the line budget, and because this is the whole of the mapping from
   * a name to an action. It is total by way of the `never` default below, not by way of
   * the `switch`: a bare `switch` over a string union compiles fine with a member missing.
   *
   * The chords that are not in the registry stay inline in `onAppShortcut`, because they
   * touch the filesystem or open a dialog this registry does not describe.
   */
  function runAppShortcut(shortcut: AppShortcut, event: KeyboardEvent): void {
    event.preventDefault();
    switch (shortcut) {
      case "snap":
        // Excalidraw's `Alt+S` (`actionToggleObjectsSnapMode.tsx`).
        flipObjectsSnap();
        break;
      case "grid":
        // Excalidraw's grid shortcut.
        pickGrid({ enabled: !grid.enabled });
        break;
      case "zen":
        // Excalidraw's `Alt+Z` (`actionToggleZenMode.tsx@1118751f:34-35`). Host-only: it hides
        // chrome and leaves the canvas, the camera and the scene alone.
        toggleZenMode();
        break;
      case "band":
        toggleBand(true);
        break;
      case "chat":
        pressChat();
        break;
      case "copyAsPng":
        // The oracle's own chord, C with Alt and Shift
        // (`actionClipboard.tsx@1118751f:250`), and its chord for the raster only —
        // `actionCopyAsSvg` declares none. A promise, not a wait: the key is released long
        // before the browser has encoded the canvas, and holding the handler would let a
        // second chord queue behind a copy.
        void copyToClipboard("png");
        break;
      case "present":
        // Was Ctrl/Cmd+Shift+P; the palette (Track B, Part 1) takes that chord now, matching
        // the oracle (`CommandPalette.tsx@1118751f:145-146`). Ctrl/Cmd+Alt+P is unused in the
        // oracle's own keymap and not reserved by Chrome or Firefox — the same kind of chord
        // this project already trusts for copy/paste styles (Ctrl/Cmd+Alt+C/V).
        void enterPresent();
        break;
      case "palette":
        // Ctrl/Cmd+/ and Ctrl/Cmd+Shift+P, the oracle's own toggle chord
        // (`CommandPalette.tsx@1118751f:145-146`), free for this once Present moved to
        // Ctrl/Cmd+Alt+P.
        showPalette = true;
        break;
      case "playScene":
        playOrStop();
        break;
      case "playVideo":
        playFilm();
        break;
      case "sceneBefore":
        stepScene(-1);
        break;
      case "sceneNext":
        stepScene(1);
        break;
      case "turnScene":
        turnSceneNow();
        break;
      default: {
        // A `switch` over a string union with no `default` is NOT an exhaustiveness check:
        // add a member to `AppShortcut` and this still compiles, silently dropping the
        // chord. `const unhandled: never = shortcut` is what actually makes it an error
        // (TS2322), and the throw is unreachable — it is here so the failure names the
        // verdict rather than arriving as silence.
        const unhandled: never = shortcut;
        throw new Error(`shortcutRegistry: no app shortcut runs "${unhandled}"`);
      }
    }
  }

  function paletteSelection(): PaletteSelection | null {
    if (!engine) return null;
    const element = menuElementFromSelection(
      engine.getSelectedElements(),
      engine.selectionLocked(),
      engine.selectionIsGroup(),
    );
    return element && { can: shapeActions, element, switchable: engine.canConvertSelection() };
  }

  /** The film, the ways to animate, the panel's rows and the menu's (`paletteBoard.ts`). */
  function paletteMore(): PaletteMore {
    const enter = shapeActions.animate ? summary.enter : null;
    const openMenu = (...rows: string[]): void => {
      showMainMenu = true;
      if (chromeRoot && rows.length > 0) goToMenu(chromeRoot, ...rows);
    };
    const link = (href: string, beside?: boolean) => (): void => {
      if (chromeRoot) followLink(chromeRoot, href, beside);
    };
    return boardPalette(
      {
        scenes: hasScenes(),
        sceneNow: sceneNow(),
        sceneTurned: isTurned(turned, sceneNow() ?? ""),
        scenesTurned,
        canRecord: voiceHost?.canRecord ?? false,
        can: panelVisible && formFactor === "desktop" ? shapeActions : null,
        animate: enter !== null,
        filmRow: isNamed(films),
        scene: shapeActions.scene && summary.scene !== null,
        turned: summary.angle !== null,
        count: summary.count,
        group: summary.isGroup,
        board: [
          ...stepSections,
          ...(libraryHost ? (["library"] as const) : []),
          ...(chat ? (["chat"] as const) : []),
        ],
      },
      {
        playScene: playOrStop,
        playVideo: playFilm,
        step: stepScene,
        turnScene: turnSceneNow,
        turnScenes,
        goTo: (place) => void goToPlace(place),
      },
      {
        presentation: {
          name: isNamed(films) ? (current.name ?? fw.rest) : null,
          actions: {
            put: meant.ids.length ? () => openFilms("put") : null,
            out: namesMeant.some(Boolean) ? () => putIn(meant.ids, null) : null,
            choose: isNamed(films)
              ? () => {
                  openPath();
                  void tick().then(() => {
                    const chip = chromeRoot?.querySelector<HTMLElement>(".film-chip");
                    chip?.scrollIntoView({ block: "nearest" });
                    openFilms("choose", chip?.getBoundingClientRect() ?? null);
                  });
                }
              : null,
            select: isNamed(films) ? selectScenes : null,
            split:
              (films.find((f) => f.name === null)?.scenes.length ?? 0) >= 2
                ? () => (showSplit = true)
                : null,
          },
        },
        animate: enter && { now: enter, keep: previewHost.onKeep },
        menu: {
          gallery: galleryHref === undefined ? null : link(galleryHref),
          openFile,
          save: saveAsFile,
          share: collaboration ? openShare : null,
          connectAi: aiConnectOffered ? () => void openAiConnect() : null,
          shortcuts: () => (showShortcuts = true),
          report: link(reportFromHere(), true),
          reset: () => (showClear = true),
          settings: () => openMenu(),
          background: () => openMenu("Canvas background"),
          gridSize: () => openMenu("Grid size", "Show grid"),
          dynamicSize: toggleDynamicSize,
        },
      },
    );
  }

  /** Built as the palette opens, so what it offers is what is selected then. */
  const paletteHost = (): PaletteHost => ({
    setTool: handleToolSelect,
    takeEraser: (kind) => {
      handleToolSelect("eraser");
      handleEraserMode(kind);
    },
    insertShape: insertShapeAtViewportCentre,
    insertFigure,
    zoomIn: () => engine?.zoomIn(),
    zoomOut: () => engine?.zoomOut(),
    zoomReset: () => engine?.zoomReset(),
    zoomToFit,
    zoomToFitSelectionInViewport: () => {
      measureRoom();
      engine?.zoomToFitSelectionInViewport();
    },
    zoomToFitSelection: () => {
      measureRoom();
      engine?.zoomToFitSelection();
    },
    pickTheme,
    toggleGrid: () => pickGrid({ enabled: !grid.enabled }),
    toggleObjectsSnap: flipObjectsSnap,
    toggleFocusMode,
    toggleZenMode,
    openExport: () => (showExport = true),
    openTemplates: () => (showTemplates = true),
    openVideo: () => (showVideo = true),
    traceOver: () => traceOver(null),
    toggleTracing: summary.tracing.count > 0 ? toggleTracing : null,
    pickColour,
    nextPiece: shapeActions.nextPiece ? nextPiece : null,
    openMermaid: () => (showMermaid = true),
    openAi: () => (showAi = true),
    enterPresent: () => void enterPresent(),
    openRemote: remoteIsOffered ? () => void presentFromPhone() : null,
    openPath: openScenes,
    toggleBand: bandOffered ? () => toggleBand(true) : null,
    presets: allPresets(userPresets).map((preset) => ({ id: preset.id, name: preset.name })),
    applyStylePreset: applyStylePresetById,
    selection: paletteSelection(),
    run: (action) => {
      if (!engine) return;
      action(engine);
      refreshStyle();
    },
    applyStyle,
    openPicker: (kind) => (openPicker = kind),
    openShapeSwitch: () => {
      engine?.beginConversion();
      placeShapeSwitch();
    },
    copyStyles,
    addToLibrary: library ? () => void addToLibrary() : null,
    stepFontSize,
    vectorize: (id) => (vectorizeId = id),
    more: paletteMore(),
  });
  const paletteCommands = $derived.by(() => {
    const commands = showPalette ? buildCommands(paletteHost()) : [];
    return formFactor === "phone" ? withoutKeys(commands) : commands;
  });
</script>

{#snippet filmPicker()}{#if filmMenu}<FilmMenu
      use={filmMenu.use}
      at={filmMenu.at}
      phone={formFactor === "phone"}
      {films}
      current={current.name}
      names={filmsMeant(filmMenu.ids, membership)}
      count={filmMenu.ids.length}
      onChoose={pickFilm}
      onPut={(name) => putIn(filmMenu?.ids ?? [], name)}
      onSelect={selectScenes}
      onSplit={() => {
        filmMenu = null;
        showSplit = true;
      }}
      onClose={() => (filmMenu = null)}
      onRename={(from, to) => {
        const joining = films.some((f) => f.name === to && to !== null);
        const done = engine?.renameFilm(from, to) ?? 0;
        refreshFilms();
        if (done) {
          pickFilm(to);
          filmMenu = null;
          filmSaid = to
            ? joining
              ? fw.said.joined(to, films.find((f) => f.name === to)?.scenes.length ?? done)
              : fw.said.renamed(from, to)
            : fw.said.apart(from, done);
          notify(filmSaid, {
            label: fw.undo,
            run: () => {
              engine?.undo();
              clearNotice();
            },
          });
        } else if (to === null) {
          filmSaid = fw.said.meanwhile(from);
          filmMenu = null;
          notify(filmSaid);
        }
        return done;
      }}
    />
  {/if}{/snippet}

<!-- Of two windows side by side neither is ever hidden: the focus tells which is looked at
  (`excalidraw-app/App.tsx@1118751f:660-676`). -->
<svelte:window
  onkeydown={onAppShortcut}
  onresize={onWindowResize}
  onpagehide={() => viewKeeper?.write()}
  onfocus={() => void librarySession?.lookedAt()}
/>
<svelte:document
  onfullscreenchange={onFullscreenChange}
  onvisibilitychange={() => {
    tabHidden = document.hidden;
    if (tabHidden) viewKeeper?.write();
    else void librarySession?.lookedAt();
  }}
/>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  bind:this={chromeRoot}
  class="draw-chrome"
  class:phone={formFactor === "phone"}
  class:tablet={formFactor === "tablet"}
  class:toolbar-row={topBarPlan.toolbarOwnRow}
  class:band-open={bandShown}
  class:stopped
  style:cursor={pickCursor(pick) ?? hoverCursor ?? toolCursor}
  use:keysHome={() => presenting}
  onkeydowncapture={(e) => {
    if (onEscape(e) || onCardKey(e) || fieldDone(e) || onAnimateKey(e) || onChoiceKeydown(e))
      return;
    onFocusModeKeydown(e);
    if (!onPresentKeydown(e) && !onEraserKey(e)) {
      onStyleShortcut(e);
      onShapeSwitchKey(e);
    }
    measureRevealRoom(e);
  }}
  onfocusincapture={(e) => fieldEntered(e.target)}
  oninputcapture={fieldSpoke}
  onchangecapture={fieldSpoke}
  onpointerdowncapture={(e) => {
    if (pressedAway(e, rootOf(chromeRoot))) onceBoardHeard(e, pressOnlyCloses);
    sliderPressed(e, rootOf(chromeRoot));
  }}
  onclickcapture={(e) => pressedAway(e, rootOf(chromeRoot))}
  ondragover={onChromeDragOver}
  ondrop={onChromeDrop}
  onpastecapture={onChromePaste}
>
  {#if !presenting}
    <DrawHeader
      {title}
      {status}
      live={liveText}
      {shared}
      ai={aiChip(aiState)}
      phoneRemote={remote.phone === null ? null : REMOTE_WORDS.chip}
      onToggleMenu={() => (showMainMenu = !showMainMenu)}
      onOpenShare={collaboration ? openShare : undefined}
      onOpenBoard={() => pickPanelTab(boardShown ? "selection" : "board")}
      boardOpen={boardShown}
      chat={chat?.available
        ? {
            unread: chat.unread,
            on: chatShown,
            preview: chatPreviewShown,
            onPress: pressChat,
            onPreview: pressChatPreview,
          }
        : null}
      onOpenShortcuts={() => (showShortcuts = true)}
      {toolbarWidth}
      phone={formFactor === "phone"}
      onPlan={(plan) => (topBarPlan = plan)}
      onRename={onRename && rename}
    >
      {#snippet menu()}
        {#if showMainMenu}
          <DrawMainMenu
            bind:this={mainMenu}
            {engine}
            {formFactor}
            {themePreference}
            {canvasBackground}
            {grid}
            {objectsSnap}
            {dynamicSize}
            {focusModeEnabled}
            onPickTheme={pickTheme}
            onPickCanvasBackground={pickCanvasBackground}
            onPickGrid={pickGrid}
            onToggleObjectsSnap={flipObjectsSnap}
            onToggleDynamicSize={toggleDynamicSize}
            onToggleFocusMode={toggleFocusMode}
            onOpenExport={() => (showExport = true)}
            onOpenMermaid={() => (showMermaid = true)}
            onOpenAi={() => (showAi = true)}
            onOpenTemplates={() => (showTemplates = true)}
            onOpenVideo={() => (showVideo = true)}
            onTraceOver={() => traceOver(null)}
            onOpenShare={collaboration ? openShare : undefined}
            onOpenAiConnect={aiConnectOffered ? openAiConnect : undefined}
            onOpenPalette={() => (showPalette = true)}
            onOpenShortcuts={() => (showShortcuts = true)}
            onOpenPresent={() => void enterPresent()}
            onOpenRemote={remoteIsOffered ? () => void presentFromPhone() : undefined}
            phoneConnected={remote.phone !== null}
            onOpenPath={openScenes}
            onOpenClear={() => (showClear = true)}
            onClose={() => (showMainMenu = false)}
          />
        {/if}
      {/snippet}
    </DrawHeader>
  {/if}

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    bind:this={canvasHost}
    class="canvas-host"
    class:filming
    class:presenting
    onpointermove={onCanvasPointerMove}
    onmouseleave={onCanvasPointerLeave}
    onpointerdowncapture={(e) => {
      if (!(e.target as Element).closest?.(`[aria-label="${SHAPE_SWITCH}"]`)) closeShapeSwitch();
      dragging = true;
      sendLaserCursorEdge(e, true);
    }}
    onpointerup={(e) => {
      dragging = false;
      // A right or a middle one the canvas kept to itself: its own has been settled by now.
      settleWritingView();
      sendLaserCursorEdge(e, false);
    }}
    onpointercancel={(e) => {
      dragging = false;
      settleWritingView();
      sendLaserCursorEdge(e, false);
    }}
    ondblclickcapture={(e) => {
      // Not while a text is written (`App.tsx@1118751f:7190-7196`): the second press has opened
      // its editor by now, and this one, in whole pixels, can be of the thing beside. Nor while
      // the words of a card are: it has come close, and is no longer under the pointer.
      if (textEdit || writingOn !== null) e.stopPropagation();
      // Two quick picked clicks are a double-click, which the board would answer by
      // opening a text or a line's points: it is stopped before the canvas hears it.
      if (swallowsDoubleClick(pick, performance.now())) e.stopPropagation();
      // Nor is one on the back of a scene for what is drawn under it.
      const box = e.currentTarget.getBoundingClientRect();
      if (cardUnder({ x: e.clientX - box.left, y: e.clientY - box.top })) e.stopPropagation();
    }}
    oncontextmenucapture={(e) => {
      // A right-click ends a picking with nothing done: no menu, and nothing selected.
      if (pick.picking === null) return;
      e.preventDefault();
      e.stopPropagation();
      endPick();
    }}
  >
    <DrawCanvas
      {scene}
      theme={canvasTheme}
      defaultStroke={ink}
      {ariaLabel}
      onSceneChange={handleSceneChange}
      {onCameraChange}
      onReady={(next) => {
        engine = next;
        viewKeeper?.restore(next);
        // The engine is up: the live link, waiting for it, may go.
        engineUpNow?.();
        // Known from the start rather than from the first pan: the cursor we send and
        // the peers' cursors we draw are both placed with it, and without it ours was
        // never sent and theirs sat at the corner until someone moved the camera.
        currentCamera = next.camera;
        zoom = zoomReadout(next.camera.scale);
        next.setGrid(grid);
        next.setObjectsSnap(objectsSnap);
        next.setDynamicSize(dynamicSize);
        eraser = bootEraser(next, eraserPrefs, eraserTrail);
        bootPen(next, penPrefs);
        next.setOnionSkin(onionSkin);
        planMaker?.stop();
        planMaker = new PlanMaker(next);
        styleRevision = next.styleRevision();
        exposeForDevTools(next);
        toldEngine = "";
        syncPeers();
        offerWebTools();
        voiceReady = boardVoice !== null;
        refreshVoices();
        onReady?.(next);
        refreshFilms();
        // The page has opened: a tool's key works before anything is pressed. In a host's
        // page, mounted in it or framed by it, the focus is the host's, and the board waits
        // to be given it.
        void tick().then(() =>
          keysOnOpening(rootOf(chromeRoot), {
            mounted: themeRoot !== undefined,
            framed: window.parent !== window,
          }),
        );
      }}
      onToolChange={(next: DrawTool) => {
        tool = next;
        if (!keepingTool) showLookOf(next);
        endPick();
        eyeDrop = null;
        // The arrow key again keeps the tool and moves the next arrow's type.
        refreshStyle();
        if (next === "image") openImagePicker();
        if (next === "embed") showEmbed = true;
      }}
      onSelectionChange={(ids) => {
        selectedCount = ids.length;
        const same = sameSelection(selectedIds, ids);
        selectedIds = ids;
        if (
          !same &&
          engine &&
          !filmMenu &&
          !showSplit &&
          !showVideo &&
          !presenting &&
          !filming &&
          !playingHere &&
          (!recording || recording.status === "idle")
        ) {
          chooseFilm(
            followSelection(current, scenesMeant(engine.getSelectedElements()).ids, membership),
          );
        }
        if (!same) broughtTo = null;
        openPicker = null;
        // Someone else's change of selection ends a picking; the engine's own, as it
        // cuts a stroke at a joint, does not (`canvasPick.ts`). Either way the engine
        // has let the pose go.
        pick = selectionPick(pick, ids);
        if (pick.picking === null) pickReturn = null;
        shownAct = null;
        // An undo says what is selected after it, the same or not. The same, a moment being
        // looked at stays up, of the scene as it now is (`handleSceneChange`).
        if (!same || scrubbed === null) stopPlayingHere();
        choicePreview?.forget();
        refreshStyle();
        refreshVoices();
        claimSelected(ids);
        if (shapeSwitch && engine?.canConvertSelection()) placeShapeSwitch();
        else closeShapeSwitch();
      }}
      onNotice={(notice) => {
        const offer = NOTICE_OFFER[notice];
        notify(
          NOTICE_TEXT[notice],
          offer ? { label: offer, run: () => void showPenRows() } : undefined,
        );
        // The one notice of a row that changed by itself: shown changed, and kept, so the
        // next visit is not told again.
        if (notice === "pen-follows-pressure") {
          keepPen({ pressure: "variable" });
        }
        // What it is about may be a row's to show, with nothing changed on the board.
        refreshStyle();
      }}
      onNextPiece={onPieceKey}
      onRequestTextEdit={(request) => {
        endPick();
        textEdit = request;
        if (pendingKeyboardTextEdit) {
          pendingKeyboardTextEdit = false;
          if (focusModeEnabled) enterFocusMode();
        }
        if (realtime) startPreviews();
      }}
      onRequestFrameRename={(request) => {
        // A show paints no names, and changes nothing on the board.
        if (presenting) return;
        frameRename = request;
      }}
      onContextMenu={(point, hit) => {
        if (!engine) return;
        // On the back of a scene the menu is the scene's, not that of what is drawn under it.
        const card = cardUnder(point);
        if (card !== null) engine.select([card.id]);
        let kind: "canvas" | "element" =
          card !== null && engine.getSelection().includes(card.id) ? "element" : hit;
        // On touch, a long press inside an unfilled scene frame acts on that scene, keeping any
        // prior multi-selection that already included it.
        if (kind === "canvas" && touchMenuSelection !== null) {
          const under = sceneAt(engine.sceneBoxes(), point.x, point.y);
          if (under !== null) {
            engine.select(touchMenuSelection.includes(under) ? [...touchMenuSelection] : [under]);
            kind = engine.getSelection().length > 0 ? "element" : "canvas";
          }
        }
        // "canvas" opens the board menu even when a selection is kept from before this
        // right-click (a right-click never clears it) — the menu kind is the hit's own,
        // not read back off whatever is still selected.
        const inHand = engine.tracingFacts().adjusting;
        const traced = kind === "canvas" ? engine.underlayAt(point.x, point.y) : inHand;
        menu = {
          x: point.x,
          y: point.y,
          element:
            kind === "canvas"
              ? null
              : menuElementFromSelection(
                  engine.getSelectedElements(),
                  engine.selectionLocked(),
                  engine.selectionIsGroup(),
                  engine.selectionStyle(),
                  (id) => filmOfScene(membership, id),
                ),
          tracing: traced === null ? null : { id: traced, inHand: traced === inHand },
          // The board menu's "Unlock all", on its oracle's predicate: nothing selected and
          // something locked (`actionElementLock.ts@1118751f:166-171`).
          unlockAll: kind === "canvas" && engine.canUnlockAll(),
        };
      }}
      onToolLockChange={(locked) => {
        toolLocked = locked;
      }}
      onFlowchartCreatingChange={(creating) => {
        flowchartCreating = creating;
        if (creating) updateFlowchartStripPosition();
        else flowchartStripPos = null;
      }}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
    />
    {#if eraserTrailSvgPath}
      <svg class="eraser-trail-canvas" aria-hidden="true">
        <path
          d={eraserTrailSvgPath}
          fill={themeMode === "dark" ? "rgba(255, 255, 255, 0.3)" : "rgba(0, 0, 0, 0.2)"}
        />
      </svg>
    {/if}
    {#if dimBands}
      <div
        class="present-dim"
        aria-hidden="true"
        style:top="0"
        style:left="0"
        style:right="0"
        style:height={`${dimBands.top}px`}
      ></div>
      <div
        class="present-dim"
        aria-hidden="true"
        style:top={`${dimBands.bottom}px`}
        style:left="0"
        style:right="0"
        style:bottom="0"
      ></div>
      <div
        class="present-dim"
        aria-hidden="true"
        style:top={`${dimBands.top}px`}
        style:left="0"
        style:width={`${dimBands.left}px`}
        style:height={`${dimBands.height}px`}
      ></div>
      <div
        class="present-dim"
        aria-hidden="true"
        style:top={`${dimBands.top}px`}
        style:left={`${dimBands.right}px`}
        style:right="0"
        style:height={`${dimBands.height}px`}
      ></div>
    {/if}
    {#each pathBadges as badge (badge.id)}
      <span
        class="path-badge"
        data-frame={badge.id}
        aria-hidden="true"
        style:left={`${badge.x}px`}
        style:top={`${badge.y}px`}>{badge.step}</span
      >
    {/each}
    {#if flowchartCreating && flowchartStripPos}
      <ShapeStrip
        label="Flowchart node shape"
        keyHints
        x={flowchartStripPos.x}
        y={flowchartStripPos.y}
        onChoose={chooseFlowchartShape}
      />
    {/if}
    {#if shapeSwitch}
      <ShapeStrip
        label={SHAPE_SWITCH}
        below
        x={shapeSwitch.x}
        y={shapeSwitch.y}
        current={shapeSwitch.current}
        types={shapeSwitch.types}
        onChoose={(shape) => {
          engine?.convertSelection(shape);
          placeShapeSwitch();
        }}
      />
    {/if}
  </div>

  <!--
    Off-screen rather than `display: none`: a hidden input cannot be opened by script in
    some browsers, and this one is only ever opened by script.
  -->
  <input
    bind:this={imageInput}
    class="sr-only"
    type="file"
    accept={IMAGE_ACCEPT}
    aria-label="Insert image"
    onchange={onImageChosen}
    oncancel={onImagePickerCancelled}
  />
  <!-- Opened by the buttons that are named for it, and nothing to land on or hear of itself. -->
  <input
    bind:this={traceInput}
    class="sr-only"
    type="file"
    accept={IMAGE_ACCEPT}
    tabindex="-1"
    aria-hidden="true"
    onchange={onTraceChosen}
  />

  {#if eyeDrop && engine && canvasHost}
    <EyeDropper
      {engine}
      canvas={canvasHost}
      kind={eyeDrop}
      from={eyeDropFrom}
      shown={inkShown}
      onPick={pickedColour}
      onCancel={() => (eyeDrop = null)}
    />
    <PickHint
      text={formFactor === "desktop"
        ? EYE_DROP_WORDS.hint.mouse[eyeDrop]
        : EYE_DROP_WORDS.hint.touch}
      lower={formFactor === "phone" || presentingPeer !== null}
      leave={formFactor === "desktop" ? undefined : EYE_DROP_WORDS.cancel}
      onLeave={() => (eyeDrop = null)}
    />
  {:else if summary.tracing.adjusting && !presenting}
    <PickHint
      text={TRACE_WORDS.adjusting}
      lower={formFactor === "phone" || presentingPeer !== null}
      leave={TRACE_WORDS.done}
      onLeave={doneAdjusting}
    />
  {/if}

  <!--
    Live pages, over the canvas. Each is laid out at its size on the board and scaled
    with the zoom, and none takes the pointer until a click in its middle hands it over —
    see `activeEmbed`. Until then a press on one is the board's, so an embed is selected,
    moved and resized like any other shape. Out of the view it is out of reach of Tab too.
  -->
  {#each embedFrames as frame (frame.id)}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="embed-frame"
      class:active={frame.id === activeEmbed}
      inert={frame.visible === false && heldEmbed !== frame.id}
      onfocusin={() => (heldEmbed = frame.id)}
      onfocusout={onEmbedLeft}
      onkeydown={(event) => onEmbedKey(event, frame)}
      style={`${frameStyle(frame)};--embed-scale:${frame.scale}`}
    >
      <!--
        A host panel is the chat, in the box: nothing is framed for it. One this build
        does not know is an empty box, and never a page (`embed.ts` › `hostPanelOf`).
      -->
      {#if frame.kind === "host"}
        {#if hostPanelOf(frame) === "chat" && chat}
          <div class="pinned" data-panel="chat" style={hostPanelStyle(frame)}>
            <PanelChat
              pinned
              {chat}
              isOwn={(message) => chatSession?.isOwn(message) ?? false}
              onSay={(text, talk) => chatSession?.say(text, talk) ?? false}
              onOpenTalk={(talk) => chatSession?.openTalk(talk)}
              onShare={collaboration ? openShare : undefined}
              onReading={readingChat}
            />
          </div>
        {/if}
      {:else}
        <iframe
          use:trackEmbed={frame.id}
          title="Embedded page"
          src={frame.srcdoc ? undefined : frameSrc(frame, pageHostname)}
          srcdoc={frame.srcdoc}
          sandbox={sandboxFor(frame)}
          referrerpolicy={EMBED_REFERRER_POLICY}
          allow={EMBED_ALLOW}
          allowfullscreen
          loading="lazy"
          style={frameInnerStyle(frame)}
        ></iframe>
      {/if}
    </div>
    {#if frame.id === hoverEmbed}
      <span
        class="embed-hint"
        style:left={`${frame.x + frame.width / 2}px`}
        style:top={`${frame.y + frame.height / 2}px`}>Click to interact</span
      >
    {/if}
  {/each}

  <p class="sr-only" aria-live="polite" data-turn-said>{turnSaid}</p>
  {#if scenesInSight.length > 0}
    <SceneBacks
      scenes={scenesInSight}
      tags={!zenMode && isNamed(films) && films.length > 1
        ? tagged(scenesInSight, turnButtons, drawnBeside, turnPointer)
        : noTags}
      buttons={turnButtons}
      cards={sceneCards}
      {turned}
      {turning}
      asOne={turnsAsOne(turning)}
      board={theme.background}
      drawing={drawings}
      onPicture={(...asked) => engine?.paintScenePicture(...asked)}
      quiet={dragging || isDrawingTool(tool)}
      writing={writingOn}
      onTurn={turnScene}
      onWriting={(id, on) => {
        if (on && writingOn !== id) void writeOn(id);
        else if (!on && writingOn === id) void stopWritingOn(id);
      }}
      onTyped={typedOn}
      onNote={setSceneNote}
      onAbout={setSceneAbout}
      onHistory={(step) => runOnEngine((board) => board[step]())}
    />
  {/if}

  {#if imageNotice}
    <p
      class="image-notice"
      class:beside={imageNotice.offer?.besidePanel && inspectorShown}
      role="status"
    >
      {imageNotice.text}
      {#if imageNotice.offer}
        <button
          type="button"
          onmousedown={(event) => event.preventDefault()}
          onclick={imageNotice.offer.run}>{imageNotice.offer.label}</button
        >
      {/if}
    </p>
  {/if}

  {#if leavingLibrary !== null}
    {@const which = leavingLibrary}
    <!-- `LibraryMenuHeaderContent.tsx@1118751f:62-99`. -->
    <ConfirmDialog
      title={which === "all" ? LIBRARY_WORDS.resetTitle : LIBRARY_WORDS.removeTitle}
      message={which === "all" ? LIBRARY_WORDS.resetAsk : LIBRARY_WORDS.removeAsk(which.length)}
      onCancel={() => (leavingLibrary = null)}
      onConfirm={removeFromLibrary}
    />
  {/if}

  {#if editingEmbed}
    {@const { id, url } = editingEmbed}
    <DrawEmbedModal
      {engine}
      initial={url}
      onInsert={(next) => {
        if (engine?.setEmbedUrl(id, next)) refreshEmbedFrames();
      }}
      onClose={() => {
        editingEmbed = null;
      }}
    />
  {:else if showEmbed}
    <DrawEmbedModal
      {engine}
      onInsert={insertEmbed}
      onClose={() => {
        showEmbed = false;
        // Cancelling leaves the tool selected with nothing to do, which reads as the
        // board having stopped responding.
        if (tool === "embed") handleToolSelect("select");
      }}
    />
  {/if}

  {#if welcome}
    <WelcomeHints phone={formFactor === "phone"} {collaboration} />
    <WelcomeTemplates phone={formFactor === "phone"} onOpen={() => (showTemplates = true)} />
  {/if}

  <PeerCursors peers={aiCursor ? [...peers, aiCursor] : peers} camera={currentCamera} />

  {#if inviteOpen}
    <CollabInvite {title} profile={inviteDraft} onJoin={onInviteJoin} />
  {/if}

  <!-- Not over a phone's board panel: it sat on the panel's own close button. -->
  {#if ownProfile && !presenting && !zenMode && !(formFactor === "phone" && showPath)}
    <CollabProfile
      profile={ownProfile}
      bind:open={profileOpen}
      phone={formFactor === "phone"}
      onDone={onProfileDone}
    />
  {/if}

  <!-- The eraser's menu: under its button on a bar at the top, over the dock on a phone. -->
  {#snippet eraserMenu()}
    {#if eraser && eraserMenuBy}
      <EraserMenu
        {eraser}
        openedBy={eraserMenuBy}
        place={formFactor === "phone" ? "above" : "below"}
        big={formFactor !== "desktop"}
        onKind={handleEraserMode}
        onSize={handleEraserSize}
        onEnd={() => (eraserMenuBy = null)}
      />
    {/if}
  {/snippet}
  <!-- Not `role="status"`: it is always there, and the board's own notice is the status. -->
  <p class="sr-only" aria-live="polite">{eraserSaid}</p>

  <!--
    The phone's dock: the compact style strip above the tool bar, both at the bottom,
    where a thumb is. The desktop's own bars are not drawn at all on a phone — a row
    of ten tools across the top of a 360px screen is the thing the oracle's phone
    layout exists to replace (`MobileToolbar.tsx@1118751f`), and a second set of
    controls under the same finger is worse than none.

    The strip has the style rows when a shape is selected or a drawing tool is in hand,
    the oracle's own rule (`shouldRenderSelectedShapeActions`, the same predicate the
    desktop's panel uses — `shapeActions.visible`). With neither it has undo and redo
    alone. Under the board panel there is no strip: the panel covers its end, and has undo
    and redo in its head — one of each on the screen, always.
  -->
  {#if !presenting && formFactor === "phone"}
    <div class="mobile-dock" data-viewport-ui="bottom">
      <!-- Over the strip and not over the button: what the strip has stays in reach. -->
      {@render eraserMenu()}
      <!-- Not once the tab has stopped: it holds its own sheet open, out of reach. -->
      {#if !boardShown && !stopped}
        <DrawMobileActions
          {summary}
          can={shapeActions.visible ? shapeActions : null}
          {engine}
          themeMode={picksMode}
          onApply={applyStyle}
          onPreview={previewStyle}
          animate={animateHost}
          run={runOnEngine}
          onSmoothing={handleSmoothing}
          {penRowsAsked}
          onCover={showSelectionBeside}
        />
      {/if}
      <DrawMobileToolbar active={tool} eraser={eraserButton} onSelect={pickFromBar} />
    </div>
  {/if}

  {#if !presenting && formFactor !== "phone"}
    <DrawToolbar
      active={tool}
      {toolLocked}
      {zenMode}
      eraser={eraserButton}
      {eraserMenu}
      onSelect={pickFromBar}
      onWidth={(width) => (toolbarWidth = width)}
      onToggleToolLock={() => {
        if (!engine) return;
        engine.setToolLocked(!engine.getToolLocked());
        toolLocked = engine.getToolLocked();
      }}
    />
  {/if}

  <!--
    The style panel. On a tablet it is the oracle's compact column of icon buttons and
    popovers, not the desktop's panel of rows: the panel is 216px wide and as tall as the
    screen, over the drawing, and a tablet has room for a column where a desktop has room
    for a panel (`editorInterface.ts@1118751f:152-164`, `deriveStylesPanelMode`: a tablet
    is `compact`). The full inspector is not drawn there at all.
  -->
  {#if !presenting && chromeVisible("inspector", zenMode)}
    {#if panelVisible && formFactor === "tablet" && !stopped}
      <DrawTabletActions
        {summary}
        can={shapeActions}
        {engine}
        themeMode={picksMode}
        onApply={applyStyle}
        onPreview={previewStyle}
        animate={animateHost}
        run={runOnEngine}
        onSmoothing={handleSmoothing}
        {penRowsAsked}
        onCover={showSelectionBeside}
      />
    {/if}
    <!--
      The one panel (`panelTabs.ts`). A desktop draws it for either tab; a tablet and a
      phone only for the board tab, on the right, since the left is their style chrome's.
    -->
    {#if panel.visible}
      <DrawInspector
        {summary}
        can={shapeActions}
        {engine}
        themeMode={picksMode}
        {openPicker}
        tab={panel.tab}
        tabs={panel.tabs}
        side={formFactor === "desktop" ? "left" : "right"}
        {boardRoll}
        onSmoothing={handleSmoothing}
        collapsed={collapsedSections}
        onToggleSection={toggleSectionFold}
        onFold={foldSections}
        {stepSections}
        {scriptRows}
        {scriptFlies}
        onSceneNote={setSceneNote}
        onNewVideo={() => {
          moreScenes = hasScenes();
          showVideo = true;
        }}
        onTab={pickPanelTab}
        onCloseBoard={() => (showPath = false)}
        onHistory={formFactor === "phone"
          ? (step) => runOnEngine((e) => (step === "undo" ? e.undo() : e.redo()))
          : undefined}
        stops={pathStops}
        onVisitStop={visitStop}
        onReorderStops={reorderPath}
        {scenesTurned}
        onTurnAll={turnScenes}
        onPresent={() => void enterPresent()}
        onPlayScenes={(fromSelection) => void playScenes(fromSelection)}
        picking={pick.picking}
        onPick={togglePick}
        {shownAct}
        onPreviewAct={previewAct}
        preview={previewHost}
        {scenePlay}
        voice={voiceHost}
        voiceSharedCap={browser ? MAX_DRAWING_BYTES : null}
        voiceSharedOver={shared === "too-large"}
        {onionSkin}
        onToggleOnionSkin={setOnionSkin}
        onNextFrame={addNextFrame}
        onRecordVideo={pathStops.length > 0 ? () => void recordVideo() : undefined}
        download={downloadHost}
        {recording}
        onRecordToggle={() => void recordingSession?.toggle()}
        onRecordFormat={(format) => recordingSession?.setFormat(format)}
        onRecordMicrophone={(on) => recordingSession?.setMicrophone(on)}
        onRecordingDownload={(id) => void downloadRecording(id)}
        onRecordingRemove={(id) => void recordingSession?.remove(id)}
        onRecordingSeen={() => recordingSession?.seen()}
        library={libraryHost}
        onOpenTemplates={() => (showTemplates = true)}
        {chat}
        isOwnMessage={(message) => chatSession?.isOwn(message) ?? false}
        onSay={(text, talk) => chatSession?.say(text, talk) ?? false}
        onOpenTalk={(talk) => chatSession?.openTalk(talk)}
        onShare={collaboration ? openShare : undefined}
        onChatReading={readingChat}
        onPinChat={pinChat}
        {chatDrafts}
        chatSwitches={{
          notify: noticeSwitch,
          onTellSeen: (on) => {
            if (chatSession) tellSeen(chatSession, on);
          },
          onNotify: (on) => void turnNotices(on),
        }}
        builtinPresets={BUILTIN_PRESETS}
        {userPresets}
        onApplyPreset={(preset) => applyStyle(presetPatch(preset.style))}
        onSavePreset={saveCurrentAsPreset}
        onRenamePreset={renamePreset}
        onDeletePreset={deletePreset}
        onOpenPicker={(kind) => (openPicker = kind)}
        onApply={applyStyle}
        onPreview={previewStyle}
        run={runOnEngine}
      />
    {/if}
  {/if}

  {#if pick.picking && !presenting}
    <!-- A phone and a tablet are tapped and have no Esc: the bar says so and has a button. -->
    <PickHint
      text={pickHint(pick.picking, formFactor === "desktop" ? "click" : "tap")}
      lower={formFactor === "phone" || recording?.status === "recording" || presentingPeer !== null}
      leave={formFactor === "desktop" ? undefined : pickLeave(pick.picking)}
      onLeave={() => endPick()}
    />
  {/if}

  {#if !presenting && formFactor !== "phone"}
    <DrawZoomBar
      {engine}
      {zoom}
      {contentVisible}
      {zenMode}
      onFit={zoomToFit}
      bandOpen={bandShown}
      onBand={bandOffered ? () => toggleBand() : undefined}
    />
  {/if}

  <!-- After the bar with its button, so that Tab goes from the one to the other. -->
  {#if bandShown}
    <DrawBand
      bind:this={band}
      blocks={blocksOfBand}
      totalMs={bandLayout?.lengthMs ?? 0}
      selectedId={sceneAlone}
      at={playingHere ? herePlayhead : scrubbed}
      tablet={formFactor === "tablet"}
      onPick={pickFromBand}
      onLook={lookFromBand}
      onOrder={(from, to) =>
        bandWrites.order(
          filmScenes.map((scene) => scene.frameId),
          from,
          to,
        )}
      onLength={(frameId, askedMs) => bandWrites.length(frameId, askedMs)}
      onSeam={(frameId, glide) => bandWrites.seam(frameId, glide)}
      onNewVideo={() => (showVideo = true)}
      onClose={() => toggleBand()}
    />
  {/if}

  {#if projectHref && !presenting && !zenMode && formFactor !== "phone"}
    <GitHubLink href={projectHref} />
  {/if}

  <!--
    The way out of zen mode, and the reason the feature is not a trap.

    Alt+Z is a chrome chord, and a chrome chord is exactly what the guard refuses while a
    field or a dialog holds the focus — so a person part-way through a text box cannot
    toggle zen mode off, which is right, and would also be stranded if this button were not
    here. The oracle answers it the same way (`Actions.tsx@1118751f:915-931`,
    `LayerUI.scss@1118751f:68-90`): a button that exists only while the flag is on, in the
    corner the hidden panels came from.

    Hidden while presenting, and paired with `!presenting` on the chord in `appShortcut`.
    Presenting hides the exit button, the palette and the main menu, so a flag that could
    be set from in there would have no way out at all; refusing the chord while presenting
    is what makes the gap harmless. Zen mode entered *before* Present survives it and the
    button is back on leaving, which is coherent: the chrome comes back, still in zen.
  -->
  {#if zenMode && !presenting && chromeVisible("exitZenMode", zenMode)}
    <button
      type="button"
      class="exit-zen-mode"
      aria-label="Exit zen mode (Alt+Z)"
      title="Exit zen mode — Alt+Z"
      onclick={toggleZenMode}
    >
      Exit zen mode
    </button>
  {/if}

  {#if recording?.status === "recording"}
    <RecordingPill elapsedMs={recording.elapsedMs} onStop={() => void recordingSession?.stop()} />
  {/if}

  {#if prompted && voiceHost}
    <VoicePrompter
      state={voiceState}
      title={prompted.title}
      sentence={prompted.sentence}
      onStop={voiceHost.onStop}
      onCancel={voiceHost.onCancel}
    />
  {/if}

  {#if filmState?.making}
    <ExportProgress
      fraction={filmState.making.fraction}
      label={FILM_WORDS.formats[filmState.making.format]}
      onCancel={() => filmDownload?.cancel()}
    />
  {/if}

  {#if presenting && blank}
    <div
      class="present-blank"
      class:white={blank === "white"}
      role="presentation"
      onclick={() => {
        blank = null;
        // The screen that was clicked is gone, and it can hold no focus: the keys are the bar's.
        presentBar?.focus();
      }}
    ></div>
  {/if}

  {#if presenting && !filmState?.making}
    <DrawPresentBar
      bind:this={presentBar}
      index={slideIndex}
      count={slides.length}
      onPrev={() => stepPresent("prev")}
      onNext={() => stepPresent("next")}
      onExit={() => void exitPresent()}
      recording={recording?.status === "recording"}
      onToggleRecord={recording && recording.formats.length > 0
        ? () => void recordingSession?.toggle()
        : undefined}
      playing={play.status}
      onTogglePlay={slides.some((slide) => slide.frameId) ? togglePlay : undefined}
      onRemote={remoteIsOffered ? () => void presentFromPhone() : undefined}
      phone={remote.phone}
      onYieldKeys={() => giveKeysBack(rootOf(chromeRoot))}
    />
  {:else if presentingPeer && !presenting}
    <DrawFollowNotice name={presentingPeer.name} {following} onToggle={toggleFollow} />
  {/if}

  {#if remote.card && !filmState?.making}
    <DrawRemoteCard
      bind:this={remoteCard}
      card={remote.card}
      quiet={remote.phone === "quiet"}
      onShare={() => void remoteDesk?.share()}
      onDigits={(digits) => remoteDesk?.choose(digits)}
      onNewCode={() => remoteDesk?.newCode()}
      onDisconnect={() => remoteDesk?.disconnect()}
      onPresent={() => {
        remoteDesk?.close();
        void enterPresent();
      }}
      onClose={() => remoteDesk?.close()}
    />
  {/if}

  {#if textEdit && engine}
    {#key textEdit.id}
      <DrawTextEditor
        bind:this={textEditor}
        {engine}
        request={textEdit}
        revision={styleRevision + editorRevision}
        onInput={() => {
          if (realtime) startPreviews();
        }}
        onSave={saveAsFile}
        onDone={(boardPress) => {
          textEdit = null;
          exitFocusMode();
          if (boardPress) {
            pressEndedEdit = true;
            // Only for the press under way: one that never reached the board's handler
            // must not swallow the next.
            setTimeout(() => (pressEndedEdit = false));
          }
          refreshStyle();
        }}
      />
    {/key}
  {/if}

  {#if frameRename && engine}
    {#key frameRename.id}
      <FrameRenameEditor
        {engine}
        request={frameRename}
        held={sayHeld}
        onDone={() => (frameRename = null)}
      />
    {/key}
  {/if}

  {#if !presenting}
    <DrawModals
      {engine}
      darkInk={theme.darkInk === true}
      onDark={themeMode === "dark" && theme.darkInk !== true}
      {slug}
      {peers}
      writable={(chat?.people ?? []).filter((p) => p.privately === "yes").map((p) => p.id)}
      onWritePrivately={writePrivately}
      connectionStatus={liveStatus}
      secret={roomSecret}
      profile={ownProfile}
      named={profileNamed}
      onProfile={onProfileDone}
      {onShareLive}
      bind:menu
      phone={formFactor === "phone"}
      bind:showMainMenu
      bind:showExport
      onPicturesRead={() => planMaker?.settled()}
      bind:showMermaid
      bind:showAi
      bind:showTemplates
      bind:showVideo
      onMakeVideo={(sentences, answers, film) => void makeVideo(sentences, answers, film)}
      bind:showShare
      bind:showAiConnect
      aiLink={aiState}
      {aiCode}
      onAiTurnOn={() => aiLink?.turnOn()}
      onAiTurnOff={() => aiLink?.turnOff()}
      onAiAllow={() => aiLink?.allow()}
      onAiDeny={() => aiLink?.deny()}
      onAiNewCode={() => {
        if (aiLink) aiCode = aiLink.newCode();
      }}
      {aiWebTools}
      {aiTrouble}
      onAiWebTools={(on) => void inAiDialog(setWebTools(on))}
      bind:showShortcuts
      bind:showClear
      bind:showPalette
      {paletteCommands}
      {paletteRecentId}
      bind:vectorizeId
      onPaletteRun={(id) => (paletteRecentId = id)}
      onCopyStyles={copyStyles}
      onCopyToClipboard={(format) => void copyToClipboard(format)}
      onFit={zoomToFit}
      onOpenBoard={openScenes}
      onTracePicture={tracePicture}
      onUntrace={untrace}
      onDoneTracing={doneAdjusting}
      onTurnScene={turnScene}
      sceneTurned={(id) => isTurned(turned, id)}
      onAddToLibrary={library ? () => void addToLibrary() : undefined}
      onEditEmbedLink={(id) => {
        const url = embedFrames.find((frame) => frame.id === id)?.url;
        if (url) editingEmbed = { id, url };
      }}
      onInsertMermaid={(elements) => addToView(sceneJson(elements))}
      onInsertTemplate={async (file, template, stands) => {
        if (!engine) return false;
        const board = engine;
        const film =
          films.length && file.elements.some((el) => el.type === "frame")
            ? freeName(
                template.name,
                films.flatMap((f) => f.name ?? []),
              )
            : undefined;
        const added = await addTo(board, file, {
          film,
          faces: () => loadTextFaces(document.fonts, file.elements, (id) => board.fontFamily(id)),
          middle: viewportCentre,
          measureRoom: roomForAdded,
          stands,
        });
        if (!added) return false;
        if (film) {
          refreshFilms();
          pickFilm(film);
          notify(fw.said.template(film));
        }
        templateAdded = template;
        return true;
      }}
    />
  {/if}
  <span class="sr-only" aria-live="polite">{filmSaid}</span>

  {#if filmMenu && (formFactor !== "phone" || filmMenu.use !== "choose")}{@render filmPicker()}{/if}
  {#if showSplit}<FilmSplit
      scenes={membership.filter((b) => !b.film).sort((a, b) => a.step - b.step)}
      taken={films.flatMap((f) => f.name ?? [])}
      onClose={() => (showSplit = false)}
      onMake={(parts) => {
        if (!parts.length) {
          showSplit = false;
          return;
        }
        const asked = parts.reduce((sum, p) => sum + p.ids.length, 0);
        const done = engine?.putScenesInFilms(parts) ?? 0;
        refreshFilms();
        pickFilm(parts[0]!.film);
        showSplit = false;
        filmSaid =
          done === asked
            ? fw.said.made(parts.length)
            : fw.said.part(done, asked, parts.map((p) => p.film).join(", "));
        notify(filmSaid);
      }}
    />{/if}
</div>
