import { MAX_SCENE_HOLD_MS, MAX_SOUND_DATA_URL_LENGTH } from "@drawnosaurus/contract";
import type { SceneVoice } from "@osionos/draw-engine/types";
import { encodeEnv, envelopeOf, gainFor, trimmedToSpeech } from "./envelope.ts";

/**
 * A sound file — a take just recorded, or any audio file she brings in — made into what
 * a scene keeps: the bytes as a `data:audio/…` URL (`sound`), and what was measured of
 * them (`scene.voice`: how long, how loud every 20 ms, the gain that levels it, and the
 * two ends its speech lies between).
 *
 * **The file is kept as it came.** Nothing is re-encoded: a take is already 32 kbit/s
 * (`voiceRecorder.ts`), and a file brought in is whatever it is, up to what one element
 * may carry. Levelling is a number, not a new file — the gain every player and the
 * exporter apply (`scene.voice.gain`).
 *
 * Decoding is the browser's (`decodeAudioData` reads whatever it plays: Opus, AAC, MP3,
 * WAV, FLAC…) and is handed in, so everything here is a unit test.
 */

/** A file decoded: its length and its samples, a channel each. */
export interface Decoded {
  sampleRate: number;
  channels: Float32Array[];
}

/** Why a file did not become a voice. */
export type ClipRefusal =
  /** The browser could not decode it: not a sound it knows. */
  | "unreadable"
  /** Longer than a scene may be. */
  | "too-long"
  /** More bytes than one scene may carry. */
  | "too-large";

export type Measured =
  { ok: true; sound: string; voice: SceneVoice } | { ok: false; why: ClipRefusal };

/** As much of a `Blob` as this reads. */
export interface SoundFile {
  type: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface ClipDeps {
  decode: (bytes: ArrayBuffer) => Promise<Decoded>;
  /** A new take's id: never one used before on this drawing. */
  id: () => string;
}

/**
 * The type a file is kept as: `audio/…` with no parameters, as the contract's pattern
 * asks. A recorder's `audio/webm;codecs=opus` loses its codec list; a sound that came
 * labelled as a video container (`video/mp4` for an `.m4a`, on some systems) is the same
 * container; anything else is kept under a name that claims nothing. The decoder reads
 * the bytes, not this.
 */
export function keptType(type: string): string {
  const plain = (type.split(";")[0] ?? "").trim().toLowerCase();
  const [family, kind = ""] = plain.split("/");
  if (!/^[a-z0-9.+-]+$/.test(kind)) return "audio/x-unknown";
  if (family === "audio") return plain;
  if (family === "video" && ["webm", "mp4", "ogg"].includes(kind)) return `audio/${kind}`;
  return "audio/x-unknown";
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  // In slices: an argument list of megabytes overflows the stack.
  for (let at = 0; at < bytes.byteLength; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

/** Every channel as one: what a voice is measured on. */
export function mixedDown(channels: readonly Float32Array[]): Float32Array {
  const [first] = channels;
  if (!first) return new Float32Array(0);
  if (channels.length === 1) return first;
  const mono = new Float32Array(first.length);
  for (const channel of channels) {
    for (let i = 0; i < mono.length; i++) mono[i]! += (channel[i] ?? 0) / channels.length;
  }
  return mono;
}

/** `file` as a scene's voice, or why it cannot be one. */
export async function measureClip(file: SoundFile, deps: ClipDeps): Promise<Measured> {
  const bytes = await file.arrayBuffer();
  const sound = `data:${keptType(file.type)};base64,${toBase64(new Uint8Array(bytes))}`;
  if (sound.length > MAX_SOUND_DATA_URL_LENGTH) return { ok: false, why: "too-large" };
  let decoded: Decoded;
  try {
    // A copy: decoding takes the buffer it is given, and the bytes are already kept above.
    decoded = await deps.decode(bytes.slice(0));
  } catch {
    return { ok: false, why: "unreadable" };
  }
  const samples = mixedDown(decoded.channels);
  const ms = Math.round((samples.length / decoded.sampleRate) * 1000);
  if (!Number.isFinite(ms) || ms < 1) return { ok: false, why: "unreadable" };
  if (ms > MAX_SCENE_HOLD_MS) return { ok: false, why: "too-long" };
  const env = envelopeOf(samples, decoded.sampleRate);
  const gain = gainFor(samples);
  const trim = trimmedToSpeech(env, ms);
  const voice: SceneVoice = { id: deps.id(), ms, env: encodeEnv(env) };
  if (gain !== 100) voice.gain = gain;
  if (trim.from !== null) voice.from = trim.from;
  if (trim.to !== null) voice.to = trim.to;
  return { ok: true, sound, voice };
}

/** A take's id: 96 random bits, in the letters an id may be made of. */
export function newTakeId(random: (bytes: Uint8Array) => Uint8Array): string {
  return Array.from(random(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

/** A `data:` URL's bytes, for the decoder. `null` for one that is not base64. */
export function soundBytes(sound: string): ArrayBuffer | null {
  const comma = sound.indexOf(",");
  if (comma < 0 || !sound.slice(0, comma).endsWith(";base64")) return null;
  let binary: string;
  try {
    binary = atob(sound.slice(comma + 1));
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
