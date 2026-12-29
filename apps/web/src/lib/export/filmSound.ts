import type { FilmPlan } from "./videoExport.ts";

/**
 * The film's sound: each scene's voice, laid at the scene's first picture.
 *
 * No two voices are ever heard at once — a voice belongs to a scene, and is cut where its
 * scene is — so there is nothing to mix: the film's sound is one scene's samples after
 * another's, and silence. It is made a scene at a time, because decoded sound is large (a
 * minute of it is eleven megabytes a channel) and a film is as long as she likes.
 *
 * A picture is a whole number of samples at every rate a film has (`FILM_RATES` divide
 * 48,000), so a scene's sound begins on the sample its first picture does and the two never
 * drift, however many scenes there are.
 *
 * Pure: the decoder is handed in (`boardExport.ts`), and what comes out is samples.
 */

/** What everything is decoded to and encoded at. */
export const SOUND_RATE = 48_000;
/** Two, the same in both for a voice: what every site and player expects of a video. */
export const SOUND_CHANNELS = 2;

/** A scene's voice decoded at {@link SOUND_RATE}, and which part of it is heard, how loud. */
export interface FilmClip {
  channels: Float32Array[];
  fromMs: number;
  toMs: number;
  gain: number;
}

/** A stretch of the film's sound, in samples: scene `index`'s, or nobody's. */
export interface SoundSpan {
  index: number | null;
  from: number;
  to: number;
}

/** The whole of the film's sound from its first sample to its last, in stretches. */
export function soundSpans(
  plan: FilmPlan,
  fps: number,
  voiced: (index: number) => boolean,
): SoundSpan[] {
  const sample = (picture: number): number => Math.round((picture * SOUND_RATE) / fps);
  const spans: SoundSpan[] = [];
  const add = (index: number | null, from: number, to: number): void => {
    if (to <= from) return;
    const last = spans.at(-1);
    if (last && last.index === null && index === null) last.to = to;
    else spans.push({ index, from, to });
  };
  let at = 0;
  plan.spans.forEach(({ from, to }, index) => {
    if (!voiced(index)) return;
    add(null, at, sample(from));
    add(index, sample(from), sample(to));
    at = sample(to);
  });
  add(null, at, sample(plan.shots.length));
  return spans;
}

/** `length` samples of a scene that begins with `clip`, a channel each. */
export function sceneSound(clip: FilmClip, length: number): Float32Array[] {
  const [first] = clip.channels;
  const from = Math.max(0, Math.round((clip.fromMs * SOUND_RATE) / 1000));
  const heard = Math.round(((clip.toMs - clip.fromMs) * SOUND_RATE) / 1000);
  return Array.from({ length: SOUND_CHANNELS }, (_, channel) => {
    const out = new Float32Array(length);
    const source = clip.channels[channel] ?? first;
    if (!source) return out;
    const most = Math.min(length, heard, source.length - from);
    for (let i = 0; i < most; i++) {
      // Held to what a file can say: a quiet take turned up may pass it on a loud word.
      out[i] = Math.min(1, Math.max(-1, source[from + i]! * clip.gain));
    }
    return out;
  });
}

/** How many samples are handed over at once: a quarter of a second. */
const PIECE = SOUND_RATE / 4;

/**
 * Makes the film's sound and hands it over in pieces, in order, with nothing missing
 * between two. `clip` decodes one scene's voice, or says it cannot be: those scenes are
 * silent, and are handed back.
 */
export async function makeSound(
  spans: readonly SoundSpan[],
  clip: (index: number) => Promise<FilmClip | null>,
  piece: (channels: Float32Array[], at: number) => Promise<void> | void,
  cancelled: () => boolean = () => false,
): Promise<number[]> {
  const unheard: number[] = [];
  for (const span of spans) {
    const voice = span.index === null ? null : await clip(span.index);
    if (span.index !== null && !voice) unheard.push(span.index);
    const length = span.to - span.from;
    const sound = voice ? sceneSound(voice, length) : null;
    for (let at = 0; at < length; at += PIECE) {
      if (cancelled()) return unheard;
      const size = Math.min(PIECE, length - at);
      await piece(
        sound
          ? sound.map((channel) => channel.slice(at, at + size))
          : Array.from({ length: SOUND_CHANNELS }, () => new Float32Array(size)),
        span.from + at,
      );
    }
  }
  return unheard;
}
