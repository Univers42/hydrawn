import type { FilmCan } from "../export/encoders.ts";
import { BENCH_WORDS } from "./words.ts";

/**
 * What this browser has for recording and exporting a video, asked of the browser itself.
 *
 * Never from its name: which browser has what changes with every release, and a table that
 * guesses is wrong on the device that matters. **The encoders are not even asked, but
 * tried** (`export/encoders.ts` › `filmCan`, which Download goes by too): a browser's
 * `isConfigSupported` has said yes to VP9 and then refused the first picture, and this page
 * said yes to what Download, on the same browser, said it could not do.
 *
 * Caveat: for the rest — the recorder's formats — "yes" is the browser's word.
 */

export interface Capability {
  /** The row's name, from `BENCH_WORDS.rows`. */
  name: string;
  /** Yes, no, or — where the browser has no way to be asked — null. */
  has: boolean | null;
  /** What the browser said, for a row that is a fact and not a yes or no. */
  detail?: string;
}

/** The globals the probes read, so a test can hand in a browser of its own. */
export interface BenchHost {
  MediaRecorder?: { isTypeSupported: (type: string) => boolean };
  requestIdleCallback?: unknown;
  navigator: {
    userAgent: string;
    hardwareConcurrency?: number;
    deviceMemory?: number;
    wakeLock?: unknown;
    mediaDevices?: unknown;
    storage?: { persisted?: () => Promise<boolean> };
  };
  screen: { width: number; height: number };
  devicePixelRatio: number;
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

/** Whether the browser records a video as it plays, and a voice. */
export function recorders(host: BenchHost): { video: boolean; voice: boolean } {
  return {
    video: ["video/mp4", "video/webm"].some((type) => records(host, type)),
    // And a microphone to be asked for: a page not served over https has none.
    voice:
      host.navigator.mediaDevices !== undefined &&
      ["audio/webm;codecs=opus", "audio/mp4"].some((type) => records(host, type)),
  };
}

/** The table's rows, `can` being what the browser was seen to encode. */
export async function capabilities(host: BenchHost, can: FilmCan): Promise<Capability[]> {
  const rows = BENCH_WORDS.rows;
  const memory = host.navigator.deviceMemory;
  return [
    { name: rows.videoH264, has: can.mp4.pictures },
    { name: rows.audioAac, has: can.mp4.sound },
    { name: rows.videoWebm, has: can.webm.pictures },
    { name: rows.audioOpus, has: can.webm.sound },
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
