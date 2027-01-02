import {
  expect,
  type FileChooser,
  type Locator,
  type Page,
  type WebSocketRoute,
} from "@playwright/test";

// The pixel probes live in `probes.ts` so `tools/editor-inspector` can import them
// without dragging in the test runner. Re-exported here because every spec already
// reaches for them through `board.ts`.
export { canvasInk, chromaInk, inkArea, inkCentroidX, pixelColor, regionInk } from "./probes.ts";

/**
 * Opening a board in a browser, with nothing behind it.
 *
 * Every `/v1/**` call is stubbed here rather than served, so these specs need no API and
 * no Mongo. That is not only about speed: a suite that talks to a database fails for
 * reasons that belong to the database, and then nobody believes it. The board route
 * already falls back to an empty scene when the fetch fails, so the stubs only make the
 * failure instant and identical every run.
 */

/** The camera the engine holds, as the dev-only handle reports it. */
export interface Camera {
  x: number;
  y: number;
  scale: number;
}

declare global {
  interface Window {
    /** Set by `DrawSurface` under `import.meta.env.DEV`; absent from a production build. */
    __drawEngine?: {
      readonly camera: Camera;
      /** Where an eased move is taking the camera; the camera itself when none runs. */
      readonly cameraTarget: Camera;
      screenToWorld(sx: number, sy: number): { x: number; y: number };
      zoomAt(sx: number, sy: number, factor: number): void;
      /** Moves the view by screen pixels, the scale held. */
      panBy(dx: number, dy: number): void;
      exportJson(): string;
      /** Every frame as a scene, in milliseconds — `docs/reference/playback.md`. */
      scenePlan(): Array<{ frameId: string; drawMs: number; holdMs: number; transition: string }>;
      /** A scene as an SVG that draws itself — `docs/reference/export.md`. */
      exportSceneSvg(frameId: string, options: object): string;
      setTool(tool: string): void;
      undo(): void;
      getTool(): string;
      getSelection(): string[];
      getGrid(): { enabled: boolean; size: number; step: number; snap: boolean };
      setGrid(grid: { enabled?: boolean }): void;
      getObjectsSnap(): boolean;
      dynamicSize(): boolean;
      applyRemotePatch(json: string): boolean;
      /** Restyles the selection, as the style panel does. */
      applyStyle(patch: Record<string, unknown>): void;
      /** What the next shape drawn will look like. */
      getNextStyle(): { strokeColor: string; backgroundColor: string };
      /** The eraser's size: a diameter in screen pixels. */
      eraserSize(): number;
      /** What a sweep of the eraser does: `object` or `cut`. */
      eraserMode(): string;
      debugSnapshot(): {
        interaction: {
          markedForErasure: string[];
          eraserSize: number;
          eraserMode: string;
          /** What the cut in progress has left of each element it touched. */
          cutPreview: Array<{ id: string; pieces: number; points: number }>;
          /** How many times the sweep in progress could not carve an area. */
          carvesRefused: number;
          /** The eraser's ring as painted, `[x, y, radius]` in screen pixels, or null. */
          eraserRing: [number, number, number] | null;
        };
        rendering: { redraws: number; scrolls: number; dirty: boolean };
      };
      /** Replaces the whole scene — used to place geometry too small to draw by hand. */
      loadScene(json: string): boolean;
      groupSelection(): void;
      /** Places an embed as the dialog does; the new element's id, or null if refused. */
      insertEmbed(url: string, x: number, y: number): string | null;
      /** Places a picture as the image dialog does, in screen pixels. */
      insertImage(
        dataUrl: string,
        naturalWidth: number,
        naturalHeight: number,
        screenX: number,
        screenY: number,
      ): string | null;
      /** Places a default-sized shape as the palette's "Add rectangle" does. */
      insertDefaultShape(
        kind: "rectangle" | "diamond" | "ellipse",
        screenX: number,
        screenY: number,
      ): string | null;
      selectAll(): void;
      /** Selects by id, as a press does. */
      select(ids: string[]): void;
      /** The embeds on screen and where their frames go, as JSON. */
      embedFramesJson(): string;
      /** The selection, serialised as this scene's own clipboard JSON — Ctrl+C's write. */
      copySelection(): string | null;
      /**
       * Rasterises the whole scene, exactly as the Export dialog's PNG button does. The
       * camera is not consulted: the export is framed by the scene's own bounds.
       */
      exportPng(options?: { scale?: number; transparent?: boolean }): Promise<Blob | null>;
      /** The vector export, as the Export dialog's SVG button produces it. */
      exportSvg(options?: { selectionOnly?: boolean }): string | null;
      /**
       * Opens a saved picture, and says whether it did — 4.4's round trip.
       *
       * Typed here rather than only on `DrawEngine` because this is the surface a spec
       * drives, and a global that does not name a method is a spec that will not compile the
       * day someone reads the type and believes it. The `refused` values are the engine's
       * three, spelled out rather than `string`, so a spec cannot assert against a name the
       * engine never returns.
       */
      restoreFromImage(bytes: Uint8Array): {
        restored?: true;
        refused?: "malformed" | "not-ours" | "unreadable";
      };
      /** Empties the board: no undo step, no autosave — a fuzzer's reset between cases. */
      clear(): void;
      /** Places a scene document's elements as the Mermaid dialog's Insert does. */
      insertJson(json: string, at?: { x: number; y: number }): boolean;
      zoomToFitSelection(): void;
      /** Fits the whole drawing in the view, as the zoom bar's button does. */
      zoomToFit(): void;
      /**
       * Shows a scene `tMs` after it began, `showMs` after the show did; with no `showMs`
       * the scene's clock runs the loops too (`docs/reference/motion.md` › "Two clocks").
       */
      setPlayback(frameId: string, tMs: number, showMs?: number): void;
      /** Ends the show: the board is as it is drawn again. */
      clearPlayback(): void;
      /** The pictures a scene draws in that have no line plan yet, by id. */
      picturesWantingPlan(): string[];
      /** Sets what the whole film is seen drawn with, as the panel's row does. */
      setDrawsWith(pen: "pen" | "right" | "left" | null): void;
      /** Sets how the selection enters, as the panel's "How it appears" rows do. */
      setEntrance(patch: { kind?: string; order?: string }): void;
      /**
       * What the panel reads of the selection. Of it, here: a selected scene's rhythm as
       * the engine has it — how many pictures a step lasts, 0 for a smooth scene, and what
       * that comes to in milliseconds at the rate the scene is shown at.
       */
      selectionStyle(): {
        scene: {
          step: number | null;
          stepMs: number | null;
          enter: string | null;
          pen: string | null;
        } | null;
      };
      clearSelection(): void;
      deleteSelection(): void;
      /** Whether Tab has anything to switch in the current selection. */
      canConvertSelection(): boolean;
      setReducedMotion(on: boolean): void;
      /** Brings a scene, or for null the selection, to where no chrome covers it. */
      showInRoom(id: string | null): number;
      /** The scene that fills the view, by its frame's id. */
      sceneInView(): string | null;
      /** Flies to a scene's frame. */
      zoomToFitScene(id: string): void;
      /** Goes near enough to a scene to write on its card. */
      zoomToWriteOn(id: string, width: number, height: number): boolean;
      setFontFamily(id: number): void;
      /** Where every scene's frame is painted now, in pixels of the canvas, in the film's order. */
      putScenesInFilm(ids: string[], film: string | null): number;
      renameFilm(from: string | null, to: string | null): number;
      sceneBoxes(): {
        film?: string;
        id: string;
        name: string;
        step: number;
        layer: number;
        x: number;
        y: number;
        width: number;
        height: number;
        nameWidth: number;
        visible: boolean;
        radius: number;
        sheet: { x: number; y: number; width: number; height: number };
        /** None of its sheet is off the window or under the chrome. */
        clear: boolean;
      }[];
    };
    /** The Mermaid dialog's converter, set beside `__drawEngine`. */
    __mermaidToElements?: (definition: string) => Promise<Record<string, unknown>[]>;
  }
}

/** As much of an element as these specs look at. */
export interface SceneElement {
  film?: string;
  id: string;
  type: string;
  isDeleted?: boolean;
  strokeColor?: string;
  backgroundColor?: string;
  fillStyle?: string;
  strokeWidth?: number;
  sizeScale?: number;
  roughness?: number;
  opacity?: number;
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  /** The groups it is in, innermost first. The array *is* the nesting. */
  groupIds?: string[];
  /** Absent reads as false. */
  locked?: boolean;
  frameId?: string | null;
  /** Point-based kinds only — a line, an arrow or a freehand stroke. */
  points?: [number, number][];
  /**
   * A freehand stroke only: how hard the pen pressed at each point, 0 to 1, one for each
   * point. Present, the stroke is as wide at each point as it was pressed and has round
   * ends; absent, its width is worked out from the speed of the hand.
   */
  pressures?: number[];
  /** `true`: the pressures are not read. Absent reads as false. */
  simulatePressure?: boolean;
  /** Whether a freehand stroke is one width or varies. Absent on every stroke of before. */
  strokeOptions?: { variability: "constant" | "variable" };
  /** A line closed on its first point, painted filled: absent reads as false. */
  polygon?: boolean;
  /** An arrow routed square between the shapes it binds: absent reads as false. */
  elbowed?: boolean;
  text?: string;
  /** A text's size, stored already multiplied by `sizeScale`. */
  fontSize?: number;
  /** What was typed, before wrapping put line breaks in `text`. */
  originalText?: string;
  /** Absent means nothing chose one, which the engine resolves from the element's role. */
  textAlign?: "left" | "center" | "right";
  verticalAlign?: "top" | "middle" | "bottom";
  containerId?: string | null;
  boundTextId?: string | null;
  /** A frame's label — absent means the generic default (`getFrameLikeTitle`). */
  name?: string | null;
  /** A frame's place on the presentation path; absent on a frame nobody placed. */
  pathStep?: number;
  /**
   * How it enters. `from`: the side a thing Uncovered (`wipe`) is uncovered from. `order`: the order a
   * picture is drawn in along its plan.
   */
  enter?: { kind?: string; speed?: string; with?: boolean; from?: string; order?: string };
  /** A picture's line plan, packed by the engine: what Draw uncovers it along. */
  drawPlan?: string;
  /** That it does not stay to the end: gone `stay` ms after it has arrived. */
  leave?: { kind: string; stay?: number };
  /** How it keeps moving once it has arrived; absent on what nobody set moving. */
  motion?: {
    kind: string;
    speed?: string;
    amount?: string;
    together?: boolean;
    /** A share of the motion's cycle it starts at, 0 to 1; absent is 0. */
    offset?: number;
    /** A swing or a flap turns its line as one piece and does not bend it. */
    stiff?: boolean;
    /** It moves only while the thing is going somewhere. */
    going?: boolean;
  }[];
  /** The point it turns about, in its own coordinates, and the id of what it is pinned to. */
  joint?: { x: number; y: number; to?: string; loose?: number };
  /** What it does once, at a time (ms) after it has arrived. */
  acts?: {
    at: number;
    over?: number;
    turn?: number;
    dx?: number;
    dy?: number;
    scale?: number;
    seen?: boolean;
    ease?: string;
  }[];
  /** Milliseconds after which its acts start over. */
  actsEvery?: number;
  /** What a stroke cut at a joint keeps of the stroke it was: the samples past each cut end. */
  cut?: {
    before?: [number, number][];
    after?: [number, number][];
    /** How hard the pen pressed at each sample past a cut, for a stroke that has pressures. */
    beforePressures?: number[];
    afterPressures?: number[];
  };
  /**
   * A frame's timing as a scene. `step`: its rhythm, pictures of the video to a step;
   * `enter`: how everything in it enters that does not say how itself.
   */
  scene?: {
    hold?: number;
    transition?: string;
    instant?: boolean;
    after?: string;
    step?: number;
    enter?: string;
    /** A scripted scene's sentence, and its length from that sentence's words, in ms. */
    note?: string;
    target?: number;
    /** The small part of its voice: which take, how long, how loud every 20 ms. */
    voice?: { id: string; ms: number; env?: string; gain?: number; from?: number; to?: number };
    /** What the whole film is seen drawn with: "pen", "right" or "left". */
    pen?: string;
  };
  /** A frame's voice as a scene, the bytes: a `data:audio/…` URL. */
  sound?: string;
  /** Arrows only: the shape each end is attached to. */
  startBinding?: string | null;
  endBinding?: string | null;
  /** Arrows only: the head at the end. Absent reads as "unset, fall back to the type". */
  endArrowhead?: string | null;
  /** Rectangles: an explicit corner radius from the in-place handle. */
  cornerRadius?: number;
  /**
   * A label's: how far along its arrow's drawn path it sits, as a fraction of that path's
   * length. Absent means the middle, which is where a label nobody dragged is drawn.
   */
  labelPosition?: number;
  roundness?: number | null;
  /** The reconciliation stamp: every saved edit moves it. */
  version?: number;
}

/** Every `PATCH /v1/**` body the page has sent, in order, per page. */
const patches = new WeakMap<Page, SceneElement[][]>();

/** The PNG bodies the page PUT to `/thumbnail`, oldest first. Not JSON, so kept apart from `patches`. */
const thumbnails = new WeakMap<Page, Buffer[]>();

export interface Board {
  page: Page;
  canvas: Locator;
  /** The canvas's position on screen, for aiming the mouse at a point on the board. */
  box: { x: number; y: number; width: number; height: number };
}

/**
 * A region of the canvas with none of the chrome floating over it.
 *
 * The toolbar, the inspector and the zoom bar are absolutely positioned *on top of* the
 * canvas rather than beside it, so a gesture that starts under one of them is swallowed
 * by a panel and never reaches the engine — with no error, no console warning and an
 * empty scene at the end. Anything that draws starts inside this. Canvas-relative, at the
 * 1280×800 viewport the config pins.
 */
export const OPEN_CANVAS = { left: 440, top: 170, right: 1160, bottom: 650 } as const;

/**
 * Speaks the engine/realtime handshake so the page reaches `connected` instead of
 * reconnecting forever. Specs that care about the wire pass their own handler.
 */
export function stubRealtimeHandshake(socket: WebSocketRoute): void {
  socket.onMessage((raw) => {
    let msg: { type?: string; sub_id?: string };
    try {
      msg = JSON.parse(typeof raw === "string" ? raw : raw.toString()) as {
        type?: string;
        sub_id?: string;
      };
    } catch {
      return;
    }
    if (msg.type === "AUTH") {
      socket.send(
        JSON.stringify({
          type: "AUTH_OK",
          conn_id: "e2e",
          server_time: new Date().toISOString(),
        }),
      );
      return;
    }
    if (msg.type === "SUBSCRIBE") {
      socket.send(
        JSON.stringify({
          type: "SUBSCRIBED",
          sub_id: msg.sub_id ?? "live",
          seq: 0,
        }),
      );
    }
  });
}

/**
 * A relay standing in for engine/realtime: AUTH/SUBSCRIBE, every PUBLISH becomes an
 * EVENT for every other page, PING is answered, and each socket is named on AUTH_OK and
 * announced as `gone` when it closes. Pass `join` as `openBoard`'s `live` handler on
 * each page.
 *
 * `frames` holds the sealed (or plaintext) collab payloads that were relayed — none of
 * the handshake or control words. `hold` stops relaying what a socket publishes, by the
 * name it was given — "1" is the first page to join — which is how a spec keeps a
 * message crossing the room for as long as it needs: the two sides of a race that is
 * otherwise a few milliseconds wide. Its handshake and pings are still answered.
 *
 * A publish over the payload cap is dropped, as the Rust relay and the Worker both drop
 * it (`packages/relay`, `engine/realtime`): a sync of a drawing bigger than the cap
 * never arrives, and the copy is the only way to it. The cap is opt-in, because the
 * Docker build's specs hold a picture reaching the other screen — and a picture's first
 * patch carries its data, which is over the cap.
 */
export function relay(options: { payloadCap?: number } = {}) {
  const sockets = new Map<WebSocketRoute, string>();
  const frames: string[] = [];
  const held = new Set<string>();
  let named = 0;
  const join = (socket: WebSocketRoute) => {
    named += 1;
    const id = String(named);
    sockets.set(socket, id);
    socket.onMessage((message) => {
      let msg: {
        type?: string;
        sub_id?: string;
        topic?: string;
        event_type?: string;
        payload?: unknown;
      };
      try {
        msg = JSON.parse(String(message)) as typeof msg;
      } catch {
        return;
      }
      if (msg.type === "AUTH") {
        socket.send(
          JSON.stringify({
            type: "AUTH_OK",
            conn_id: id,
            server_time: new Date().toISOString(),
          }),
        );
        return;
      }
      if (msg.type === "SUBSCRIBE") {
        socket.send(
          JSON.stringify({
            type: "SUBSCRIBED",
            sub_id: msg.sub_id ?? "live",
            seq: 0,
          }),
        );
        return;
      }
      if (msg.type === "PING") {
        socket.send(JSON.stringify({ type: "PONG", server_time: new Date().toISOString() }));
        return;
      }
      if (msg.type !== "PUBLISH" || held.has(id)) return;
      const payload = JSON.stringify(msg.payload ?? null);
      // Over the cap: dropped without an answer, as the real relays drop it.
      if (options.payloadCap !== undefined && payload.length > options.payloadCap) return;
      frames.push(payload);
      const event = JSON.stringify({
        type: "EVENT",
        topic: msg.topic,
        event: { event_type: msg.event_type, payload: msg.payload },
      });
      for (const other of sockets.keys()) if (other !== socket) other.send(event);
    });
    socket.onClose(() => gone(socket));
  };
  /**
   * What the relay says when a connection drops. A spec calls it for a page it has closed:
   * Playwright's `onClose` does not fire then (measured in `collabPeople.spec.ts`).
   */
  const gone = (socket: WebSocketRoute) => {
    const id = sockets.get(socket);
    if (id === undefined) return;
    sockets.delete(socket);
    for (const other of sockets.keys()) other.send(`{"type":"gone","socket":"${id}"}`);
  };
  const hold = (id: string) => held.add(id);
  return { join, frames, hold, gone };
}

/**
 * A server that keeps what it is sent, for the specs about what reaches a page **by the
 * stored copy**: big bytes no frame of the live link carries (`liveBroadcast.ts` ›
 * `FRAME_BLOB_CHARS`) are saved, and the room is told to read the board again.
 *
 * Shared by the pages of one room (`openBoard`'s `server`). It merges as the API does, as
 * far as these specs need: per element the higher stamp wins, a copy that arrives
 * without its big bytes keeps the ones stored when it is still theirs (an image's
 * picture; a scene's sound for the same take), and a tombstone keeps none.
 */
export function boardServer() {
  const stored = new Map<string, SceneElement>();
  /** Every element a `PATCH` carried, in the order they came. */
  const received: SceneElement[] = [];
  let reads = 0;
  type Borne = SceneElement & { dataUrl?: string; versionNonce?: number };
  const newer = (a: Borne, b: Borne): boolean =>
    (a.version ?? 0) !== (b.version ?? 0)
      ? (a.version ?? 0) > (b.version ?? 0)
      : (a.versionNonce ?? 0) > (b.versionNonce ?? 0);
  const merge = (elements: readonly SceneElement[]): void => {
    for (const incoming of elements as Borne[]) {
      received.push(incoming);
      const had = stored.get(incoming.id) as Borne | undefined;
      const wins = !had || newer(incoming, had);
      const kept: Borne = { ...(wins ? incoming : had) };
      /** The copy that lost: what it has of big bytes may still be the winner's. */
      const other = wins ? had : incoming;
      if (kept.isDeleted) {
        delete kept.dataUrl;
        delete kept.sound;
      } else if (other && !other.isDeleted) {
        if (kept.type === "image" && kept.dataUrl === undefined && other.dataUrl !== undefined) {
          kept.dataUrl = other.dataUrl;
        }
        const take = kept.scene?.voice?.id;
        if (
          take !== undefined &&
          kept.sound === undefined &&
          other.sound !== undefined &&
          other.scene?.voice?.id === take
        ) {
          kept.sound = other.sound;
        }
      }
      stored.set(kept.id, kept);
    }
  };
  return {
    merge,
    /** The board as a read returns it: every element, tombstones included. */
    elements: (): SceneElement[] => {
      reads += 1;
      return [...stored.values()];
    },
    received,
    /** How many times the board was read. */
    get reads() {
      return reads;
    },
  };
}

/** The invitation someone gets on opening a shared link — `CollabInvite.svelte`. */
export function invitation(page: Page) {
  return page.getByRole("dialog", { name: "You’re invited" });
}

/**
 * Answers the invitation, if this page was given one: a name, and Join.
 *
 * "If", because a page is greeted once per board per tab (`invite.ts`): a reload, or a
 * second visit in the same page, is not. The dialog is there from the board's first
 * render or not at all, so one look after the engine is up is not a race.
 */
export async function acceptInvite(page: Page, name = "Colleague"): Promise<void> {
  const invite = invitation(page);
  if ((await invite.count()) === 0) return;
  await invite.getByRole("textbox", { name: "Name" }).fill(name);
  await invite.getByRole("button", { name: "Join the board" }).click();
  await expect(invite, "the invitation did not close on Join").toBeHidden({ timeout: 30_000 });
}

/** Navigates to a board with the API stubbed out, and waits for the engine to mount. */
export async function openBoard(
  page: Page,
  slug = "e2e",
  options: {
    live?: (socket: WebSocketRoute) => void;
    /** A fragment to open the board with — `#room=…`, to join another page's room. */
    hash?: string;
    /** Elements the `GET /v1/boards/:slug` stub serves instead of an empty scene — for
     *  reload checks: reopening a board with what a previous page's autosave sent, to
     *  prove the real load path reconstructs the same scene through the app's own code,
     *  not a test-side `loadScene`. */
    scene?: SceneElement[];
    /**
     * A server that keeps what is saved and serves it back ({@link boardServer}), in
     * place of the one that has nothing: for what reaches a page by the stored copy.
     */
    server?: ReturnType<typeof boardServer>;
    /**
     * Who to join as, when `hash` makes this page an invited guest: the board greets
     * whoever opens a shared link and does not join the room until they have given a name
     * (`CollabInvite.svelte`). `false` leaves the invitation open, for the spec about it.
     */
    joinAs?: string | false;
  } = {},
): Promise<Board> {
  // The realtime channel. Left unhandled it fails to connect and reconnects on a timer
  // for the length of the run — background work under every assertion, and pages of proxy
  // errors in the log that look like the failure when something else goes wrong. A spec
  // about the live link passes its own handler to see and drop the sockets.
  await page.routeWebSocket(/\/(live|ws)$/, options.live ?? stubRealtimeHandshake);

  patches.set(page, []);
  thumbnails.set(page, []);

  await page.route("**/v1/**", async (route) => {
    const url = route.request().url();
    // Before the JSON branch: a thumbnail body is a PNG, and `postDataJSON()` throws on it.
    if (new URL(url).pathname.endsWith("/thumbnail")) {
      if (route.request().method() === "PUT") {
        thumbnails.get(page)?.push(route.request().postDataBuffer() ?? Buffer.alloc(0));
        await route.fulfill({ status: 204 });
      } else {
        await route.fulfill({ status: 404 });
      }
      return;
    }
    if (route.request().method() !== "GET") {
      // The autosaver's PATCH: recorded, then acknowledged. Recorded because "did this
      // reach the server" is a question the engine cannot answer about itself, and it is
      // where the bucket fill's own bug lived. Acknowledged because an unacknowledged
      // patch arms a retry timer, which is background work under every later assertion.
      const body = route.request().postDataJSON() as { elements?: SceneElement[] } | null;
      patches.get(page)?.push(body?.elements ?? []);
      options.server?.merge(body?.elements ?? []);
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      return;
    }
    if (url.includes("/boards/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          slug,
          title: "E2E",
          scene: {
            type: "osidraw",
            version: 1,
            source: "e2e",
            elements: options.server?.elements() ?? options.scene ?? [],
          },
        }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  await page.goto(`/boards/${slug}${options.hash ?? ""}`);

  // The engine is WASM fetched and instantiated after hydration; until the handle is
  // there, a wheel event would land on a canvas with no listener and silently do nothing.
  // Waited for before anything is asked of the page: how long the app takes to load is the
  // machine's, and an `expect` ahead of this gave it five seconds.
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible();

  // The handle appears as soon as the engine is constructed, which is earlier than the
  // app is settled: the board route is still finishing its fetch, the autosaver is still
  // arming, and Svelte may still have work queued. A gesture that starts inside that
  // window has been seen to reach a canvas that is about to be re-rendered, and it lands
  // nowhere — the tool stays selected and no element is created. Waiting for the network
  // to go quiet and for one frame to pass closes it.
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

  if (options.hash && options.joinAs !== false) await acceptInvite(page, options.joinAs);

  const box = await canvas.boundingBox();
  if (!box) throw new Error("the canvas has no box to aim at");
  return { page, canvas, box };
}

/** The camera as the engine holds it — full precision, not the toolbar's rounded percent. */
export function camera(page: Page): Promise<Camera> {
  return page.evaluate(() => {
    const engine = window.__drawEngine;
    if (!engine) throw new Error("no engine");
    const { x, y, scale } = engine.camera;
    return { x, y, scale };
  });
}

/** How many frames in a row nothing moves the camera before it is at rest. Two, not one:
 *  an ease's first frame can come in the millisecond it started, and move nothing yet. */
const STILL_FRAMES = 2;

/** The longest wait for a camera to come to rest: past the longest flight there is
 *  (`DEEP_FLIGHT_MAX_MS`, 6 s), so what is still moving then is a defect. */
const CAMERA_REST_MS = 10_000;

/**
 * Waits until the camera stops moving, and returns where it settled.
 *
 * Two things move it with nobody's hand on it: the engine's own eases (a fit, a zoom, a
 * flowchart's `DrawEngine::reveal`) and the page's (`animateCamera`: focus mode's way in
 * and out, 400 ms each, and a presentation's flights). A caller about to convert a world
 * point to a screen one — `worldToCanvas` — must not read the camera mid-flight: the start
 * and the end of one drag would land in two different frames and miss what they aim at.
 *
 * **Judged on the page's own frames, not on the test's clock.** Every ease moves the
 * camera once a painted frame, so it is at rest when whole frames pass and it has not
 * moved, on a machine of any speed. Two reads from out here say nothing: a few
 * milliseconds apart they fall inside one frame, and agree in the middle of an ease —
 * which is how `stories/architecture.spec.ts` dropped an arrow short of its shape on CI.
 */
export function waitForCameraStable(page: Page): Promise<Camera> {
  return page.evaluate(
    ({ stillFrames, limitMs }) =>
      new Promise<Camera>((resolve, reject) => {
        const read = (): Camera => {
          const { x, y, scale } = window.__drawEngine!.camera;
          return { x, y, scale };
        };
        const started = performance.now();
        let previous = read();
        let still = 0;
        const look = (): void => {
          const now = read();
          const moved =
            now.x !== previous.x || now.y !== previous.y || now.scale !== previous.scale;
          still = moved ? 0 : still + 1;
          previous = now;
          if (still >= stillFrames) resolve(now);
          else if (performance.now() - started > limitMs)
            reject(new Error("the camera never settled"));
          else requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }),
    { stillFrames: STILL_FRAMES, limitMs: CAMERA_REST_MS },
  );
}

/**
 * Waits out an eased move the engine has started — a fit, a reveal — until the camera is
 * where it was headed, then until nothing else moves it. `waitForCameraStable` alone can
 * return between the key and the move's first frame, when the camera has not moved yet.
 */
export async function waitForCameraLanded(page: Page): Promise<Camera> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const { camera, cameraTarget } = window.__drawEngine!;
        return (
          camera.x === cameraTarget.x &&
          camera.y === cameraTarget.y &&
          camera.scale === cameraTarget.scale
        );
      }),
    )
    .toBe(true);
  return waitForCameraStable(page);
}

/** The zoom percentage the toolbar shows, read from its accessible name. */
export async function shownZoomPercent(page: Page): Promise<number> {
  const label = await page
    .getByRole("button", { name: /^Zoom \d+ percent/ })
    .getAttribute("aria-label");
  const match = /^Zoom (\d+) percent/.exec(label ?? "");
  if (!match) throw new Error(`the zoom readout is missing: ${label}`);
  return Number(match[1]);
}

/**
 * One wheel event at a point on the board.
 *
 * Real input through CDP rather than a synthesised `WheelEvent`, so the modifier state,
 * the target and the coalescing are the browser's rather than ours — and `deltaMode` is
 * pixels, which is what makes the numbers here mean the same thing on every machine.
 */
export async function wheelAt(
  board: Board,
  at: { x: number; y: number },
  delta: { x?: number; y?: number },
  modifiers: { ctrl?: boolean; shift?: boolean } = {},
): Promise<void> {
  const { page, box } = board;
  await page.mouse.move(box.x + at.x, box.y + at.y);
  if (modifiers.ctrl) await page.keyboard.down("Control");
  if (modifiers.shift) await page.keyboard.down("Shift");
  await page.mouse.wheel(delta.x ?? 0, delta.y ?? 0);
  if (modifiers.shift) await page.keyboard.up("Shift");
  if (modifiers.ctrl) await page.keyboard.up("Control");
}

/** How far apart two scales are, as a ratio ≥ 1 whichever way the zoom went. */
export function stepRatio(before: number, after: number): number {
  return after > before ? after / before : before / after;
}

/** `WheelEvent.deltaMode`: the unit `deltaY` is counted in. */
export const DELTA_PIXEL = 0;
export const DELTA_LINE = 1;
export const DELTA_PAGE = 2;

/**
 * One wheel event with an explicit `deltaMode`, dispatched rather than driven.
 *
 * The one exception to this file's rule that input is real, and it is forced.
 * `deltaMode` says which unit `deltaY` is counted in, and Chromium only ever reports
 * PIXEL: the unit is decided by the platform's wheel handling long before the page, so
 * no CDP call, device emulation or flag makes it send LINE. Firefox reports LINE for a
 * mouse wheel on Windows and Linux, so the unit the handler must cope with is one the
 * browser this suite runs cannot produce.
 *
 * A dispatched event still exercises the real branch — the listener reads `deltaMode`
 * off the event it is handed, and does not check `isTrusted`. What it cannot prove is
 * that Firefox sends what it is documented to send; closing that needs a Firefox
 * project, which costs a second browser download in CI.
 */
export async function dispatchWheelAt(
  board: Board,
  at: { x: number; y: number },
  delta: { x?: number; y?: number; mode: number },
  modifiers: { ctrl?: boolean; shift?: boolean } = {},
): Promise<void> {
  const { page, box } = board;
  await page.evaluate(
    ({ at, delta, modifiers, box }) => {
      const canvas = document.querySelector("canvas");
      if (!canvas) throw new Error("no canvas to dispatch on");
      canvas.dispatchEvent(
        new WheelEvent("wheel", {
          deltaX: delta.x ?? 0,
          deltaY: delta.y ?? 0,
          deltaMode: delta.mode,
          ctrlKey: modifiers.ctrl ?? false,
          shiftKey: modifiers.shift ?? false,
          clientX: box.x + at.x,
          clientY: box.y + at.y,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    { at, delta, modifiers, box },
  );
}

/**
 * How much of the canvas is not the flat background colour, as a fraction of its pixels.
 *
 * `layer.spec.ts` compares whole frames for equality, which is the sharper test when both
 * frames exist. This answers a blunter question that equality cannot: is there anything
 * on the board at all. A layer bug that blits an empty canvas over the screen leaves a
 * frame that is perfectly self-consistent and completely blank, and the number that
 * catches it is this one going to zero.
 *
 * The background is sampled from the top-left pixel rather than assumed, so it holds in
 * either theme. The tolerance of 12 per channel ignores the grid, which is a few per cent
 * off the background and would otherwise read as content.
 */
/** Puts the camera back at 100% and the origin, so a step can be measured from a known place. */
export async function resetCamera(page: Page): Promise<void> {
  await page.evaluate(() => {
    const engine = window.__drawEngine!;
    engine.zoomAt(0, 0, 1 / engine.camera.scale);
  });
}

/**
 * Chooses a tool by its label on the toolbar, opening the more-tools menu when it lives
 * there.
 *
 * Through the toolbar rather than the hotkey, because the keyboard listener is on the
 * focused container and a spec that has clicked elsewhere would silently select nothing —
 * and a spec that silently draws with the wrong tool fails somewhere far from the cause.
 */
export async function pickTool(page: Page, label: string): Promise<void> {
  const onTheBar = page.getByRole("button", { name: new RegExp(`^${label} \\(`) });
  if ((await onTheBar.count()) > 0) {
    await onTheBar.first().click();
    // A tool with kinds opens them on its button (`ToolMenu.svelte`): shut again, so the
    // next stroke of a spec starts on a board with nothing over it.
    if ((await page.getByRole("menu", { name: label, exact: true }).count()) > 0) {
      await page.keyboard.press("Escape");
    }
    return;
  }
  await page.getByRole("button", { name: /^More tools/ }).click();
  await page.getByRole("menuitemradio", { name: label, exact: false }).click();
}

export type EraserKind = "object" | "cut" | "trim";
export type EraserSize = "S" | "M" | "L" | "XL";

const ERASER_KIND_NAMES: Record<EraserKind, string> = {
  object: "Whole things",
  cut: "Part of a line",
  trim: "What sticks out",
};

/** The menu on the eraser's button: what it rubs out, and how wide it is. */
export const eraserMenu = (page: Page): Locator =>
  page.getByRole("menu", { name: "Eraser", exact: true });

/** The eraser's button, on the bar of every form: a phone's has no key in its name. */
export const eraserButton = (page: Page): Locator =>
  page
    .getByRole("toolbar", { name: "Drawing tools" })
    .getByRole("button", { name: /^Eraser( \(|$)/ });

/** What the eraser rubs out, by its kind: one of the rows of its menu. */
export const eraserKind = (page: Page, kind: EraserKind): Locator =>
  eraserMenu(page)
    .getByRole("group", { name: "What it rubs out" })
    .getByRole("menuitemradio", { name: new RegExp(`^${ERASER_KIND_NAMES[kind]}`) });

/** One of the eraser's sizes, in the line under them. */
export const eraserSize = (page: Page, size: EraserSize): Locator =>
  eraserMenu(page)
    .getByRole("group", { name: "Size" })
    .getByRole("menuitemradio", { name: size, exact: true });

/** Takes the eraser and has its menu up. */
export async function openEraserMenu(page: Page): Promise<void> {
  if ((await eraserMenu(page).count()) === 0) await eraserButton(page).click();
  await expect(eraserMenu(page)).toBeVisible();
}

/**
 * Takes the eraser, of a kind and, when one is given, of a size: ready to rub out, with the
 * menu shut. The size first, because a kind shuts the menu and a size does not.
 */
export async function pickEraser(page: Page, kind: EraserKind, size?: EraserSize): Promise<void> {
  await openEraserMenu(page);
  if (size) await eraserSize(page, size).click();
  await eraserKind(page, kind).click();
  await expect(eraserMenu(page)).toHaveCount(0);
}

/**
 * The rows of Animate that say a way — how a thing appears, how fast, how it moves — by
 * what the specs call them, and their choices by the engine's own words. What a person
 * reads is here and nowhere else in the specs, so a row or a choice renamed is one change.
 * `within` is the panel, or a phone's sheet.
 */
const WAY_ROWS = {
  enter: "How it appears",
  speed: "Speed it appears",
  from: "Where it is uncovered from",
  order: "The order the picture is drawn in",
  moves: "How it moves",
  pace: "Speed it moves",
  amount: "How much it moves",
  alsoMoves: "How it also moves",
  alsoAmount: "How much it also moves",
  thirdMoves: "A third way it moves",
  thirdPace: "Speed of the third way it moves",
  thirdAmount: "How much the third way moves",
} as const;

export const WAY_WORDS = {
  draw: "Drawn",
  fade: "Fades in",
  pop: "Pops up",
  none: "Already there",
  build: "Rises",
  drop: "Falls",
  slide: "Slides in",
  grow: "Grows",
  scratch: "Scribbled in",
  cut: "At once",
  pieces: "Bit by bit",
  wipe: "Uncovered",
  slow: "Slow",
  normal: "Normal",
  fast: "Fast",
  left: "Left",
  right: "Right",
  top: "Top",
  bottom: "Bottom",
  round: "Round",
  plan: "As it comes",
  across: "Left to right",
  down: "Top to bottom",
  inward: "Outside in",
  still: "Stays still",
  sway: "Sways",
  bob: "Bobs",
  drift: "Drifts",
  wave: "Ripples",
  swing: "Swings",
  flap: "Flaps",
  dance: "Dances",
  spin: "Spins",
  pulse: "Pulses",
  boil: "Trembles",
  talk: "Talks",
  blink: "Blinks",
  small: "Small",
  big: "Big",
} as const;

type WayRow = keyof typeof WAY_ROWS;
type WayChoice = keyof typeof WAY_WORDS;

export const wayRow = (within: Page | Locator, row: WayRow): Locator =>
  within.getByRole("radiogroup", { name: WAY_ROWS[row], exact: true });

export const wayChoice = (row: Locator, choice: WayChoice): Locator =>
  row.getByRole("radio", { name: WAY_WORDS[choice], exact: true });

export const way = (within: Page | Locator, row: WayRow, choice: WayChoice): Locator =>
  wayChoice(wayRow(within, row), choice);

export async function pickWay(
  within: Page | Locator,
  row: WayRow,
  choice: WayChoice,
): Promise<void> {
  await way(within, row, choice).click();
}

/**
 * Puts keyboard focus on the board.
 *
 * The engine's key listener is on the editor container, not the window, so that a page
 * embedding the canvas keeps its own shortcuts. Nothing has focused it until something is
 * clicked, so a spec that starts by pressing a key presses it into the void.
 */
export async function focusBoard(board: Board): Promise<void> {
  const { page, box } = board;
  await page.mouse.click(box.x + OPEN_CANVAS.right - 20, box.y + OPEN_CANVAS.bottom - 20);
}

/**
 * Clicks the nth element, wherever the camera has put it.
 *
 * Two traps, both of which produce an empty selection and no clue why:
 *
 * - aiming at the coordinates a shape was *drawn* at only works while the camera has not
 *   moved, so any spec that zooms or pans first misses;
 * - a shape with a transparent background — the default — is hit on its *outline* only,
 *   so the middle of a rectangle is not on it. The top edge is.
 */
export async function clickElement(
  board: Board,
  index: number,
  options: { button?: "left" | "right" } = {},
): Promise<void> {
  const at = await board.page.evaluate((which) => {
    const engine = window.__drawEngine!;
    const element = JSON.parse(engine.exportJson()).elements[which];
    const { x, y, scale } = engine.camera;
    return {
      x: (element.x + element.width / 2) * scale + x,
      y: element.y * scale + y,
    };
  }, index);
  await board.page.mouse.click(board.box.x + at.x, board.box.y + at.y, options);
}

/**
 * Starts listening for the file picker, and returns once the browser is intercepting it.
 *
 * `page.waitForEvent("filechooser")` switches interception on without waiting for the
 * switch to land. A click takes several round trips and gives it time; a single key
 * press does not, and under the load of the full suite the picker opened first — the
 * headless browser closed it at once, the app correctly went back to Select, and the
 * listener waited thirty seconds for an event that had already come and gone. One round
 * trip to the page afterwards is ordered behind the switch.
 */
export async function listenForPicker(page: Page): Promise<{ opened: Promise<FileChooser> }> {
  const opened = page.waitForEvent("filechooser");
  await page.evaluate(() => undefined);
  // Wrapped: an async function returning the promise itself would hand back what it
  // resolves to, and awaiting this would wait for the picker before anything opened it.
  return { opened };
}

/** The tool the engine currently has active. */
/**
 * A picker the style panel opens sits beside the panel, on screen, and leaves the panel
 * as it was. The panel scrolls and blurs what is behind it, so it is the containing block
 * of a `position: fixed` child: one placed in viewport pixels lands inside it, clipped,
 * and focusing it scrolls the panel sideways, blank, to bring it into view.
 */
export async function expectBesidePanel(page: Page, picker: Locator): Promise<void> {
  const panel = page.getByRole("complementary", { name: "Style inspector" });
  const at = (await picker.boundingBox())!;
  const side = (await panel.boundingBox())!;
  expect(at.x, "beside the panel").toBeGreaterThanOrEqual(side.x + side.width);
  expect(at.x + at.width, "on screen").toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(await panel.evaluate((node) => node.scrollLeft), "the panel scrolled sideways").toBe(0);
}

export function activeTool(page: Page): Promise<string> {
  return page.evaluate(() => window.__drawEngine!.getTool());
}

/** The ids the engine currently has selected. */
export function selection(page: Page): Promise<string[]> {
  return page.evaluate(() => window.__drawEngine!.getSelection());
}

/**
 * The debug handle's `select`, which the engine's own declaration leaves out — it is on the
 * `__drawEngine` window object, not on `DrawEngine`, so a spec that drives it says so. It
 * lives here rather than in each spec because three of them declare the same two lines;
 * `flowchart.spec.ts` declares its own, wider handle for the calls only it makes.
 */
export interface SelectHandle {
  select(ids: string[]): void;
}

/** The elements the engine currently holds, deleted ones excluded. */
export async function sceneElements(page: Page): Promise<SceneElement[]> {
  const json = await page.evaluate(() => window.__drawEngine!.exportJson());
  const file = JSON.parse(json) as { elements?: SceneElement[] };
  return (file.elements ?? []).filter((element) => !element.isDeleted);
}

/** Their types, in scene order — which is z-order, back to front. */
export async function elementKinds(page: Page): Promise<string[]> {
  return (await sceneElements(page)).map((element) => element.type);
}

/** The thumbnails the page has uploaded so far, as the raw bytes it sent. */
export function uploadedThumbnails(page: Page): Buffer[] {
  return thumbnails.get(page) ?? [];
}

/** Every element the page has sent to the API so far, flattened across patches. */
export async function patchedElements(page: Page): Promise<SceneElement[]> {
  // `await` so callers read the same whether or not this ever needs to reach the page.
  await Promise.resolve();
  return (patches.get(page) ?? []).flat();
}

/**
 * A plain rectangle as a stored scene has it, every field filled — for `openBoard`'s
 * `scene`, when a spec needs a board that already has a drawing.
 */
export function rectangleElement(id: string, x = -400, y = -300): SceneElement {
  return {
    id,
    type: "rectangle",
    x,
    y,
    width: 120,
    height: 80,
    angle: 0,
    strokeColor: "#1e1e1e",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    roundness: null,
    seed: 1,
    groupIds: [],
    version: 1,
    versionNonce: 1,
    updated: 0,
    isDeleted: false,
  } as SceneElement;
}

/** Two ids or two words, in the order of the alphabet. */
export const byName = (one: string, other: string): number => one.localeCompare(other);
