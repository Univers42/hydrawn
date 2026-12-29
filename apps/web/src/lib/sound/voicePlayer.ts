/**
 * Hearing a scene's voice with its scene: when the scene is played, and on a moment
 * looked at from the slider.
 *
 * **The scene's clock is the engine's and the player's** (`draw-chrome/scenePlayer.ts`,
 * `video/scrub.ts`); this has no clock of its own to drift on. It is told, each frame,
 * which scene is on the board and how far in (`follow`), and makes the sound agree: the
 * part of the take between its trimmed ends is laid at the scene's first moment
 * (`engine.scenePlan` › `voice`), so at moment `t` of the scene the take is `t` into that
 * part.
 *
 * - The clock **moves on**: the voice plays, started at the place the clock is.
 * - The clock **stands** — a pause, a flight between scenes, a scene held while the next
 *   one's pictures decode: the voice stops, and starts again from the right place when
 *   the clock moves.
 * - The clock **jumps** — or the sound has drifted from it by more than
 *   {@link DRIFT_MS}: the voice is started again where the clock is.
 * - Another scene: the voice of the one before ends. A voice longer than its scene — a
 *   typed hold shorter than the take — is cut with the scene.
 *
 * Pure and injected: the decoded clips and the loudspeaker come from outside
 * (`voiceBank.ts`, `browserVoice.ts`), so every state is a unit test.
 */

/** A scene's voice, decoded and ready to play. */
export interface VoiceClip {
  /** The decoded take: an `AudioBuffer` in a browser. */
  buffer: unknown;
  /** The part of the take that is played, in milliseconds of the take. */
  fromMs: number;
  toMs: number;
  /** What it is played at: 1 as recorded. */
  gain: number;
}

/** A sound that is playing: stopping it is all there is to do to it. */
export interface Playing {
  stop(): void;
}

export interface VoicePlayerDeps {
  /** The voice of scene `frameId`, when it has one that is decoded. */
  clip: (frameId: string) => VoiceClip | null;
  /**
   * Starts `clip` now, `offsetMs` into the part of it that is played, for at most
   * `forMs`; all of what is left when `forMs` is not given.
   */
  start: (clip: VoiceClip, offsetMs: number, forMs?: number) => Playing;
  now: () => number;
}

/** How far the sound may be from the scene's clock before it is started again. */
export const DRIFT_MS = 120;
/** How much of the voice is heard at a moment looked at from the slider. */
export const BLIP_MS = 400;

export class VoicePlayer {
  /** While true nothing is played: a take is being recorded, and it must not hear itself. */
  muted = false;

  private last: { frameId: string; tMs: number } | null = null;
  private playing: {
    frameId: string;
    sound: Playing;
    /** Where in the scene the sound was started, and when. */
    fromT: number;
    at: number;
  } | null = null;

  constructor(private readonly deps: VoicePlayerDeps) {}

  /** The scene `frameId` is on the board, `tMs` after it began. Called once a frame. */
  follow(frameId: string, tMs: number): void {
    const before = this.last;
    this.last = { frameId, tMs };
    if (this.playing && this.playing.frameId !== frameId) this.silence();
    if (before?.frameId !== frameId) {
      // A scene is entered at its first moment, its clock not yet running.
      return;
    }
    if (tMs === before.tMs) {
      // The clock stands: a pause, a flight, a scene held.
      this.silence();
      return;
    }
    if (this.playing) {
      const heard = this.playing.fromT + (this.deps.now() - this.playing.at);
      if (tMs > before.tMs && Math.abs(heard - tMs) <= DRIFT_MS) return;
      this.silence();
    }
    this.startAt(frameId, tMs);
  }

  /** A moment looked at from the slider: a short piece of the voice from there. */
  blip(frameId: string, tMs: number): void {
    this.silence();
    this.last = null;
    this.startAt(frameId, tMs, BLIP_MS);
  }

  private startAt(frameId: string, tMs: number, forMs?: number): void {
    if (this.muted) return;
    const clip = this.deps.clip(frameId);
    if (!clip || tMs < 0 || tMs >= clip.toMs - clip.fromMs) return;
    this.playing = {
      frameId,
      sound: this.deps.start(clip, tMs, forMs),
      fromT: tMs,
      at: this.deps.now(),
    };
  }

  private silence(): void {
    this.playing?.sound.stop();
    this.playing = null;
  }

  /** The clocks stopped: nothing is heard until one moves again. */
  hold(): void {
    this.silence();
  }

  /** The show is over, or was left: nothing is heard, and nothing is remembered. */
  stop(): void {
    this.silence();
    this.last = null;
  }
}
