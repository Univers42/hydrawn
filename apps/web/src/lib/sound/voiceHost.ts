import type { VoiceFacts } from "@osionos/draw-engine/types";
import type { SoundFile } from "./clip.ts";
import type { VoiceState } from "./voiceSession.ts";

/**
 * What the panel's voice rows are handed: the voices the scenes have, where a take is at,
 * and what each button does. One shape for the desktop's Scene section, the Voice step of
 * the board tab, a phone's sheet and a tablet's popover, so they cannot drift apart.
 *
 * Whoever holds the board (`DrawSurface.svelte`) makes it; the rows only show and forward.
 */
export interface SceneVoiceHost {
  /** Every scene's voice, as the engine lists them (`engine.sceneVoices`). */
  voices: readonly VoiceFacts[];
  /** The take under way, or at rest (`voiceSession.ts`). */
  state: VoiceState;
  /** Whether this browser can record sound at all; a file can be brought in either way. */
  canRecord: boolean;
  /** Scenes with no voice for which this browser keeps a take: it can be put back. */
  offers: readonly string[];
  /** The scene being played where it stands, to hear it; `null` when none is. */
  listening: string | null;
  onRecord: (frameId: string) => void;
  onStop: () => void;
  onCancel: () => void;
  onBringIn: (frameId: string, file: SoundFile) => void;
  onRemove: (frameId: string) => void;
  /** Trims to the part between `from` and `to`; `null` is the take's own end. */
  onTrim: (frameId: string, from: number | null, to: number | null) => void;
  /** Plays the scene where it stands, or stops it. */
  onListen: (frameId: string) => void;
  onPutBack: (frameId: string) => void;
  onDismiss: () => void;
  /**
   * The row was pressed for something that will lead to sound: the loudspeaker is made
   * ready inside that press (`BrowserVoice.wake`). The file picker's button calls it, since
   * the picking itself is no press of hers.
   */
  onWake: () => void;
}

/** The file types the "Bring in a sound" picker offers. Whatever the browser decodes is taken. */
export const SOUND_FILE_TYPES = "audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.webm,.flac";

/** The voice of scene `frameId`, when it has one. */
export function voiceFor(voices: readonly VoiceFacts[], frameId: string): VoiceFacts | null {
  return voices.find((voice) => voice.frameId === frameId) ?? null;
}

/**
 * What the voices weigh, in bytes: what they add to a save and take of a shared drawing's
 * room. A sound is kept as base64 on its scene and stored as its bytes, three quarters of
 * that.
 */
export function voicesWeight(voices: readonly VoiceFacts[]): number {
  return Math.round(voices.reduce((sum, voice) => sum + voice.chars, 0) * 0.75);
}

/**
 * The two ends a trim slider's pair of values means, for a take of `ms`: inside the take,
 * the start before the end by at least `gap`, and `null` for an end that is the take's
 * own.
 */
export function trimEnds(
  from: number,
  to: number,
  ms: number,
  gap = 100,
): { from: number | null; to: number | null } {
  const start = Math.min(Math.max(0, Math.round(from)), Math.max(0, ms - gap));
  const end = Math.max(Math.min(ms, Math.round(to)), start + gap);
  return { from: start <= 0 ? null : start, to: end >= ms ? null : end };
}
