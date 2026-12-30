/**
 * What the phone remote may do, where it is offered, and how long it waits for anything.
 * Plain values and plain answers, for both ends (`docs/reference/remote.md`).
 */

/**
 * Whether a drawing that was never shared is shared live before its owner's phone may be
 * its remote. **The owner of the site has not said otherwise**, so it is: an unshared
 * drawing opens no socket (`e2e/public/nothingLeaves.spec.ts`), but for the AI link he
 * allowed on 2026-12-28. His yes is this line turned to `false`, its test in
 * `remoteRules.test.ts` turned with it, and the public build's spec amended.
 */
export const REMOTE_NEEDS_SHARING = true;

/** The rule as it stands; a browser test may ask for the other answer, in development only. */
export function remoteNeedsSharing(): boolean {
  if (import.meta.env.DEV && typeof window !== "undefined") {
    const asked = (window as { __remoteNeedsSharing?: unknown }).__remoteNeedsSharing;
    if (typeof asked === "boolean") return asked;
  }
  return REMOTE_NEEDS_SHARING;
}

/** What the card asks for first: the drawing shared, or the phone's scan. */
export function firstStep(
  shared: boolean,
  needsSharing: boolean = remoteNeedsSharing(),
): "share" | "code" {
  return needsSharing && !shared ? "share" : "code";
}

/**
 * Where "Present from your phone" is offered: the public build, on a board that can be
 * shared, in a page that can seal (WebCrypto, which a browser withholds off `https://` and
 * `localhost`), and not on a phone, which would be shown a code to scan with itself.
 */
export function remoteOffered(on: {
  browser: boolean;
  collaboration: boolean;
  canSeal: boolean;
  phone: boolean;
}): boolean {
  return on.browser && on.collaboration && on.canSeal && !on.phone;
}

/** Whether a show is on for the remote to drive. */
export type ShowState = "on" | "off" | "busy";

/**
 * A video being made is a show nobody presents: a step in it would be in the film, and one
 * in a recorded play would stop the play and leave the take running with nothing to end it.
 */
export function remoteShow(now: {
  presenting: boolean;
  /** Presenting only to have the chrome out of a film's way. */
  quietly: boolean;
  filming: boolean;
  recordingThePlay: boolean;
}): ShowState {
  if (now.filming || now.recordingThePlay || (now.presenting && now.quietly)) return "busy";
  return now.presenting ? "on" : "off";
}

/** The two ends' version. Another number is told to reload, and nothing else. */
export const REMOTE_PROTO = 1;

/** An unused code. */
export const CODE_LIFE_MS = 3 * 60_000;
/** A pairing once its show has ended: an Escape by accident costs no new scan. */
export const AFTER_SHOW_MS = 2 * 60_000;
/** A pairing whose phone says nothing during a show; and a phone nobody answers. */
export const SILENCE_MS = 30 * 60_000;
/** How long the card says "connected" before it closes by itself. */
export const CHOSEN_SHOWN_MS = 1_000;

/**
 * Phones a code answers at all, and how many new ones a second. Few: each one that waits is
 * one of the ninety numbers that a slip in typing could choose.
 */
export const MAX_PHONES = 8;
export const NEW_PHONES_A_SECOND = 4;

/** The phone says "here" this often, in front. */
export const HERE_EVERY_MS = 5_000;
/** Heard from the phone within this, it is there. */
export const PHONE_QUIET_MS = 12_000;

/** What the phone does about an answer that does not come, in order. */
export const BUTTONS_OFF_MS = 1_500;
export const NEW_SESSION_MS = 4_000;
export const NOBODY_MS = 8_000;
export const NOT_ANSWERING_MS = 10_000;
export const REDIAL_MS = 12_000;
/** The phone's screen is let sleep after this long without an answer. */
export const AWAKE_MS = 2 * 60_000;

/** Between one unanswered hello and the next; the last is repeated, then the slow one. */
export const HELLO_GAPS_MS: readonly number[] = [2_000, 2_000, 3_000, 5_000];
export const HELLO_SLOW_AFTER_MS = 60_000;
export const HELLO_SLOW_MS = 10_000;

/** A press that was this long on its way is not used. */
export const LATE_MS = 3_000;

/** The longest notes read. A scene's sentence is no longer (`MAX_TEXT_LENGTH`, the contract). */
export const MAX_NOTE_CHARS = 10_000;
