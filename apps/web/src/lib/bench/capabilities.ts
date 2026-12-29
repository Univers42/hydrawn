import { BENCH_WORDS } from "./words.ts";

/**
 * What this browser has for recording and exporting a video, asked of the browser itself.
 *
 * Every answer comes from a probe the platform defines for the purpose
 * (`VideoEncoder.isConfigSupported`, `MediaRecorder.isTypeSupported`,
 * `navigator.storage.persisted`), never from the browser's name: which browser has what
 * changes with every release, and a table that guesses is wrong on the device that matters.
 *
 * Caveat: "yes" is the browser's word. `isConfigSupported` has been seen to say yes for a
 * configuration that then fails on the first frame (hardware encoders, at sizes they do
 * not really take); only an export tells. The speed half of the page runs one.
 */

export interface Capability {
  /** The row's name, from `BENCH_WORDS.rows`. */
  name: string;
  /** Yes, no, or — where the browser has no way to be asked — null. */
  has: boolean | null;
  /** What the browser said, for a row that is a fact and not a yes or no. */
  detail?: string;
}

interface Supported {
  supported?: boolean;
}

/** The globals the probes read, so a test can hand in a browser of its own. */
export interface BenchHost {
  VideoEncoder?: { isConfigSupported: (config: Record<string, unknown>) => Promise<Supported> };
  AudioEncoder?: { isConfigSupported: (config: Record<string, unknown>) => Promise<Supported> };
  MediaRecorder?: { isTypeSupported: (type: string) => boolean };
  requestIdleCallback?: unknown;
  navigator: {
    userAgent: string;
    hardwareConcurrency?: number;
    deviceMemory?: number;
    wakeLock?: unknown;
    storage?: { persisted?: () => Promise<boolean> };
  };
  screen: { width: number; height: number };
  devicePixelRatio: number;
}

/** The size and rate a video is asked at: what an export of a 16:9 scene is made at. */
const VIDEO = { width: 1920, height: 1080, framerate: 30, bitrate: 6_000_000 };
const SOUND = { sampleRate: 48_000, numberOfChannels: 1, bitrate: 64_000 };

async function encodes(
  encoder: BenchHost["VideoEncoder"],
  config: Record<string, unknown>,
): Promise<boolean | null> {
  if (!encoder) return false;
  try {
    return (await encoder.isConfigSupported(config)).supported === true;
  } catch {
    // A codec string this browser does not know.
    return false;
  }
}

function records(host: BenchHost, type: string): boolean {
  try {
    return host.MediaRecorder?.isTypeSupported(type) ?? false;
  } catch {
    return false;
  }
}

async function persisted(host: BenchHost): Promise<boolean | null> {
  const ask = host.navigator.storage?.persisted;
  if (!ask) return null;
  try {
    return await ask.call(host.navigator.storage);
  } catch {
    return null;
  }
}

export async function capabilities(host: BenchHost): Promise<Capability[]> {
  const rows = BENCH_WORDS.rows;
  const video = (codec: string) => encodes(host.VideoEncoder, { ...VIDEO, codec });
  const sound = (codec: string) => encodes(host.AudioEncoder, { ...SOUND, codec });
  const memory = host.navigator.deviceMemory;
  return [
    { name: rows.videoH264, has: await video("avc1.640028") },
    { name: rows.audioAac, has: await sound("mp4a.40.2") },
    { name: rows.videoVp9, has: await video("vp09.00.10.08") },
    { name: rows.videoVp8, has: await video("vp8") },
    { name: rows.audioOpus, has: await sound("opus") },
    { name: rows.recordMp4, has: records(host, "video/mp4") },
    { name: rows.recordWebm, has: records(host, "video/webm") },
    { name: rows.recordVoiceOpus, has: records(host, "audio/webm;codecs=opus") },
    { name: rows.recordVoiceMp4, has: records(host, "audio/mp4") },
    { name: rows.wakeLock, has: host.navigator.wakeLock !== undefined },
    { name: rows.persistent, has: await persisted(host) },
    { name: rows.idle, has: host.requestIdleCallback !== undefined },
    {
      name: rows.screen,
      has: null,
      detail: `${host.screen.width} × ${host.screen.height}, ×${host.devicePixelRatio}`,
    },
    {
      name: rows.cores,
      has: null,
      detail: String(host.navigator.hardwareConcurrency ?? BENCH_WORDS.unknown),
    },
    {
      name: rows.memory,
      has: null,
      detail: memory === undefined ? BENCH_WORDS.unknown : `${memory} GB or more`,
    },
    { name: rows.browser, has: null, detail: host.navigator.userAgent },
  ];
}

/** A row's answer as the page writes it. */
export function answer(row: Capability): string {
  if (row.detail !== undefined) return row.detail;
  if (row.has === null) return BENCH_WORDS.unknown;
  return row.has ? BENCH_WORDS.yes : BENCH_WORDS.no;
}
