import { FORMAT, FORMAT_BEFORE_THE_GATE } from "@drawnosaurus/contract";
import { relayToken, relayWsUrl } from "../config.ts";
import type { ScenePatch, StampedElement } from "../autosave/sceneDiff.ts";
import type { Inventory } from "./liveBroadcast.ts";
import type { Claims, PeerState } from "./peerClaims.ts";
import {
  DEFAULT_SHAPE,
  PROFILE_COLORS,
  cleanColor,
  cleanName,
  cleanShape,
  profileStore,
  readChosenProfile,
  type ChosenProfile,
  type CursorShape,
} from "./collabProfile.ts";
import { asFarAsFits, frameBytes, jsonBytes } from "./frameFit.ts";
import { roomFrames } from "./liveBroadcast.ts";
import { SMALL_ROOM, answersJoin, cursorInterval, presenceReplyDelay } from "./roomPacing.ts";
import {
  authFrame,
  collabPayloadFromServerFrame,
  isAuthOk,
  isSubscribedLive,
  liveSocketUrl,
  pingFrame,
  publishFrame,
  subscribeFrame,
} from "./realtimeProtocol.ts";
import { cleanPublicKey } from "../chat/pairKey.ts";
import type { Person } from "../chat/privateTalks.ts";
import { isSealedEnvelope, open, seal, type RoomKey, type SealedEnvelope } from "./roomCrypto.ts";

export { liveSocketUrl } from "./realtimeProtocol.ts";

/** What stands between a person's id and the name of a guest of theirs: see `guestId`. */
const GUEST_MARK = ":";

/**
 * The id a guest goes by in the room: the person it came with, then what it is. So their
 * own connection knows the frames it sent for it when the relay hands them back, and
 * nobody else's id — a random token with no colon in it — can be mistaken for one.
 */
export function guestId(owner: string, what: string): string {
  return `${owner}${GUEST_MARK}${what}`;
}

/** Whether `id` is a guest's and not a person's: a person's id has no mark in it. */
function isGuest(id: string): boolean {
  return id.includes(GUEST_MARK);
}

/** The people among `peers`: a guest — somebody's own AI — is a cursor, and nobody to talk to. */
export function peopleOf(
  peers: readonly Pick<PeerCursor, "clientId" | "name" | "color" | "chatKey" | "tells">[],
): Person[] {
  return peers
    .filter(({ clientId }) => !isGuest(clientId))
    .map(({ clientId: id, name, color, chatKey, tells }) => ({ id, name, color, chatKey, tells }));
}

export interface PeerCursor {
  clientId: string;
  name: string;
  color: string;
  /** The cursor they chose; missing — an older peer — is drawn as the arrow. */
  shape?: CursorShape;
  x: number;
  y: number;
  /**
   * Whether they have pointed anywhere yet. Someone known only from a join or their
   * presence has no position, and drawing them at 0,0 put a stranger's cursor in the
   * top-left corner of every board.
   */
  pointed?: boolean;
  /**
   * What they are pointing with, as of their last cursor update. Missing — an older
   * peer's frame, or one of ours before this field existed — reads as `"pointer"`: never
   * a laser, the same default Excalidraw's own collaborator pointer resolves to.
   */
  tool?: "laser" | "pointer";
  /** Whether their pointer button is down, as of their last cursor update. Missing reads as up. */
  down?: boolean;
  /** The server's name for their connection, so its `gone` can be matched to them. */
  socket?: string;
  /**
   * The public key they can be written to privately under (`chat/pairKey.ts`). Null: their
   * page has none — an older one, or one not opened over https. Missing: they are known
   * only from a cursor yet, which says nothing of it.
   */
  chatKey?: string | null;
  /** Whether their page sends receipts (`chat/receipts.ts`): an older one does not. */
  tells?: boolean;
  lastActive: number;
}

/** A peer, with what they hold and their gesture in progress — see `peerClaims.ts`. */
export interface Peer<T> extends PeerCursor, PeerState<T> {}

export type ConnectionStatus = "disconnected" | "connecting" | "connected";

/**
 * Which build of the app a frame comes from (`FORMAT`, the contract's `limits.ts`), on the
 * frames another build has to judge. Absent, one from before there was a number.
 */
interface Numbered {
  format?: number;
}

/**
 * The frames that carry it: whoever says who they are, and whoever sends elements. On each
 * rather than on `join` alone, because the answer to a newcomer's join is a presence, and
 * because a patch can come before either — a crowded room answers late (`roomPacing.ts`).
 */
const NUMBERED: ReadonlySet<string> = new Set([
  "join",
  "presence",
  "patch",
  "sync",
  "preview",
  "stored",
]);

/**
 * Of those, what is taken only from a build of our own number: elements, by whichever way
 * they come. An older build's are stripped of the fields it does not know; a newer one's
 * would be stripped here, and saved back without them. `stored` is one of the ways — "read
 * the copy I have just written".
 */
const NEEDS_OUR_BUILD: ReadonlySet<string> = new Set(["patch", "sync", "preview", "stored"]);

/**
 * A frame's number, read off the wire: anything but a whole one is no number at all, and
 * its sender a build from before there was one (`FORMAT_BEFORE_THE_GATE`, the contract).
 */
function formatOf(message: Numbered): number {
  const { format } = message;
  return typeof format === "number" && Number.isInteger(format) && format > 0
    ? format
    : FORMAT_BEFORE_THE_GATE;
}

/**
 * What a page can do in the room's chat: be told what others have received, which is said by
 * its being here at all, and be written to privately under `key`, if it has one.
 */
interface ChatAnnounced {
  key: string | null;
}

/** What a peer announced of its chat, read off the wire. */
function chatOf(raw: unknown): { chatKey: string | null; tells: boolean } {
  const tells = typeof raw === "object" && raw !== null;
  return { chatKey: tells ? cleanPublicKey((raw as { key?: unknown }).key) : null, tells };
}

export type RealtimeMessage<T extends StampedElement> =
  /**
   * `tool`/`down` are additive: an old peer's frame carries neither, and reads as
   * `"pointer"`/up — see `PeerCursor`. Sent only for the laser, so an ordinary cursor's
   * wire shape (and every existing test asserting it) is unchanged.
   */
  | {
      type: "cursor";
      clientId: string;
      name: string;
      color: string;
      /** Additive, and only when it is not the arrow — see `shapeField`. */
      shape?: CursorShape;
      x: number;
      y: number;
      tool?: "laser" | "pointer";
      down?: boolean;
    }
  | ({ type: "patch"; clientId: string; patch: ScenePatch<T> } & Numbered)
  /**
   * `have`: what the newcomer has, so those already here can send what it lacks. Left out when
   * it is more than a frame carries: the join is heard, and the copy brings them everything.
   */
  | ({
      type: "join";
      clientId: string;
      name: string;
      color: string;
      shape?: CursorShape;
      socket?: string;
      have?: Inventory;
      /** Additive, like `shape`: an older build ignores it, and is known by having none. */
      chat?: ChatAnnounced;
    } & Numbered)
  | { type: "leave"; clientId: string }
  /** What the sender holds: their selection, with when they took each element. */
  | ({
      type: "presence";
      clientId: string;
      name: string;
      color: string;
      shape?: CursorShape;
      claims: Claims;
      /**
       * `claims` is as many of theirs as one frame carries: what it leaves out is not let go
       * of. Additive: an older build takes the part for all of it.
       */
      partial?: boolean;
      socket?: string;
      /** As on `join`: whoever joined later hears it here. */
      chat?: ChatAnnounced;
    } & Numbered)
  /**
   * The answer to a join, for the one who joined: what they lack, and what the sender
   * has, so the newcomer can send back what the sender lacks in turn. As much of each as one
   * frame carries: the copy brings the rest (`stored`).
   */
  | ({ type: "sync"; clientId: string; to: string; elements: T[]; have?: Inventory } & Numbered)
  /** Their gesture in progress: the elements it changes, as they are right now. */
  | ({ type: "preview"; clientId: string; elements: T[] } & Numbered)
  /** The gesture is over; its commit went out before this, as a patch. */
  | { type: "preview-end"; clientId: string }
  /**
   * Presenting, and on which slide: a frame's id, or `null` for the one slide of a
   * frame-less board. Sent on entering Present and again on every slide change — see
   * `presentation.ts`. Additive: an old peer's frame is simply never this type, the same
   * way it is simply never `preview`.
   */
  | { type: "present"; clientId: string; name: string; color: string; frameId: string | null }
  /** Left Present — pairs with `present` the way `preview-end` pairs with `preview`. */
  | { type: "present-end"; clientId: string }
  /**
   * For `to`, who joined: the sender's online copy now holds what the sender had — a sync
   * brings no more than one frame carries, so `to` reads the copy for the rest (the public
   * build, `sharing/storedCopy.ts`). Additive, like `present`: an old peer never sends it,
   * and ignores it.
   *
   * `to` is {@link EVERYONE} when it is for the whole room: the stored copy — the server's
   * or the online one — now holds big bytes no frame could carry, a picture or a scene's
   * voice (`liveBroadcast.ts` › `FRAME_BLOB_CHARS`).
   */
  | ({ type: "stored"; clientId: string; to: string } & Numbered)
  /**
   * A chat message for the room (`chat/chat.ts`). Additive, like `present`: an old peer
   * never sends it, and ignores it. `message` is read as untrusted where it lands
   * (`cleanChatMessage`), so its shape is not this file's to know. One sealed for a single
   * person is of the same kind, so the relay cannot tell it from the others
   * (`chat/pairKey.ts` › `PrivateBody`): whoever it is not for drops it.
   */
  | { type: "chat"; clientId: string; message: unknown }
  /** For `to`, who joined: what was said before they came — see `ChatSession.joined`. */
  | { type: "chat-sync"; clientId: string; to: string; messages: unknown[] };

/** A `stored` message's `to` when it is for everyone in the room. No client id is this. */
export const EVERYONE = "*";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
/** Drop peers that go silent without a leave (tab crash, network drop). */
const PEER_STALE_MS = 45_000;
const PEER_SWEEP_MS = 10_000;
/**
 * How often presence is repeated with nothing new in it. Well inside `PEER_STALE_MS`, so
 * someone who has stopped moving their mouse — reading, thinking — is not swept from the
 * room and does not lose hold of what they have selected.
 */
const PRESENCE_HEARTBEAT_MS = 15_000;
const RECONNECT_BASE_MS = 500;
const RECONNECT_MAX_MS = 15_000;
const DEV_AUTH_TOKEN = "dev";

/**
 * Asking the realtime gateway whether the link still carries anything.
 *
 * A link can die without closing — a laptop lid shut, a network changed — and the socket
 * then reads as open for as long as TCP takes to notice, which can be many minutes.
 * Everything sent meanwhile went nowhere and everything others did never came, while the
 * page said it was connected. A ping unanswered for `LINK_TIMEOUT_MS` ends the socket and
 * a new one is opened, which sends and asks for everything missed. Any frame counts as
 * an answer; a server that has never answered one is not held to it.
 */
const LINK_CHECK_MS = 5_000;
const LINK_TIMEOUT_MS = 10_000;

/**
 * How much may sit unsent on the socket before cursors and previews are dropped rather
 * than queued. Both are superseded by the next one, and behind a slow link a queue of
 * them delayed the edits behind it — every patch waited for seconds of stale cursors.
 */
const VOLATILE_BUFFER_LIMIT = 256 * 1024;

/** What the page lends the channel to bring a newcomer up to date — see `liveBroadcast.ts`. */
export interface SceneSync<T> {
  /** What this client has; null when no frame carries the list. */
  inventory(): Inventory | null;
  /** What someone with `have` lacks: all of it, or as much as fits `bytes`. */
  missing(have: Inventory, bytes?: number): T[];
}

/**
 * Who this page is to the others in the room.
 *
 * The id is new for every page, never stored. It was kept in `sessionStorage`, which a
 * browser copies into a duplicated tab — and two tabs with one id each took the other's
 * frames for its own echo and dropped them, so neither ever saw the other's edits. A
 * page reloaded is a new id too; the server says when the old one's connection goes, so
 * nothing it held stays held (`gone`). The name is kept: it is the same person.
 */
export interface CollaboratorProfile extends ChosenProfile {
  clientId: string;
  /** Whether the name, colour and shape are the person's own choice, kept from before. */
  chosen: boolean;
}

export function getCollaboratorProfile(): CollaboratorProfile {
  if (typeof window === "undefined") {
    return {
      clientId: "ssr",
      name: "Guest",
      color: "#1971c2",
      shape: DEFAULT_SHAPE,
      chosen: false,
    };
  }
  const id = `user_${Math.random().toString(36).slice(2, 11)}`;
  const kept = readChosenProfile(profileStore());
  if (kept) return { clientId: id, ...kept, chosen: true };
  let name = sessionStorage.getItem("drawnosaurus:userName");
  if (!name) {
    const num = Math.floor(Math.random() * 900 + 100);
    name = `Dino ${num}`;
    sessionStorage.setItem("drawnosaurus:userName", name);
  }
  // From the picker's own palette, so the Share dialog and the invitation show it chosen.
  const colorIndex =
    Math.abs(id.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0)) % PROFILE_COLORS.length;
  return {
    clientId: id,
    name,
    color: PROFILE_COLORS[colorIndex] ?? "#1971c2",
    shape: DEFAULT_SHAPE,
    chosen: false,
  };
}

/**
 * The shape as it goes on the wire: nothing at all for the arrow, so the frames of someone
 * who never chose are byte for byte what they were before shapes existed.
 */
function shapeField(shape: CursorShape): { shape?: CursorShape } {
  return shape === DEFAULT_SHAPE ? {} : { shape };
}

/** What a peer says of themselves, made safe to draw — see `collabProfile.ts`. */
function identity(msg: { name?: unknown; color?: unknown; shape?: unknown }): {
  name: string;
  color: string;
  shape: CursorShape;
} {
  return {
    name: cleanName(msg.name) || "Guest",
    color: cleanColor(msg.color, "#1971c2"),
    shape: cleanShape(msg.shape),
  };
}

/**
 * Live collab over engine/realtime: AUTH → SUBSCRIBE boards/{slug}/* → PUBLISH sealed
 * (or plaintext) collab payloads. Presence, sync, and holds stay host-side.
 */
export class RealtimeChannel<T extends StampedElement> {
  readonly profile = getCollaboratorProfile();
  private ws: WebSocket | null = null;
  private readonly peers = new Map<string, Peer<T>>();
  private listeners: ((peers: Peer<T>[]) => void)[] = [];
  private stateListeners: ((peers: Peer<T>[]) => void)[] = [];
  /** What this client holds, repeated on every join and heartbeat. */
  private claims: Claims = {};
  /** The slide this client is presenting, repeated with its presence; `undefined` when
   *  not presenting — `null` is the one slide of a frame-less board. */
  private presenting: string | null | undefined;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  /**
   * Frames go out in the order they were sent. Sealing is asynchronous, and two seals
   * in flight can finish in either order — a gesture's preview arriving after its end
   * would leave a shape frozen mid-move on everyone else's screen.
   */
  private outbound: Promise<void> = Promise.resolve();
  /** And frames are handled in the order they arrived, for the same reason. */
  private inbound: Promise<void> = Promise.resolve();
  private patchListeners: ((patch: ScenePatch<T>) => void)[] = [];
  private statusListeners: ((status: ConnectionStatus) => void)[] = [];
  private joinListeners: ((clientId: string, answers: boolean) => void)[] = [];
  private storedListeners: ((from: string) => void)[] = [];
  private chatListeners: ((message: unknown, from: string) => void)[] = [];
  /** What this page can do in the chat, said with every join and presence. */
  private chat: ChatAnnounced | null = null;
  private chatSyncListeners: ((messages: unknown) => void)[] = [];
  private newerListeners: (() => void)[] = [];
  private olderListeners: (() => void)[] = [];
  private owedListeners: (() => void)[] = [];
  /** Whether this client has joined before: a join after that is back from a drop. */
  private joined = false;
  /** Whether others are being shown a gesture of ours. */
  private previewShown = false;
  /** How many messages were kept back because no frame carries them (`keepBack`). */
  notCarried = 0;
  /** True once AUTH+SUBSCRIBE have completed for the current socket. */
  private sessionReady = false;
  private roomKey: RoomKey | null;
  private intentionalClose = false;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private peerSweepTimer: ReturnType<typeof setInterval> | null = null;
  private status: ConnectionStatus = "disconnected";
  private preferredUrl: string | undefined;
  private sync: SceneSync<T> | null = null;
  /** The server's name for this client's connection (`AUTH_OK.conn_id` or a relay welcome). */
  private socketId: string | undefined;
  private linkTimer: ReturnType<typeof setInterval> | null = null;
  /** When the ping in flight was sent, and when anything was last heard. */
  private pingSentAt = 0;
  private heardAt = 0;
  /** Whether this server answers pings at all: an older one does not. */
  private answersPings = false;
  /** Outbound frames queued until AUTH+SUBSCRIBE completes. */
  private pendingOutbound: RealtimeMessage<T>[] = [];
  /** Cursor pacing in a crowded room (`roomPacing.ts`): the last one sent, the one waiting. */
  private cursorSentAt = 0;
  private cursorWaiting: Extract<RealtimeMessage<T>, { type: "cursor" }> | null = null;
  private cursorTimer: ReturnType<typeof setTimeout> | null = null;
  /** The answer to a join, waiting its turn in a crowded room. */
  private presenceTimer: ReturnType<typeof setTimeout> | null = null;
  /** Cursor moves heard since the page was last told, in a crowded room. */
  private peersFrame: ReturnType<typeof setTimeout> | number | null = null;

  /**
   * @param roomKey When set, every frame is AES-GCM sealed and plaintext inbound is
   * dropped (no downgrade). When null, frames stay JSON plaintext for unkeyed URLs.
   * @param format The build this client is; passed in only by the tests about two of them.
   */
  constructor(
    readonly slug: string,
    roomKey: RoomKey | null = null,
    private readonly format: number = FORMAT,
  ) {
    this.roomKey = roomKey;
  }

  get encrypted(): boolean {
    return this.roomKey !== null;
  }

  get connectionStatus(): ConnectionStatus {
    return this.status;
  }

  /**
   * The network is back: try now rather than at the end of a backoff that may have grown
   * to fifteen seconds while it was gone.
   */
  private readonly onOnline = (): void => {
    if (this.intentionalClose || this.ws) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.reconnectAttempt = 0;
    this.openSocket();
  };

  setRoomKey(key: RoomKey | null): void {
    this.roomKey = key;
  }

  /** How to bring someone who joins up to date, and to be brought up to date on joining. */
  setSceneSync(sync: SceneSync<T>): void {
    this.sync = sync;
  }

  connect(wsUrl?: string): void {
    if (typeof window === "undefined") return;
    this.intentionalClose = false;
    this.preferredUrl = wsUrl;
    window.addEventListener("online", this.onOnline);
    this.openSocket();
    if (!this.peerSweepTimer) {
      this.peerSweepTimer = setInterval(() => this.sweepStalePeers(), PEER_SWEEP_MS);
    }
    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(() => this.sendPresence(), PRESENCE_HEARTBEAT_MS);
    }
    if (!this.linkTimer) {
      this.linkTimer = setInterval(() => this.checkLink(), LINK_CHECK_MS);
    }
  }

  private openSocket(): void {
    if (this.ws) return;
    const url = this.preferredUrl ?? this.defaultWsUrl();
    this.sessionReady = false;
    this.setStatus("connecting");
    try {
      const socket = new WebSocket(url);
      this.ws = socket;
      this.socketId = undefined;
      this.answersPings = false;
      this.pingSentAt = 0;
      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.reconnectAttempt = 0;
        this.heardAt = Date.now();
        socket.send(authFrame(relayToken() || DEV_AUTH_TOKEN));
      };
      socket.onmessage = (event) => {
        if (this.ws !== socket) return;
        this.heardAt = Date.now();
        void this.onServerFrame(event.data as string);
      };
      // Events of a socket already given up on are ignored: a new one may be open by
      // the time the old one's close arrives, and must not be taken for closed.
      socket.onclose = () => {
        if (this.ws === socket) this.lost();
      };
      socket.onerror = () => {
        // onclose follows; reconnect is scheduled there.
      };
    } catch {
      this.sessionReady = false;
      this.ws = null;
      this.setStatus("disconnected");
      if (!this.intentionalClose) this.scheduleReconnect();
    }
  }

  private async onServerFrame(raw: string): Promise<void> {
    if (this.isPong(raw)) {
      this.answersPings = true;
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    if (isAuthOk(parsed)) {
      const connId = (parsed as { conn_id?: unknown }).conn_id;
      if (typeof connId === "string") this.socketId = connId;
      this.ws?.send(subscribeFrame(this.slug));
      return;
    }
    if (isSubscribedLive(parsed)) {
      this.sessionReady = true;
      this.setStatus("connected");
      void this.flushPendingOutbound();
      const join: Extract<RealtimeMessage<T>, { type: "join" }> = {
        type: "join",
        clientId: this.profile.clientId,
        name: this.profile.name,
        color: this.profile.color,
        ...shapeField(this.profile.shape),
        ...(this.chat === null ? {} : { chat: this.chat }),
      };
      const have = this.sync?.inventory();
      if (have) {
        join.have = have;
        if (this.roomLeft(join) < 0) delete join.have;
      }
      void this.send(join);
      // A list of what we have is how the others learn of what was on its way to them as the
      // link went: without it, the copy tells them, once it is next written.
      if (this.sync && !join.have && this.joined) this.oweToCopy();
      this.joined = true;
      this.sendPresence();
      return;
    }

    // Relay/test control: `welcome` / `gone` about connections, never sealed.
    if (this.handleControl(parsed)) return;

    const payload = collabPayloadFromServerFrame(parsed);
    if (payload !== null) {
      await this.receivePayload(payload);
    }
  }

  /** The link is gone: forget who was here, say so, and try again. */
  private lost(): void {
    this.sessionReady = false;
    this.ws = null;
    // Nothing heard from anyone from here on is current: a gesture frozen mid-move
    // or a hold released meanwhile. They say it all again when we are back.
    if (this.peers.size > 0) {
      this.peers.clear();
      this.notifyPeers();
      this.notifyState();
    }
    this.setStatus("disconnected");
    if (!this.intentionalClose) this.scheduleReconnect();
  }

  /** Pings, and gives up on a link that has stopped answering — see `pingFrame`. */
  private checkLink(): void {
    const socket = this.ws;
    if (!socket || !this.sessionReady || socket.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    const waiting = this.pingSentAt > this.heardAt;
    if (waiting && this.answersPings && now - this.pingSentAt >= LINK_TIMEOUT_MS) {
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
      try {
        socket.close();
      } catch {
        // Already closing: it is being replaced either way.
      }
      this.lost();
      return;
    }
    if (!waiting) {
      socket.send(pingFrame());
      this.pingSentAt = now;
    }
  }

  private isPong(raw: string): boolean {
    if (raw === '{"type":"pong"}') return true;
    try {
      const parsed = JSON.parse(raw) as { type?: unknown };
      return parsed.type === "PONG" || parsed.type === "pong";
    } catch {
      return false;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.intentionalClose) return;
    const delay = Math.min(RECONNECT_BASE_MS * 2 ** this.reconnectAttempt, RECONNECT_MAX_MS);
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const listener of this.statusListeners) listener(next);
  }

  private defaultWsUrl(): string {
    return liveSocketUrl(relayWsUrl(), window.location.href);
  }

  /**
   * `tool`/`down` ride along only for the laser (`DrawSurface` passes them while it is
   * the active tool): an ordinary cursor's wire payload is exactly what it was before
   * either existed, which is what keeps this additive rather than a format bump.
   */
  sendCursor(x: number, y: number, tool: "laser" | "pointer" = "pointer", down = false): void {
    const cursor: Extract<RealtimeMessage<T>, { type: "cursor" }> = {
      type: "cursor",
      clientId: this.profile.clientId,
      name: this.profile.name,
      color: this.profile.color,
      ...shapeField(this.profile.shape),
      x,
      y,
      ...(tool === "laser" ? { tool, down } : {}),
    };
    // The laser is one person showing something to everyone: never paced.
    const wait =
      tool === "laser" ? 0 : this.cursorSentAt + cursorInterval(this.peers.size) - Date.now();
    if (wait <= 0) {
      this.clearCursorTimer();
      this.cursorSentAt = Date.now();
      void this.send(cursor);
      return;
    }
    // In a crowded room: the latest position waits for its turn, and replaces the one
    // that was waiting — a cursor is superseded by the next.
    this.cursorWaiting = cursor;
    this.cursorTimer ??= setTimeout(() => {
      this.cursorTimer = null;
      const waiting = this.cursorWaiting;
      this.cursorWaiting = null;
      if (!waiting) return;
      this.cursorSentAt = Date.now();
      void this.send(waiting);
    }, wait);
  }

  private clearCursorTimer(): void {
    if (this.cursorTimer) clearTimeout(this.cursorTimer);
    this.cursorTimer = null;
    this.cursorWaiting = null;
  }

  /**
   * The person renamed themselves, or chose another colour or cursor: the others are told
   * at once, with presence, and every frame from here on carries it.
   */
  setProfile(chosen: ChosenProfile): void {
    const mine = identity(chosen);
    this.profile.name = mine.name;
    this.profile.color = mine.color;
    this.profile.shape = mine.shape;
    this.profile.chosen = true;
    this.sendPresence();
  }

  /**
   * Tells `to` — someone who joined, or {@link EVERYONE} — that the stored copy now has
   * what this client had.
   */
  sendStored(to: string): void {
    void this.send({ type: "stored", clientId: this.profile.clientId, to });
  }

  /**
   * This page has a chat, and can be written to privately under `key` — or, with null, not at
   * all. Before `connect`, so that the join itself says it.
   */
  announceChat(key: string | null): void {
    this.chat = { key };
  }

  /** Says `message` to the room. Sealed like every frame; the relay sees only its kind. */
  sendChat(message: unknown): void {
    void this.send({ type: "chat", clientId: this.profile.clientId, message });
  }

  /** Sends `to`, who joined, what was said before they came. */
  sendChatSync(to: string, messages: unknown[]): void {
    void this.send({ type: "chat-sync", clientId: this.profile.clientId, to, messages });
  }

  /**
   * Sends peers a patch — as several frames when one would be over what the relay carries
   * (`roomFrames`): it drops a publish over 65,536 bytes without a word.
   */
  sendPatch(patch: ScenePatch<T>): void {
    const said = (part: ScenePatch<T>): RealtimeMessage<T> => ({
      type: "patch",
      clientId: this.profile.clientId,
      patch: part,
    });
    for (const part of roomFrames(patch, (last) => this.roomLeft(said(last)) >= 0)) {
      void this.send(said(part));
    }
  }

  /**
   * Says what this client now holds, and keeps saying it — see `PRESENCE_HEARTBEAT_MS`.
   *
   * Said once whoever is calling is done, and so after what was done to the things let go of:
   * the engine tells of a deletion's empty selection before the deletion. Heard the other way
   * round, a peer's words that waited for the scene were written on it, and the scene was
   * back, or gone for one of them only.
   */
  setClaims(claims: Claims): void {
    this.claims = claims;
    queueMicrotask(() => {
      if (this.claims === claims) this.sendPresence();
    });
  }

  get ownClaims(): Claims {
    return this.claims;
  }

  private sendPresence(): void {
    if (this.presenceTimer) {
      clearTimeout(this.presenceTimer);
      this.presenceTimer = null;
    }
    const presence: Extract<RealtimeMessage<T>, { type: "presence" }> = {
      type: "presence",
      clientId: this.profile.clientId,
      name: this.profile.name,
      color: this.profile.color,
      ...shapeField(this.profile.shape),
      claims: this.claims,
      ...(this.chat === null ? {} : { chat: this.chat }),
    };
    if (this.socketId) presence.socket = this.socketId;
    if (this.roomLeft(presence) < 0) {
      // Everything on a large board selected: as much of it as goes, and said to be a part.
      presence.claims = {};
      presence.partial = true;
      presence.claims = Object.fromEntries(
        asFarAsFits(
          Object.entries(this.claims),
          this.roomLeft(presence),
          ([id, at]) => jsonBytes(id) + 1 + jsonBytes(at),
        ),
      );
    }
    void this.send(presence);
    // Someone who joins mid-show would otherwise only learn of it at the next slide.
    if (this.presenting !== undefined) this.sendPresentFrame(this.presenting);
  }

  /**
   * Shows the others the gesture in progress. One no frame carries is not shown, and what they
   * were shown of it before it grew is taken away rather than left frozen: its commit is
   * patches, and arrives.
   */
  sendPreview(elements: T[]): void {
    const preview: RealtimeMessage<T> = {
      type: "preview",
      clientId: this.profile.clientId,
      elements,
    };
    if (this.roomLeft(preview) < 0) {
      this.sendPreviewEnd();
      return;
    }
    this.previewShown = true;
    void this.send(preview);
  }

  sendPreviewEnd(): void {
    if (!this.previewShown) return;
    this.previewShown = false;
    void this.send({ type: "preview-end", clientId: this.profile.clientId });
  }

  /** Announces the slide now showing — the frame's id, or `null` for a frame-less
   *  board's one slide. Call again on every slide change; see `presentation.ts`. */
  sendPresent(frameId: string | null): void {
    this.presenting = frameId;
    this.sendPresentFrame(frameId);
  }

  /** Whether a frame sent now goes out now, rather than into the queue for a reconnect. */
  private get live(): boolean {
    return this.ws !== null && this.sessionReady && this.ws.readyState === WebSocket.OPEN;
  }

  /**
   * A cursor for something that is in the room through this connection without being this
   * person: their own AI, drawing on the board they have open (`lib/ai/aiPointer.ts`).
   * Everyone else sees it as one more collaborator, under the name and colour given and
   * an id of its own — a cursor frame is all a peer needs to meet someone.
   *
   * Sent only while connected. Queued for a reconnect it would replace this person's own
   * waiting cursor, and by then it would point at where the AI used to be.
   */
  sendGuestCursor(
    guest: { what: string; name: string; color: string },
    x: number,
    y: number,
  ): void {
    if (!this.live) return;
    void this.send({
      type: "cursor",
      clientId: guestId(this.profile.clientId, guest.what),
      name: guest.name,
      color: guest.color,
      x,
      y,
    });
  }

  /** The guest is gone: its cursor leaves everyone's board. */
  sendGuestLeave(what: string): void {
    if (!this.live) return;
    void this.send({ type: "leave", clientId: guestId(this.profile.clientId, what) });
  }

  private sendPresentFrame(frameId: string | null): void {
    void this.send({
      type: "present",
      clientId: this.profile.clientId,
      name: this.profile.name,
      color: this.profile.color,
      frameId,
    });
  }

  sendPresentEnd(): void {
    this.presenting = undefined;
    void this.send({ type: "present-end", clientId: this.profile.clientId });
  }

  private send(msg: RealtimeMessage<T>): Promise<void> {
    const socket = this.ws;
    if (!socket || !this.sessionReady || socket.readyState !== WebSocket.OPEN) {
      if (
        msg.type === "join" ||
        msg.type === "leave" ||
        msg.type === "cursor" ||
        msg.type === "presence"
      ) {
        this.pendingOutbound = this.pendingOutbound.filter((m) => m.type !== msg.type);
      }
      this.pendingOutbound.push(msg);
      if (this.pendingOutbound.length > 64) {
        this.pendingOutbound = this.pendingOutbound.slice(-48);
      }
      return Promise.resolve();
    }
    if (
      (msg.type === "cursor" || msg.type === "preview") &&
      socket.bufferedAmount > VOLATILE_BUFFER_LIMIT
    ) {
      return Promise.resolve();
    }
    // Sealed now, in parallel with whatever is ahead; written only after it.
    const sealed = this.encodeOutbound(msg);
    this.outbound = this.outbound.then(async () => {
      const wire = await sealed;
      if (wire === null) return;
      // The socket as it was before the await: sealing is asynchronous, and a drop in
      // between left `this.ws` null — a send racing a disconnect threw an unhandled error.
      if (socket.readyState !== WebSocket.OPEN || !this.sessionReady) return;
      let payload: unknown;
      try {
        payload = JSON.parse(wire);
      } catch {
        return;
      }
      socket.send(publishFrame(this.slug, msg.type, payload));
    });
    return this.outbound;
  }

  private async flushPendingOutbound(): Promise<void> {
    const queued = this.pendingOutbound;
    this.pendingOutbound = [];
    for (const msg of queued) {
      await this.send(msg);
    }
  }

  /**
   * Collab payload as it appears inside PUBLISH / EVENT (object, not a double-encoded string).
   * Tests stringify this to assert ciphertext has no plaintext markers.
   */
  async encodeOutbound(msg: RealtimeMessage<T>): Promise<string | null> {
    const payload = await this.encodePayload(msg);
    if (payload === null) return null;
    return JSON.stringify(payload);
  }

  /** `msg` as it is said: with our build's number, when it is one of those that carry it. */
  private numbered(msg: RealtimeMessage<T>): RealtimeMessage<T> & Numbered {
    return NUMBERED.has(msg.type) ? { ...msg, format: this.format } : msg;
  }

  /** How many more bytes of JSON a frame with `msg` carries; under 0, it carries no `msg`. */
  private roomLeft(msg: RealtimeMessage<T>): number {
    return frameBytes(this.roomKey !== null) - jsonBytes(this.numbered(msg));
  }

  /** No frame carries `msg`: it is not sent, and that is counted, and said once. */
  private keepBack(msg: RealtimeMessage<T>, bytes: number): void {
    this.notCarried += 1;
    if (this.notCarried === 1) {
      console.warn(`live link: a ${msg.type} of ${bytes} bytes is more than a frame carries`);
    }
    if (msg.type === "patch" && msg.patch.elements.length > 0) this.oweToCopy();
  }

  private oweToCopy(): void {
    this.owedListeners.forEach((fn) => fn());
  }

  private async encodePayload(msg: RealtimeMessage<T>): Promise<unknown | null> {
    const said = this.numbered(msg);
    const bytes = textEncoder.encode(JSON.stringify(said));
    if (bytes.length > frameBytes(this.roomKey !== null)) {
      this.keepBack(msg, bytes.length);
      return null;
    }
    if (!this.roomKey) return said;
    try {
      return await seal(this.roomKey, bytes);
    } catch {
      return null;
    }
  }

  /** Accept a collab payload (sealed envelope or plaintext message). */
  async receiveFrame(raw: string): Promise<void> {
    if (this.isPong(raw)) {
      this.answersPings = true;
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (this.handleControl(parsed)) return;
    await this.receivePayload(parsed);
  }

  async receivePayload(parsed: unknown): Promise<void> {
    if (this.roomKey) {
      if (!isSealedEnvelope(parsed)) {
        // Keyed mode never accepts plaintext — blocks a server/network downgrade.
        return;
      }
      // Opened now, in parallel with whatever is ahead; handled only after it. Opening is
      // asynchronous, and two frames in flight can finish in either order — a cursor's
      // older position handled after its newer one sent it back where it had been.
      const opened = open(this.roomKey, parsed).catch(() => null);
      const turn = this.inbound.then(async () => {
        const plain = await opened;
        if (!plain) return;
        try {
          const msg = JSON.parse(textDecoder.decode(plain)) as RealtimeMessage<T>;
          this.handleMessage(msg);
        } catch {
          // ignore malformed inner payload
        }
      });
      this.inbound = turn;
      return turn;
    }

    if (isSealedEnvelope(parsed)) {
      // Unkeyed client cannot read sealed frames.
      return;
    }
    this.handleMessage(parsed as RealtimeMessage<T>);
  }

  /** `welcome` and `gone` — from a test relay, or mirrored when AUTH_OK names the socket. */
  private handleControl(parsed: unknown): boolean {
    if (typeof parsed !== "object" || parsed === null || "clientId" in parsed) return false;
    const { type, socket } = parsed as { type?: unknown; socket?: unknown };
    if (typeof socket !== "string") return false;
    if (type === "welcome") {
      this.socketId = socket;
      this.sendPresence();
      return true;
    }
    if (type === "gone") {
      let changed = false;
      for (const [id, peer] of this.peers) {
        if (peer.socket === socket) {
          this.forget(id);
          changed = true;
        }
      }
      if (changed) {
        this.notifyPeers();
        this.notifyState();
      }
      return true;
    }
    return false;
  }

  handleMessage(msg: RealtimeMessage<T>): void {
    // Ours, or a guest of ours (`sendGuestCursor`): the relay hands every frame back to
    // the connection that sent it.
    if (
      msg.clientId === this.profile.clientId ||
      msg.clientId.startsWith(`${this.profile.clientId}${GUEST_MARK}`)
    ) {
      return;
    }
    if (NUMBERED.has(msg.type)) {
      const theirs = formatOf(msg as Numbered);
      if (theirs > this.format) this.newerListeners.forEach((fn) => fn());
      if (theirs !== this.format && NEEDS_OUR_BUILD.has(msg.type)) {
        if (theirs < this.format) this.olderListeners.forEach((fn) => fn());
        return;
      }
    }
    if (msg.type === "cursor") {
      const laser = msg.tool === "laser" || this.peers.get(msg.clientId)?.tool === "laser";
      this.upsertPeer(msg.clientId, {
        ...identity(msg),
        x: msg.x,
        y: msg.y,
        pointed: true,
        tool: msg.tool ?? "pointer",
        down: msg.down ?? false,
      });
      // A laser's every frame is part of its trail (`peerLaser.ts`); an ordinary cursor's
      // is superseded by the next, so a crowded room's are shown once a frame.
      if (laser || this.peers.size <= SMALL_ROOM) this.notifyPeers();
      else this.notifyPeersSoon();
    } else if (msg.type === "join") {
      // Before they are met: who answers is decided among those already here.
      // Among the people: a guest's cursor is in the list beside them, and counted as one
      // it made a small room a crowded one in which nobody thought it their turn.
      const people = [...this.peers.keys()].filter((id) => !isGuest(id));
      const answers = answersJoin(this.profile.clientId, msg.clientId, people);
      this.upsertPeer(
        msg.clientId,
        withSocket({ ...identity(msg), ...chatOf(msg.chat) }, msg.socket),
      );
      this.notifyPeers();
      this.notifyState();
      // Existing members answer so the newcomer sees them without waiting for a cursor —
      // and sees what they hold, so it cannot take it. Every join, not only a stranger's:
      // someone back from a dropped connection is still known here, but no longer knows
      // anyone. Answered with presence, which is never answered, so it cannot echo.
      // In a crowded room the answers are spread out, and one answers every join that
      // arrived while it waited (`presenceReplyDelay`).
      this.answerWithPresence();
      // And with what they lack, as Excalidraw sends its scene to whoever joins: the
      // server has only what has been saved, which is not yet everything on screen here.
      // In a crowded room a few do, not everyone (`answersJoin`): a hundred copies of the
      // same scene, each relayed to all hundred, bring the newcomer nothing the first did not.
      if (answers && msg.have && this.sync) {
        const answer: Extract<RealtimeMessage<T>, { type: "sync" }> = {
          type: "sync",
          clientId: this.profile.clientId,
          to: msg.clientId,
          elements: [],
        };
        answer.elements = this.sync.missing(msg.have, this.roomLeft(answer));
        const have = this.sync.inventory();
        if (have) {
          answer.have = have;
          if (this.roomLeft(answer) < 0) delete answer.have;
        }
        void this.send(answer);
      }
      this.joinListeners.forEach((fn) => fn(msg.clientId, answers));
    } else if (msg.type === "sync") {
      if (msg.to !== this.profile.clientId) return;
      if (Array.isArray(msg.elements) && msg.elements.length > 0) {
        const patch = { elements: msg.elements };
        this.patchListeners.forEach((fn) => fn(patch));
      }
      // What we have that they lack — whatever we did while our link was down, which
      // never reached them. A patch, never answered, so it cannot echo.
      if (msg.have && this.sync) {
        const lacking = this.sync.missing(msg.have);
        if (lacking.length > 0) this.sendPatch({ elements: lacking });
      }
    } else if (msg.type === "presence") {
      this.upsertPeer(
        msg.clientId,
        withSocket(
          {
            ...identity(msg),
            // Part of what they hold says nothing of the rest: what was heard of it stands,
            // until they next say all of it.
            claims: {
              ...(msg.partial === true ? this.peers.get(msg.clientId)?.claims : undefined),
              ...msg.claims,
            },
            ...chatOf(msg.chat),
          },
          msg.socket,
        ),
      );
      this.notifyPeers();
      this.notifyState();
    } else if (msg.type === "preview") {
      if (!Array.isArray(msg.elements)) return;
      this.upsertPeer(msg.clientId, { preview: msg.elements });
      this.notifyState();
    } else if (msg.type === "preview-end") {
      const peer = this.peers.get(msg.clientId);
      if (!peer?.preview) return;
      delete peer.preview;
      this.notifyState();
    } else if (msg.type === "present") {
      if (msg.frameId !== null && typeof msg.frameId !== "string") return;
      this.upsertPeer(msg.clientId, {
        name: cleanName(msg.name) || "Guest",
        color: cleanColor(msg.color, "#1971c2"),
        presenting: msg.frameId,
      });
      this.notifyState();
    } else if (msg.type === "present-end") {
      const peer = this.peers.get(msg.clientId);
      if (peer?.presenting === undefined) return;
      delete peer.presenting;
      this.notifyState();
    } else if (msg.type === "patch") {
      this.patchListeners.forEach((fn) => fn(msg.patch));
    } else if (msg.type === "stored") {
      if (msg.to === this.profile.clientId || msg.to === EVERYONE) {
        this.storedListeners.forEach((fn) => fn(msg.clientId));
      }
    } else if (msg.type === "chat") {
      if (isGuest(msg.clientId)) return;
      this.chatListeners.forEach((fn) => fn(msg.message, msg.clientId));
    } else if (msg.type === "chat-sync") {
      if (msg.to === this.profile.clientId)
        this.chatSyncListeners.forEach((fn) => fn(msg.messages));
    } else if (msg.type === "leave") {
      this.forget(msg.clientId);
      this.notifyPeers();
      this.notifyState();
    }
  }

  /**
   * Forgets a peer who has gone, and any guest of theirs with them. A guest says its own
   * goodbye only while its owner is still connected to say it (`sendGuestLeave`), and its
   * frames carry no connection of their own for `gone` to find it by.
   */
  private forget(clientId: string): void {
    this.peers.delete(clientId);
    if (isGuest(clientId)) return;
    const theirs = `${clientId}${GUEST_MARK}`;
    for (const id of this.peers.keys()) {
      if (id.startsWith(theirs)) this.peers.delete(id);
    }
  }

  /** Updates what is known of a peer, meeting them first if need be. Any word from them is a sign of life. */
  private upsertPeer(clientId: string, update: Partial<Peer<T>>): void {
    const existing = this.peers.get(clientId);
    const peer: Peer<T> = existing ?? {
      clientId,
      name: "Guest",
      color: "#1971c2",
      x: 0,
      y: 0,
      lastActive: 0,
      claims: {},
    };
    Object.assign(peer, update, { lastActive: Date.now() });
    this.peers.set(clientId, peer);
  }

  private sweepStalePeers(): void {
    const cutoff = Date.now() - PEER_STALE_MS;
    let changed = false;
    for (const [id, peer] of this.peers) {
      if (peer.lastActive < cutoff) {
        this.peers.delete(id);
        changed = true;
      }
    }
    if (changed) {
      this.notifyPeers();
      this.notifyState();
    }
  }

  onPeers(callback: (peers: Peer<T>[]) => void): () => void {
    this.listeners.push(callback);
    callback(Array.from(this.peers.values()));
    return () => {
      this.listeners = this.listeners.filter((l) => l !== callback);
    };
  }

  /**
   * Called when what a peer holds or is doing changes — not on every cursor move, which
   * `onPeers` reports sixty times a second and which the engine has no use for.
   */
  onPeerState(callback: (peers: Peer<T>[]) => void): () => void {
    this.stateListeners.push(callback);
    callback(Array.from(this.peers.values()));
    return () => {
      this.stateListeners = this.stateListeners.filter((l) => l !== callback);
    };
  }

  onRemotePatch(callback: (patch: ScenePatch<T>) => void): () => void {
    this.patchListeners.push(callback);
    return () => {
      this.patchListeners = this.patchListeners.filter((l) => l !== callback);
    };
  }

  /**
   * Someone joined — not this client's own join, echoed back. `answers`: whether this
   * client is one of those that bring them up to date — everyone in a small room, a few in
   * a crowded one (`answersJoin`).
   */
  onJoin(callback: (clientId: string, answers: boolean) => void): () => void {
    this.joinListeners.push(callback);
    return () => {
      this.joinListeners = this.joinListeners.filter((l) => l !== callback);
    };
  }

  /** A peer says the online copy now has what it had for this client: `from`, its id. */
  onStored(callback: (from: string) => void): () => void {
    this.storedListeners.push(callback);
    return () => {
      this.storedListeners = this.storedListeners.filter((l) => l !== callback);
    };
  }

  /**
   * The room lacks something of ours that no frame will bring it, and the stored copy can:
   * once that has it, tell everyone to read it (`sendStored`) — see `owedToCopy.ts`.
   */
  onOwedToCopy(callback: () => void): () => void {
    this.owedListeners.push(callback);
    return () => {
      this.owedListeners = this.owedListeners.filter((l) => l !== callback);
    };
  }

  /**
   * Someone in the room runs a newer build than this one, told at each frame that says so:
   * `lib/reloadGate.ts` › `peerAhead`.
   */
  onNewerPeer(callback: () => void): () => void {
    this.newerListeners.push(callback);
    return () => {
      this.newerListeners = this.newerListeners.filter((l) => l !== callback);
    };
  }

  /**
   * Something an older build in the room sent was not taken: what that person draws does not
   * reach this page. Told at each such frame; saying it once is the page's.
   */
  onOlderPeer(callback: () => void): () => void {
    this.olderListeners.push(callback);
    return () => {
      this.olderListeners = this.olderListeners.filter((l) => l !== callback);
    };
  }

  /** A chat message from `from` in the room, as it arrived: untrusted, for `ChatSession.hear`. */
  onChat(callback: (message: unknown, from: string) => void): () => void {
    this.chatListeners.push(callback);
    return () => {
      this.chatListeners = this.chatListeners.filter((l) => l !== callback);
    };
  }

  /** What was said before this client came, from someone already there. Untrusted. */
  onChatSync(callback: (messages: unknown) => void): () => void {
    this.chatSyncListeners.push(callback);
    return () => {
      this.chatSyncListeners = this.chatSyncListeners.filter((l) => l !== callback);
    };
  }

  onStatus(callback: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.push(callback);
    callback(this.status);
    return () => {
      this.statusListeners = this.statusListeners.filter((l) => l !== callback);
    };
  }

  private notifyPeers(): void {
    this.cancelPeersFrame();
    const list = Array.from(this.peers.values());
    this.listeners.forEach((fn) => fn(list));
  }

  /** Tells the page of cursor moves at most once a frame: a crowded room sends hundreds a second. */
  private notifyPeersSoon(): void {
    if (this.peersFrame !== null) return;
    const run = (): void => {
      this.peersFrame = null;
      this.notifyPeers();
    };
    this.peersFrame =
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame(run)
        : setTimeout(run, 16);
  }

  private cancelPeersFrame(): void {
    if (this.peersFrame === null) return;
    if (typeof this.peersFrame === "number" && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.peersFrame);
    } else {
      clearTimeout(this.peersFrame as ReturnType<typeof setTimeout>);
    }
    this.peersFrame = null;
  }

  /** Presence, now in a small room; in a crowded one after a random wait, once for all who joined in it. */
  private answerWithPresence(): void {
    const delay = presenceReplyDelay(this.peers.size);
    if (delay <= 0) {
      this.sendPresence();
      return;
    }
    this.presenceTimer ??= setTimeout(() => {
      this.presenceTimer = null;
      this.sendPresence();
    }, delay);
  }

  private notifyState(): void {
    const list = Array.from(this.peers.values());
    this.stateListeners.forEach((fn) => fn(list));
  }

  disconnect(): void {
    this.intentionalClose = true;
    if (typeof window !== "undefined") window.removeEventListener("online", this.onOnline);
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.peerSweepTimer) {
      clearInterval(this.peerSweepTimer);
      this.peerSweepTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.linkTimer) {
      clearInterval(this.linkTimer);
      this.linkTimer = null;
    }
    this.clearCursorTimer();
    if (this.presenceTimer) {
      clearTimeout(this.presenceTimer);
      this.presenceTimer = null;
    }
    if (this.ws) {
      const socket = this.ws;
      const leave: RealtimeMessage<T> = { type: "leave", clientId: this.profile.clientId };
      // Seal is async; close only after the leave frame is queued so peers drop the cursor.
      void this.encodeOutbound(leave).then((wire) => {
        if (wire && socket.readyState === WebSocket.OPEN && this.sessionReady) {
          try {
            socket.send(publishFrame(this.slug, "leave", JSON.parse(wire)));
          } catch {
            // Closing anyway.
          }
        }
        if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
          socket.close();
        }
      });
      this.ws = null;
    }
    this.sessionReady = false;
    this.pendingOutbound = [];
    this.peers.clear();
    this.notifyPeers();
    this.notifyState();
    this.setStatus("disconnected");
  }
}

/** `update`, with the peer's connection when they said which it is. */
function withSocket<P extends object>(
  update: P,
  socket: string | undefined,
): P & { socket?: string } {
  return typeof socket === "string" ? { ...update, socket } : update;
}

export type { SealedEnvelope };
