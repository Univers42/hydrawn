/**
 * What the big screen and the phone say to each other. Everything read here came over a
 * network from the other end, so each reader takes `unknown` and gives back a message whose
 * every field it has looked at, or nothing.
 *
 * The phone sends what a person wants (`next`), never anything about the drawing.
 */
import { LATE_MS, MAX_NOTE_CHARS, type ShowState } from "./remoteRules.ts";
import { POINT_CHARS } from "./remoteCode.ts";

export type RemoteAct = "next" | "prev" | "exit";
export type OverWhy = "taken" | "closed" | "replaced" | "ended" | "update";
export type BlankScreen = "black" | "white";

/** `n` numbers what a phone asks in one session, from 1; the answer names the last dealt with. */
export type PhoneMessage =
  | { t: "here"; n: number }
  /** `seen`: the `at` the phone was showing. `since`: how long it had been, when pressed. */
  | { t: "do"; n: number; seen: number; since: number; act: RemoteAct };

export interface At {
  t: "at";
  /** Which `at` this is: a press says which one it was made on. */
  s: number;
  /** The last `n` dealt with, and whether that one came too late to be used. */
  did: number;
  late: boolean;
  show: ShowState;
  index: number;
  count: number;
  blank: BlankScreen | null;
  /** Since the show began. */
  sinceMs: number;
  /** With no show on: how long this phone stays the remote. */
  leftMs: number;
}

export type ScreenMessage =
  | { t: "number"; did: number; digits: string }
  | At
  | { t: "note"; text: string }
  | { t: "over"; why: OverWhy };

/** A frame on the relay: which phone it is from or for, in clear, and what is sealed. */
export interface Carried {
  v: 1;
  k: "phone" | "screen";
  /** The phone's one-time public key: its name on the channel. */
  p: string;
  /** The sealed session's own envelope, which the session reads. */
  f: unknown;
}

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const whole = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** Milliseconds: a clock may hand out fractions. */
const span = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const oneOf = <T extends string>(known: readonly T[], value: unknown): T | null =>
  known.find((each) => each === value) ?? null;

const ACTS: readonly RemoteAct[] = ["next", "prev", "exit"];
const WHYS: readonly OverWhy[] = ["taken", "closed", "replaced", "ended", "update"];
const SHOWS: readonly ShowState[] = ["on", "off", "busy"];
const BLANKS: readonly BlankScreen[] = ["black", "white"];
const POINT = new RegExp(`^[A-Za-z0-9_-]{${POINT_CHARS}}$`);

export function readCarried(value: unknown, from: Carried["k"]): Carried | null {
  const frame = record(value);
  if (!frame || frame.v !== 1 || frame.k !== from) return null;
  if (typeof frame.p !== "string" || !POINT.test(frame.p)) return null;
  return { v: 1, k: from, p: frame.p, f: frame.f };
}

export function readPhoneMessage(value: unknown): PhoneMessage | null {
  const msg = record(value);
  if (!msg || !whole(msg.n)) return null;
  if (msg.t === "here") return { t: "here", n: msg.n };
  const act = oneOf(ACTS, msg.act);
  if (msg.t !== "do" || !act || !whole(msg.seen) || !span(msg.since)) return null;
  return { t: "do", n: msg.n, seen: msg.seen, since: msg.since, act };
}

function readAt(msg: Record<string, unknown>): At | null {
  const { s, did, late, index, count, sinceMs, leftMs } = msg;
  const show = oneOf(SHOWS, msg.show);
  const blank = oneOf(BLANKS, msg.blank);
  if (!show || (blank === null && msg.blank !== null) || typeof late !== "boolean") return null;
  if (!whole(s) || !whole(did) || !whole(index) || !whole(count)) return null;
  if (!span(sinceMs) || !span(leftMs)) return null;
  return { t: "at", s, did, late, show, index, count, blank, sinceMs, leftMs };
}

export function readScreenMessage(value: unknown): ScreenMessage | null {
  const msg = record(value);
  if (!msg) return null;
  switch (msg.t) {
    case "number":
      return whole(msg.did) && typeof msg.digits === "string" && /^[1-9][0-9]$/.test(msg.digits)
        ? { t: "number", did: msg.did, digits: msg.digits }
        : null;
    case "at":
      return readAt(msg);
    case "note":
      return typeof msg.text === "string" && msg.text.length <= MAX_NOTE_CHARS
        ? { t: "note", text: msg.text }
        : null;
    case "over": {
      const why = oneOf(WHYS, msg.why);
      return why ? { t: "over", why } : null;
    }
    default:
      return null;
  }
}

/** An `at` as the big screen remembers it: when it went, and which show it was of. */
export interface SentAt {
  when: number;
  show: number;
}

/**
 * Whether a press spent too long on its way to be used, by the big screen's clock alone:
 * from when the `at` it was made on left, less how long the phone had had it. What is left
 * is the time the two frames travelled. A press on an `at` this session never sent, or of
 * another show, is late whatever the clock says.
 */
export function tooLate(
  press: { since: number },
  sent: SentAt | undefined,
  now: { when: number; show: number },
): boolean {
  if (!sent || sent.show !== now.show) return true;
  return now.when - sent.when - press.since > LATE_MS;
}
