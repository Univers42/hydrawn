/**
 * What is measured of a take once, when it is recorded or brought in: how loud it is
 * every 20 ms, what gain brings it to the level of every other take, and where the
 * speech in it starts and ends.
 *
 * The envelope is kept on the scene (`scene.voice.env`, `engine/…/scene/voice.rs`): the
 * waveform in the panel is drawn from it without decoding the sound again, and a mouth
 * can later open to it. Everything here is arithmetic on samples already decoded; the
 * decoding is the browser's (`clip.ts`).
 *
 * Pure: samples in, numbers out.
 */

/** How much sound one value of the envelope stands for: the engine's `ENV_STEP_MS`. */
export const ENV_STEP_MS = 20;

/**
 * The peak every take is brought to: 0.89 of full scale, one decibel under it, so the
 * loudest moment of the loudest take does not clip when a film's sounds are mixed.
 */
export const LEVEL_TARGET = 0.89;
/** The contract's bounds on a take's gain, in percent (`MIN_VOICE_GAIN`, `MAX_VOICE_GAIN`). */
export const MIN_GAIN = 10;
export const MAX_GAIN = 800;
/** A peak under this is silence: turning it up would only turn up the room. */
const SILENCE_PEAK = 1e-4;

/** An envelope value at or under this is not speech. Of 255: about 2 % of full scale. */
const SPEECH_FLOOR = 6;
/** What is kept of the quiet on each side of the speech, so no word is clipped. */
const BREATH_MS = 100;
/** A take is trimmed only where at least this much quiet would go. */
const WORTH_TRIMMING_MS = 150;

/**
 * How loud `samples` are every {@link ENV_STEP_MS}: the root mean square of each stretch,
 * as a byte — 255 is full scale. The last value covers whatever is left.
 */
export function envelopeOf(samples: Float32Array, sampleRate: number): Uint8Array {
  const step = Math.max(1, Math.round((sampleRate * ENV_STEP_MS) / 1000));
  const env = new Uint8Array(Math.ceil(samples.length / step));
  for (let at = 0; at < env.length; at++) {
    const end = Math.min(samples.length, (at + 1) * step);
    let sum = 0;
    for (let i = at * step; i < end; i++) sum += samples[i]! * samples[i]!;
    const rms = Math.sqrt(sum / (end - at * step));
    env[at] = Math.min(255, Math.round(rms * 255));
  }
  return env;
}

/** The envelope as the text a scene keeps: base64. */
export function encodeEnv(env: Uint8Array): string {
  let binary = "";
  for (let at = 0; at < env.length; at += 0x8000) {
    binary += String.fromCharCode(...env.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

/** The envelope back from its text; nothing for a text that is not one. */
export function decodeEnv(text: string): Uint8Array {
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    return new Uint8Array(0);
  }
  const env = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) env[i] = binary.charCodeAt(i);
  return env;
}

/**
 * The gain, in percent, that brings the loudest sample of `samples` to
 * {@link LEVEL_TARGET}: every take then plays at one level, whoever recorded it and on
 * whatever microphone. Inside the contract's bounds, and 100 for silence.
 */
export function gainFor(samples: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const level = Math.abs(samples[i]!);
    if (level > peak) peak = level;
  }
  if (peak < SILENCE_PEAK) return 100;
  return Math.min(MAX_GAIN, Math.max(MIN_GAIN, Math.round((LEVEL_TARGET / peak) * 100)));
}

/**
 * The envelope as at most `count` bars for a waveform, each the loudest value under it as
 * a share of the take's loudest: a quiet take still shows its shape.
 */
export function bars(env: Uint8Array, count: number): number[] {
  const wide = Math.min(Math.max(0, Math.floor(count)), env.length);
  if (wide === 0) return [];
  let loudest = 0;
  for (const value of env) loudest = Math.max(loudest, value);
  const out: number[] = [];
  for (let bar = 0; bar < wide; bar++) {
    const from = Math.floor((bar * env.length) / wide);
    const to = Math.max(from + 1, Math.floor(((bar + 1) * env.length) / wide));
    let top = 0;
    for (let at = from; at < to; at++) top = Math.max(top, env[at]!);
    out.push(loudest === 0 ? 0 : top / loudest);
  }
  return out;
}

/**
 * Where a take of `ms` is trimmed to when it is kept: the quiet before the first word and
 * after the last goes, but for a breath. `null` is the take's own end — where there is
 * too little quiet to be worth it, or no speech at all.
 */
export function trimmedToSpeech(
  env: Uint8Array,
  ms: number,
): { from: number | null; to: number | null } {
  let first = 0;
  while (first < env.length && env[first]! <= SPEECH_FLOOR) first++;
  if (first === env.length) return { from: null, to: null };
  let last = env.length - 1;
  while (last > first && env[last]! <= SPEECH_FLOOR) last--;
  const from = first * ENV_STEP_MS - BREATH_MS;
  const to = (last + 1) * ENV_STEP_MS + BREATH_MS;
  return {
    from: from >= WORTH_TRIMMING_MS - BREATH_MS && from > 0 ? from : null,
    to: ms - to >= WORTH_TRIMMING_MS - BREATH_MS && to < ms ? to : null,
  };
}
