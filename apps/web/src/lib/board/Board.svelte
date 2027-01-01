<script lang="ts">
  import { onDestroy, onMount, untrack } from "svelte";
  import { elementsFromJson } from "@osionos/draw-engine/json";
  import { loadDrawEngine } from "@osionos/draw-engine/engine";
  import { Scene, type DrawElement } from "@osionos/draw-engine/types";
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import { MAX_DRAWING_BYTES } from "@drawnosaurus/store/limits";
  import { ApiClientError } from "../api/client.ts";
  import { rememberLastDrawing } from "../boards/lastDrawing.ts";
  import { openBoard } from "../boards/openBoard.ts";
  import type { ThemePreference } from "../draw-chrome/theme.ts";
  import type { BoardStore, SecretStore } from "../store/types.ts";
  import { setBoardHost } from "./host.ts";
  import { SceneAutosaver, type AutosaveStatus, type FailureKind } from "../autosave/autosaver.ts";
  import { DraftStore, indexedDbBackend } from "../autosave/draftStore.ts";
  import { PictureLedger } from "../autosave/pictures.ts";
  import { SceneMirror } from "../autosave/sceneMirror.ts";
  import { splitPatch } from "../autosave/split.ts";
  import DrawSurface from "../draw-chrome/DrawSurface.svelte";
  import { renamer } from "../draw-chrome/renameTitle.ts";
  import { OnlineCopy } from "../draw-chrome/onlineCopy.ts";
  import { saveLine } from "../draw-chrome/status.ts";
  import { reloadAfresh, siteAnswers, theWindow } from "../host/startAgain.ts";
  import { noteReload, type ReloadGate } from "../reloadGate.ts";
  import { drawingSecret } from "../sharing/secret.ts";
  import { createShareSession } from "../sharing/shareSession.ts";
  import { StoredCopy, classifyShared } from "../sharing/storedCopy.ts";
  import { isUnsent, markUnsent, sharedLine, type SharedLine } from "../sharing/status.ts";
  import { SHARE_WORDS } from "../sharing/words.ts";
  import { formatBytes } from "../recording/recorder.ts";
  import type { LibraryStore } from "../library/libraryStore.ts";
  import type { VoiceEnd } from "../sound/boardVoice.ts";
  import { voicesWeight } from "../sound/voiceHost.ts";
  import { handsOn } from "../thumbnail/handsOn.ts";
  import { browserIdle, idleThumbnail } from "../thumbnail/idleThumbnail.ts";
  import { ThumbnailUploader } from "../thumbnail/thumbnailUploader.ts";
  import { LastVoice } from "./lastVoice.ts";
  import { noteChange } from "./noteChange.ts";
  import { reloadLine } from "./reloadLine.ts";
  import ReloadNotice from "./ReloadNotice.svelte";

  /**
   * One board, opened from `store` and saved back to it: the route `/boards/[slug]` and the
   * library's `mountBoard` (`packages/board`) both render this, so the board exists once.
   * Nothing here reads SvelteKit: what differs between the hosts comes in as props.
   *
   * `slug` is read once: this component is one board's for its whole life (the route's
   * `+layout.svelte` makes a new one for each slug). Followed from the URL, it changed under
   * a save still in flight, and a board's edits were sent to the next one.
   */
  let {
    store,
    secrets = null,
    slug,
    browser = false,
    collaboration = true,
    newTitle,
    title = $bindable("Board"),
    unreadAway = $bindable(0),
    theme: hostTheme,
    themeRoot,
    themeRevision = 0,
    oneInk = false,
    keptInk = [],
    readOnly = false,
    keepsView = false,
    openBoard: openOther,
    galleryHref,
    projectHref,
    aiGuideHref,
    templatePicturesHref,
    gate,
    library = null,
  }: {
    store: BoardStore;
    /** The public build's: where a shared drawing's secret is kept. */
    secrets?: SecretStore | null;
    slug: string;
    /** The public build: boards in this browser, no draft, a live link once shared. */
    browser?: boolean;
    /** Whether the drawing can go live and be shared. Off when the host has no relay. */
    collaboration?: boolean;
    /** The title a board the store does not have yet is shown and created with. */
    newTitle?: string | undefined;
    /** The board's title, once the store has said it. */
    title?: string;
    /** Messages of the chat not read, while its tab is not the one in front; else 0. */
    unreadAway?: number;
    /** The host's theme, followed instead of this browser's stored one. */
    theme?: ThemePreference | undefined;
    /** Carries the `dark` class and the theme tokens; `<html>` when unset. */
    themeRoot?: HTMLElement | undefined;
    /** Raised by the host when its tokens changed under the same theme. */
    themeRevision?: number;
    /** One ink for both themes, stored for a light sheet (`draw-chrome/ink.ts`). */
    oneInk?: boolean;
    /** With `oneInk`: the host's own stored colours the dark theme draws as they are. */
    keptInk?: readonly string[];
    /** Nothing is written to the store: no save, no draft, no picture. */
    readOnly?: boolean;
    /** The view she leaves the board in is kept in this browser. Off in someone else's page. */
    keepsView?: boolean;
    /** Opens another board — a template picked here. Unset, a template is added to this one. */
    openBoard?: ((slug: string) => Promise<void>) | undefined;
    /** Where the main menu's "My drawings" goes; unset hides it. */
    galleryHref?: string | undefined;
    /** The project's own page, a quiet mark in a corner; unset shows none. */
    projectHref?: string | undefined;
    /** Where the AI guide is served, for the prompt the AI dialog hands out; unset names none. */
    aiGuideHref?: string | undefined;
    /** The folder the templates' pictures are served from; unset shows them without. */
    templatePicturesHref?: string | undefined;
    /**
     * Whether this tab is older than the app the site serves now; unset, nobody asks — a
     * board mounted in a host's page has no site of its own to be behind.
     */
    gate?: ReloadGate | undefined;
    /** Where the library is kept; unset, the board has none. */
    library?: LibraryStore | null;
  } = $props();

  // For the chrome deep in the tree that reaches the store itself (`DrawTemplatesModal`).
  setBoardHost({
    get store() {
      return store;
    },
    get openBoard() {
      return openOther;
    },
    get galleryHref() {
      return galleryHref;
    },
    get projectHref() {
      return projectHref;
    },
    get aiGuideHref() {
      return aiGuideHref;
    },
    get templatePicturesHref() {
      return templatePicturesHref;
    },
    get reload() {
      return gate && reloadKept;
    },
  });

  /** The longest Reload waits for the last save, in a tab that is behind the site. */
  const HOLD_MS = 10_000;

  let scene = $state<Scene | undefined>(undefined);
  let status = $state<AutosaveStatus>("idle");
  /** The public build's: the stored drawing could not be read, so it opened empty. */
  let unread = $state(false);
  /**
   * The engine could not load, so there is no board to draw on. The loader keeps the
   * rejection (`engine/src/wasmLoad.ts`), so the engine is not tried again in this page:
   * a reload is the only way to have it, and the page says so rather than waiting for
   * ever.
   */
  let engineFailed = $state(false);
  /**
   * The public build's: the drawing's secret, when it is shared. It arrives with the
   * link, and a share mints one — either way the live link starts on it.
   */
  let roomSecret = $state<Uint8Array | null>(null);
  /** The public build's: the online copy's saver, and its last word. */
  let sharedStatus = $state<AutosaveStatus>("idle");
  /** The public build's: the copy may yet lack the last seconds before the tab closed. */
  let unsent = $state(false);

  /**
   * Latest elements the engine reported, found by id; the autosaver reads this, never
   * the DOM. See `sceneMirror.ts` for why it is changed in place.
   */
  const live = new SceneMirror<DrawElement>();

  const storage = (): Storage | undefined =>
    typeof localStorage === "undefined" ? undefined : localStorage;

  /**
   * The local copy of the board, for when the server cannot be reached. Written a change
   * at a time, off the frame that made it — see `draftStore.ts` for what it replaced. None
   * in the public build: its store is already the local copy (`boards/openBoard.ts`).
   */
  const drafts = untrack(() => browser || readOnly) ? null : new DraftStore(indexedDbBackend());

  /**
   * 413 is the board or the request being too large, 400 a change the server will not
   * take: the same patch would be refused the same way, so neither is retried.
   */
  function classify(error: unknown): FailureKind {
    if (!(error instanceof ApiClientError)) return "retry";
    if (error.status === 413) return "too-large";
    if (error.status === 400 || error.status === 422) return "refused";
    return "retry";
  }

  /**
   * The pictures the server already has. Left off each save: they never change, and
   * moving a photo re-sent the photo — megabytes per move, from everyone in the room.
   */
  const saved = new PictureLedger();

  let engine: DrawEngine | null = null;
  /** Board opened with elements and no stored picture; spent once the engine is ready. */
  let needsThumbnailBackfill = false;
  let previousStatus: AutosaveStatus = "idle";
  /**
   * This tab is older than the site: nothing on the board can be changed any more, and
   * nothing of it is written, until the page is reloaded (`stopEditing`).
   */
  let behind = $state(false);
  /** A show on this page. It edits nothing, so the board goes out of reach at its end. */
  let presenting = $state(false);
  /** The API's word for it: what is left would be refused the same way. */
  let refusedAsOlder = false;
  const outOfReach = $derived(behind && !presenting);
  /** What was done last is being kept, the first try of it: Reload waits (`stopEditing`). */
  let savingLast = $state(false);
  let endingRecording = $state(false);
  /** Words typed for a scene somebody else had, when the tab stopped: on no scene. */
  let wordsLost = $state(false);
  /** The voice that was being recorded for a scene, and whether the save has it. */
  let voiceEnd = $state.raw<(VoiceEnd & { onBoard: boolean }) | null>(null);
  /** That voice is still on its way: the one change taken from a tab that has stopped. */
  let lastVoice: LastVoice | null = null;
  const voiceLeftOut = $derived(
    voiceEnd !== null && (!voiceEnd.onBoard || status === "refused" || status === "too-large"),
  );
  const voiceKept = $derived(voiceLeftOut && voiceEnd !== null && voiceEnd.kept && voiceEnd.first);
  let surface = $state.raw<DrawSurface | null>(null);
  /** Torn down: a load still under way must not seed a page that is gone. */
  let destroyed = false;

  /** Whether the board is being shown, recorded or exported: `DrawSurface` says. */
  let surfaceBusy = false;

  // Not state: nothing on the page is drawn from it, and it is told at every pointer move.
  const hands = handsOn(() => performance.now());
  $effect(() => {
    // Captured: what the canvas or a panel keeps to itself is the person's doing too.
    const listening = { capture: true, passive: true };
    const signs = ["pointerdown", "pointermove", "pointerup", "wheel", "keydown"] as const;
    for (const sign of signs) window.addEventListener(sign, hands.touched, listening);
    return () => {
      for (const sign of signs) window.removeEventListener(sign, hands.touched, listening);
    };
  });

  /** No time for the gallery's picture. A hidden tab has no hands on it. */
  const busyForPicture = (): boolean => surfaceBusy || (!document.hidden && hands.on());

  let picturesAsked = 0;
  /**
   * The gallery's picture. In idle time and a step at a time, and never while a show, a
   * recording or an export runs, nor under the person's hands (`idleThumbnail.ts`): made in
   * one call it stopped a heavy board for seconds, three seconds after it opened. `urgent` —
   * the tab is being hidden — makes it at once, and only if every picture on the board is
   * already decoded: a thumbnail with a picture's faint box in it is worse than the one
   * before. One that is asked for ends the one before it, which may still be waiting.
   */
  function renderThumbnail(urgent: boolean): Promise<Blob | null> {
    const from = engine;
    const asked = ++picturesAsked;
    if (from === null) return Promise.resolve(null);
    if (urgent) return from.picturesReady() ? from.exportThumbnail() : Promise.resolve(null);
    return idleThumbnail({
      step: (budgetMs) => from.thumbnailStep(budgetMs),
      busy: busyForPicture,
      idle: browserIdle(window),
      later: (ms, work) => void setTimeout(work, ms),
      abandoned: () => destroyed || engine !== from || asked !== picturesAsked,
    });
  }

  const rename = renamer({
    show: (next) => (title = next),
    write: async (next) => store.rename?.(slug, next),
  });

  const thumbnails = new ThumbnailUploader({
    render: renderThumbnail,
    upload: (blob) => store.putThumbnail(slug, blob),
    now: () => Date.now(),
    busy: busyForPicture,
  });

  const saver = new SceneAutosaver<DrawElement>({
    readScene: () => live.elements,
    lookup: live.lookup,
    send: async (patch) => {
      // Deliberately NOT caught. The autosaver needs the rejection: it is what leaves
      // the patch unacknowledged and arms the retry. Swallowing it here made the
      // tracker treat never-sent elements as saved — so they were never resent — and
      // let the "idle" that follows a successful send overwrite the error status,
      // leaving the header reading "Saved" for a board the server had never received.
      //
      // In parts, pictures last and alone, so one the server refuses holds back only
      // itself. See `splitPatch`.
      try {
        for (const part of splitPatch({ ...patch, elements: saved.strip(patch.elements) })) {
          await store.patchElements(slug, part);
        }
      } catch (error) {
        // The board was saved by a newer build since: this tab is the one that is behind.
        if (error instanceof ApiClientError && error.code === "older_app") {
          refusedAsOlder = true;
          gate?.close();
        }
        throw error;
      }
      saved.note(patch.elements);
    },
    onStatus: (next) => {
      thumbnails.onStatus(previousStatus, next);
      previousStatus = next;
      status = next;
      if (next === "idle" && !browser) surface?.copySaved();
    },
    classify,
  });

  /**
   * The public build's: the drawing's online copy, and the saver that writes this page's
   * own edits to it. Null until the drawing is shared: a drawing without a secret has no
   * copy, and no live link.
   */
  let copy: StoredCopy<DrawElement> | null = null;
  let online = $state<OnlineCopy<DrawElement> | null>(null);

  /** The copy for `secret`, and the saver that writes it. */
  function copyFor(secret: Uint8Array) {
    const stored = new StoredCopy<DrawElement>({ slug, secret });
    const saves = new OnlineCopy<DrawElement>({
      slug,
      copy: stored,
      readScene: () => live.elements,
      lookup: live.lookup,
      storage: storage() ?? null,
      onStatus: (next) => {
        sharedStatus = next;
        unsent = isUnsent(storage() ?? null, slug);
        if (next === "idle") surface?.copySaved();
      },
    });
    return { stored, saves };
  }

  /** The drawing has this copy: edits are saved to it, and the header speaks of it. */
  function useCopy({ stored, saves }: ReturnType<typeof copyFor>): void {
    copy = stored;
    online = saves;
  }

  /** A first copy is being written, and whether she drew meanwhile. */
  let firstCopy: { drawnMeanwhile: boolean } | null = null;

  /**
   * Writes the first copy, and only then has the drawing take it for its own. Taken before,
   * a drawing the store refused for its size read "Shared copy saved" for good — an idle
   * saver of a copy that was never there — with no link and nothing online.
   */
  async function writeFirstCopy(secret: Uint8Array): Promise<void> {
    const first = copyFor(secret);
    const writing = (firstCopy = { drawnMeanwhile: false });
    try {
      await first.saves.writeFirstCopy();
    } catch (error) {
      first.saves.dispose();
      if (classifyShared(error) !== "too-large") throw error;
      const voices = voicesWeight(engine?.sceneVoices() ?? []);
      throw new Error(
        SHARE_WORDS.tooLarge(
          `${MAX_DRAWING_BYTES / 2 ** 20} MB`,
          voices > 0 ? formatBytes(voices) : null,
        ),
        { cause: error },
      );
    } finally {
      if (firstCopy === writing) firstCopy = null;
    }
    useCopy(first);
    // The copy is the drawing as it was when the write began.
    if (writing.drawnMeanwhile) first.saves.noteEverything(true);
  }

  /**
   * "Share live": mint the secret, write the first copy, keep the secret, go live, and
   * put the link in the address bar — in that order, and only that order
   * (`sharing/shareSession.ts`).
   *
   * The session is kept across attempts: a first write can land with its answer lost,
   * and a new secret's token would then be refused for good.
   */
  let sharing: ReturnType<typeof createShareSession> | null = null;

  async function shareLive(): Promise<string> {
    sharing ??= createShareSession({
      slug,
      origin: window.location.origin,
      writeFirstCopy,
      keepSecret: async (secret) => {
        await secrets?.keepSecret(slug, secret);
      },
      goLive: (secret) => {
        roomSecret = secret;
      },
      replaceState: (url) => {
        history.replaceState(null, "", url);
      },
    });
    return sharing.start();
  }

  /**
   * Someone joined the room: the online copy is written with what this page had, and the
   * newcomer is told to read it. A live sync brings no more than one frame carries, so
   * this is how a newcomer sees all of a drawing bigger than that.
   */
  async function onPeerJoined(): Promise<void> {
    await online?.saveForNewcomer();
  }

  /**
   * Big bytes were held back from the room — a picture or a scene's voice no frame of the
   * live link carries (`realtime/liveBroadcast.ts` › `FRAME_BLOB_CHARS`): the stored copy
   * takes them now, and the room is told to read it once this resolves. The server in the
   * Docker build, the online copy in the public one. Rejects when the save did not land,
   * so nobody is told to read a copy that lacks them (`realtime/heldBack.ts`).
   */
  async function onStoreNow(): Promise<void> {
    if (browser) {
      if (!online) throw new Error("this drawing has no online copy");
      await online.saveNow();
      if (sharedStatus !== "idle") throw new Error(`the online copy is ${sharedStatus}`);
      return;
    }
    await saver.flush();
    if (status !== "idle") throw new Error(`the save is ${status}`);
  }

  /**
   * Whether the stored copy has all that was done here. An edit is noted with its saver before
   * the live link is handed it, so an idle one has nothing of ours left to save.
   */
  const isStored = (): boolean =>
    browser ? online !== null && sharedStatus === "idle" : status === "idle";

  /** What the header says about the online copy, or nothing when there is none. */
  const shared = $derived<SharedLine | null>(
    online ? sharedLine(sharedStatus, { unread, unsent }) : null,
  );

  /**
   * The tab is behind the site. An older build drops the fields it does not know from every
   * element it opens, so from here nothing it holds may be written, nor changed: a change
   * that can never be saved is worse than none.
   *
   * What was done before it knew goes out first — the text being typed included — and each
   * place judges it: the API refuses it if a newer build has saved the board since, and a
   * newer build in the room does not take it. This browser's own store cannot refuse; what
   * it could be given there is at most what was done between coming back to the tab and the
   * site's answer.
   *
   * It goes on being tried until it lands or is refused: nothing else holds it, and a
   * release is just when the API restarts. Reload waits for the first try alone, and not
   * past `HOLD_MS`: a request hung on a dead network must not hold the one way on.
   *
   * A voice being recorded for a scene is ended first, and is part of that last save.
   */
  function stopEditing(): void {
    if (behind) return;
    wordsLost = surface?.stopEditing() ?? false;
    behind = true;
    thumbnails.dispose();
    const voice = surface?.finishVoice() ?? null;
    if (voice === null) {
      saveLast();
      return;
    }
    savingLast = true;
    lastVoice = new LastVoice();
    // What was done before it does not wait for it.
    if (!refusedAsOlder) void saver.flush();
    void voice.then((end) => {
      lastVoice = null;
      const onBoard = live.lookup(end.frameId)?.scene?.voice?.id === end.id;
      voiceEnd = { ...end, onBoard };
      saveLast();
    });
  }

  function saveLast(): void {
    // The online copy is not tried again: this browser has what it lacks, marked unsent.
    // Its one try is waited for, because a tab that has stopped sends nothing as it goes.
    const copied = online?.saveNow();
    online?.dispose();
    if (refusedAsOlder) {
      saver.dispose();
      savingLast = false;
    } else {
      savingLast = true;
      const hung = new Promise<void>((resolve) => setTimeout(resolve, HOLD_MS));
      void Promise.race([Promise.all([saver.finish(), copied]), hung]).finally(
        () => (savingLast = false),
      );
    }
    void drafts?.flush();
  }

  /** The gate's word that this tab is older, which a Reload pressed on the board is not. */
  let older = $state(false);

  onMount(() =>
    gate?.onBehind(() => {
      older = true;
      stopEditing();
    }),
  );

  /** Reload was pressed over the board, where a part of the app did not load. */
  let leaving = $state(false);
  let left = false;

  /**
   * That Reload: the tab stops as one that is behind the site does, so that nothing is drawn
   * after the last save, and the page is loaded again once that is kept, however many tries
   * it takes. What cannot be kept is said by the notice, and Reload is then hers to press on
   * it. With the site gone there would be no page to come back to, and the board goes on.
   *
   * The gate asks at the same time: a file that is gone is often the first sign of a release,
   * and a tab that is behind says that, and remembers that Reload was pressed on it.
   */
  async function reloadKept(): Promise<boolean> {
    // She may have left the board while the site was asked.
    const [answers] = await Promise.all([siteAnswers(theWindow()), gate?.check()]);
    if (!answers || destroyed) return false;
    leaving = true;
    stopEditing();
    return true;
  }

  // Its Stop is out of reach with the rest, and a reload would lose the take.
  $effect(() => {
    if (!outOfReach || !surface) return;
    endingRecording = true;
    void surface.endRecording().finally(() => (endingRecording = false));
  });

  const keeping = $derived(savingLast || endingRecording);
  const lost = $derived(wordsLost || (voiceLeftOut && !voiceKept));

  // After the effect above: a recording it has just begun to end is waited for.
  $effect(() => {
    if (!leaving || left || !outOfReach || voiceKept) return;
    const unkeptRecording = surface?.hasUnkeptRecording() ?? false;
    if (keeping || reloadLine({ status, keeping, unkeptRecording, lost }) !== null) return;
    left = true;
    if (older) noteReload();
    reloadAfresh();
  });

  onMount(() => {
    // What `/` reopens in the public build (`boards/lastDrawing.ts`). The Docker build's `/`
    // is the gallery.
    if (browser) rememberLastDrawing(storage(), slug);

    void (async () => {
      // The public build's: the drawing's secret, from the link or from this browser's
      // store. A link's secret is adopted, and kept, only by a drawing that has none.
      const secret =
        browser && secrets ? await drawingSecret(secrets, slug, window.location.hash) : null;
      if (secret) {
        roomSecret = secret;
        useCopy(copyFor(secret));
      }
      // The engine and the board, fetched together: the board is presented when both
      // are here. Until the engine is up the canvas cannot answer a draw — a drag on it
      // draws nothing, and a peer's patch has nowhere to go — so a page that shows the
      // board anyway is a board that looks alive and is not. The two waits overlap, so
      // the slower of them is all it costs.
      const [opened, engineUp] = await Promise.all([
        openBoard({
          slug,
          browser,
          store,
          drafts,
          storage: storage(),
          stored: copy,
          now: () => Date.now(),
          nonce: () => Math.floor(Math.random() * 0x7fffffff),
          newTitle,
        }),
        // The engine's loader keeps a rejection, so the engine is not tried again in
        // this page: the failure is the page's to report, not the loader's to retry.
        loadDrawEngine().then(
          () => true,
          () => false,
        ),
      ]);
      // Left before its board opened: the saver is disposed and nothing of it is on screen.
      if (destroyed) return;
      if (!engineUp) {
        // The engine could not load: there is no board to draw on, and a reload is the
        // only way to have one. Said here, in place of the board.
        engineFailed = true;
        return;
      }
      const { loaded, elements, resave } = opened;
      title = opened.title;
      needsThumbnailBackfill = opened.needsThumbnailBackfill;
      unread = opened.failure !== null;

      // The tracker starts from what the store has, so what was repaired outranks it and
      // goes out whole — and what was dropped, an id that vanished, as its tombstone.
      saver.tracker.reset(loaded);
      saved.reset(loaded);
      live.replace(elements);
      // The online copy holds what it holds: the saver must not send it again.
      online?.resetKnown(opened.copied ?? loaded);
      // `opened.tombstones` (empty when nothing was migrated) rides along on `scene`,
      // not on `live`: DrawSurface reads `scene.toArray()` twice, once to seed
      // `engine.setScene()` and once to seed `liveBroadcast.reset()` — the one place
      // that reaches both the engine's own merge and the live link. Without the
      // tombstones here, neither ever learns the shadow and date were deleted, so a
      // peer tab still holding the legacy group answers this page's `join` with them
      // at their old stamp and they are adopted back in (`liveBroadcast.ts` ›
      // missing/adoptRemote); the engine, never having heard of the id at all, takes
      // it unconditionally (`apply_remote_patch_step`, `self.scene.get(id) == None`).
      // Loaded here as deleted elements instead, both refuse it on stamp alone.
      scene = new Scene([...elements, ...opened.tombstones]);
      // Read-only: what the store has is what it keeps, repaired or not.
      if (readOnly) return;
      if (resave.length > 0) {
        saver.tracker.noteChanged(resave);
        saver.notify();
      }
      // The drawing was opened from the online copy: this browser holds none of it, so
      // the saver writes it here, whole — the next visit finds the whole drawing and
      // not only what changed since.
      if (opened.copied) {
        saver.tracker.noteEverything();
        saver.notify();
      }
    })();

    const flushOnHide = (): void => {
      if (document.visibilityState === "hidden") flushPending();
    };
    document.addEventListener("visibilitychange", flushOnHide);

    return () => {
      document.removeEventListener("visibilitychange", flushOnHide);
    };
  });

  /** Sends everything still waiting: the diff, the local draft and the gallery picture. */
  export function flushPending(): void {
    if (behind) {
      // It went as the tab stopped, or is still being tried: once more, on the way out.
      // What of it the online copy may not have got is said to the next tab, which reads
      // it here.
      if (!refusedAsOlder) void saver.flush();
      if (online && sharedStatus !== "idle") markUnsent(storage() ?? null, slug);
      return;
    }
    void saver.flush();
    void drafts?.flush();
    void thumbnails.flushNow();
    // The online copy goes out too, and only a body of 64 KB or less rides the
    // keepalive request: the rest may not, and the mark says so.
    if (online) {
      void online.leave().then(() => {
        unsent = isUnsent(storage() ?? null, slug);
      });
    }
  }

  /**
   * For a host that leaves the board without unmounting it first — the route's
   * `beforeNavigate` (`holdForSave.ts`): the save status, and the save itself.
   */
  export function saveStatus(): AutosaveStatus {
    return status;
  }

  export function flush(): Promise<void> {
    return saver.flush();
  }

  /**
   * The board as the server has it, deletions included — for catching up after a drop.
   *
   * The public build has no server: the online copy is what the drawing is, and it is
   * read instead.
   */
  async function fetchLatest(): Promise<DrawElement[]> {
    if (browser) {
      const stored = await copy?.read();
      return stored?.elements ?? [];
    }
    const board = await store.get(slug, { tombstones: true });
    const elements = elementsFromJson(JSON.stringify(board.scene)) ?? [];
    // The server has these, big bytes and all: a picture or a voice that reached this
    // page from it is not saved back to it (`saved.strip`). Without this, every person
    // in a room sent the server the megabytes it had just given them.
    saved.note(elements);
    return elements;
  }

  onDestroy(() => {
    destroyed = true;
    saver.dispose();
    online?.dispose();
    thumbnails.dispose();
  });

  function onReady(next: DrawEngine): void {
    engine = next;
    if (readOnly) next.setTool("hand");
    if (!needsThumbnailBackfill || readOnly) return;
    needsThumbnailBackfill = false;
    thumbnails.backfill();
  }

  /**
   * Applies what the engine reports, which is usually only what changed.
   *
   * `origin` says whose change it is: this page's own, or one that arrived from a peer.
   * The local copy holds both — it is this browser's drawing — but the online copy is
   * written by each person for their own changes, so a peer's is left to them.
   *
   * The engine used to hand over the entire scene as JSON on every mutation. At 20k
   * elements that was ~9.8MB and ~60ms per shape drawn — the cost of drawing one
   * rectangle grew with the size of the board. It now sends a delta for the common
   * path and the full scene only for the structural changes a delta cannot describe
   * (a hard delete, an undo). A delta that moved the stack — a z-order command, or a shape
   * that joined a frame and goes directly below it — carries the order of every id.
   * What each saver is told of it: `noteChange.ts`.
   */
  function onSceneChange(json: string, origin: "local" | "remote"): void {
    if (readOnly || (behind && lastVoice === null)) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      return;
    }
    if (!behind) thumbnails.noteChanged();
    else if (!lastVoice?.takes(isDelta(parsed) ? parsed : null, origin)) return;
    if (firstCopy && origin === "local") firstCopy.drawnMeanwhile = true;

    if (isDelta(parsed)) {
      const appended = live.apply(parsed);
      noteChange(parsed, origin, saver.tracker, online);
      if (parsed.order) {
        drafts?.record(slug, parsed.updated, parsed.removed, {
          order: live.elements.map((element) => element.id),
        });
      } else {
        // Nothing moved in the stack: all the delta did was put new elements on top.
        drafts?.record(slug, parsed.updated, parsed.removed, { appended });
      }
    } else {
      const elements = elementsFromJson(json);
      if (elements === null) return;
      // A whole scene — an undo, a peer's reorder. Only what it actually changed goes to the
      // draft: undo on a big board would otherwise rewrite every element.
      const whole = live.replace(
        elements,
        (before, after) =>
          before.version === after.version && before.versionNonce === after.versionNonce,
      );
      noteChange(whole, origin, saver.tracker, online);
      drafts?.record(slug, whole.changed, whole.removed, {
        order: live.elements.map((element) => element.id),
      });
    }

    saver.notify();
  }

  interface SceneDelta {
    type: "osidraw-delta";
    updated: DrawElement[];
    removed: string[];
    order?: string[];
  }

  const isDelta = (value: unknown): value is SceneDelta =>
    typeof value === "object" &&
    value !== null &&
    (value as { type?: unknown }).type === "osidraw-delta";
</script>

<div class="board">
  <!-- `inert`: seen, and out of reach of the pointer, the keys and the focus alike. -->
  <div class="surface" inert={outOfReach}>
    {#if scene !== undefined}
      <DrawSurface
        bind:this={surface}
        bind:presenting
        stopped={outOfReach}
        onNewerPeer={gate && (() => gate.hear())}
        {scene}
        {title}
        onRename={store.rename && !readOnly ? (next) => rename(next, title) : undefined}
        {slug}
        status={saveLine(status, unread)}
        {onSceneChange}
        {onReady}
        {keepsView}
        onBusy={(busy) => (surfaceBusy = busy)}
        onUnreadAway={(unread) => (unreadAway = unread)}
        {fetchLatest}
        {browser}
        {collaboration}
        theme={hostTheme}
        {themeRoot}
        {themeRevision}
        {oneInk}
        {keptInk}
        {roomSecret}
        onShareLive={shareLive}
        {onPeerJoined}
        {onStoreNow}
        {isStored}
        {shared}
        {library}
        ariaLabel="Board canvas"
      />
    {:else if engineFailed}
      <div class="loading-state engine-failed">
        <p role="alert">The drawing engine could not load.</p>
        <button type="button" onclick={() => location.reload()}>Reload</button>
      </div>
    {:else}
      <div class="loading-state">
        <p>Loading board…</p>
      </div>
    {/if}
  </div>
  {#if outOfReach}
    <ReloadNotice
      {status}
      leaving={leaving && !older}
      {keeping}
      unkeptRecording={surface?.hasUnkeptRecording() ?? false}
      {lost}
      {voiceKept}
      onDownloadRecording={() => surface?.downloadUnkeptRecording()}
    />
  {/if}
</div>

<style>
  .board {
    display: flex;
    flex-direction: column;
    height: 100%;
    width: 100%;
    /* As the chrome in it (`draw-chrome.css`): nothing round the canvas is ever rolled. */
    overflow: hidden;
    overflow: clip;
    position: relative;
    background: var(--bg);
  }

  .surface {
    flex: 1 1 auto;
    height: 100%;
    width: 100%;
    position: relative;
  }

  .loading-state {
    display: grid;
    place-items: center;
    height: 100%;
    color: var(--muted);
    font-size: 14px;
  }

  /* The engine could not load: the board is not there, and the page says so. */
  .loading-state.engine-failed {
    gap: 0.75rem;
    color: var(--ink);
  }
</style>
