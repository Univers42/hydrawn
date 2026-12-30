import type { CameraLike } from "../draw-chrome/camera.ts";
import type { PlayerScene } from "../draw-chrome/scenePlayer.ts";
import { tidyAvcC } from "./codecs.ts";
import { STALL_MS, room } from "./encoderQueue.ts";
import {
  bytesOf,
  pictureEncoder,
  soundEncoder,
  SoundLine,
  type Container,
  type SoundEncoder,
} from "./encoders.ts";
import { makeSound, soundSpans, type FilmClip } from "./filmSound.ts";
import { GIF_RATE, GifHistogram, GifStream } from "./gif.ts";
import { muxMp4, type Mp4Frame } from "./mp4.ts";
import {
  filmFitOf,
  filmFlights,
  planFilm,
  renderFilm,
  type FilmPlan,
  type Taken,
} from "./videoExport.ts";
import { muxWebm } from "./webm.ts";

/**
 * The export over the real browser: the board's canvas taken over by the engine, a picture
 * at a time, and what is on it handed to an encoder.
 *
 * What a picture is — its size, the scene fitted to it, its paper — is the engine's
 * (`engine.beginFilm`). What is here is the order: **the sound first, then the pictures,
 * then the file.** Everything that can refuse does so before the first picture is taken:
 * an encoder that is not there, a voice that cannot be read.
 *
 * `e2e/videoExport.spec.ts` and `e2e/filmFiles.spec.ts` are what run it.
 */

export type FilmFormat = Container | "gif";

/** A key picture this often at least, so a player can seek to within it. */
const KEY_EVERY_MS = 2000;

/** What the film is asked of: the engine's own film calls, and the readiness of a scene. */
export interface FilmEngine {
  beginFilm(width: number, height: number): void;
  filmFit(frameId: string, width: number, height: number): CameraLike | null;
  filmScene(frameId: string, tMs: number, showMs: number): boolean;
  filmFlight(from: string, to: string, at: number, camera: CameraLike, showMs: number): boolean;
  paintFilm(): void;
  endFilm(): void;
  sceneReady(frameId: string): boolean;
}

export interface FilmJob {
  format: FilmFormat;
  width: number;
  height: number;
  /** Pictures a second. Not read for a GIF. */
  rate: number;
  scenes: readonly PlayerScene[];
  engine: FilmEngine;
  /** The board's canvas: what the engine paints. */
  canvas: HTMLCanvasElement;
  /**
   * Scene `index`'s voice, decoded, or `null` when this browser cannot read it. Asked only
   * of the scenes `voiced` names. Unset: the film has no sound, and is said to have none.
   */
  sound?: { voiced: (index: number) => boolean; clip: (index: number) => Promise<FilmClip | null> };
  /** Goes on without the voices that cannot be read, instead of stopping to say so. */
  withoutUnheard?: boolean;
  onProgress: (fraction: number) => void;
  cancelled: () => boolean;
}

export type Filmed =
  | { kind: "made"; blob: Blob; ext: FilmFormat; durationMs: number }
  | { kind: "cancelled" }
  /** Before the first picture: this browser has no encoder for these. */
  | { kind: "no-encoder"; of: "pictures" | "sound" }
  /** Before the first picture: the voices of these scenes cannot be read. */
  | { kind: "unheard"; scenes: number[] };

/** An encoder's bytes as a blob's part: each file is built in an array of its own. */
const whole = (bytes: Uint8Array): ArrayBuffer => bytes.buffer as ArrayBuffer;

/** A moment's rest that lets the page paint and be pressed, without a timer's four milliseconds. */
function breathe(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

const rest = (waiting: boolean): Promise<void> =>
  waiting ? new Promise((resolve) => setTimeout(resolve, 16)) : breathe();

/** The film's sound as packets, or the scenes whose voice cannot be read. */
async function encodedSound(
  job: FilmJob,
  plan: FilmPlan,
  encoder: SoundEncoder,
): Promise<{ packets: { data: Uint8Array; samples: number }[]; unheard: number[] }> {
  const { sound } = job;
  if (!sound) return { packets: [], unheard: [] };
  const line = new SoundLine(encoder.config);
  try {
    const unheard = await makeSound(
      soundSpans(plan, job.rate, sound.voiced),
      sound.clip,
      (channels) => line.add(channels),
      job.cancelled,
    );
    if (job.cancelled() || (unheard.length > 0 && !job.withoutUnheard)) {
      return { packets: [], unheard };
    }
    return { packets: await line.finish(encoder.lead), unheard };
  } finally {
    line.close();
  }
}

/** Makes the film. Throws what the browser's encoder throws part way. */
export async function exportFilm(job: FilmJob): Promise<Filmed> {
  job.engine.beginFilm(job.width, job.height);
  try {
    return job.format === "gif" ? await exportGif(job) : await exportVideo(job, job.format);
  } finally {
    job.engine.endFilm();
  }
}

/** The film planned at `fps`, and the loop that takes its pictures. */
function filming(job: FilmJob, fps: number) {
  const { engine, scenes } = job;
  const fits = scenes.map((scene) => filmFitOf(engine, scene.frameId, job));
  const wayTo = filmFlights((index) => fits[index]!, job);
  const plan = planFilm(scenes, fps, (_from, to) => wayTo(to).durationMs);
  const render = (
    take: (picture: Taken) => Promise<void> | void,
    onProgress: (fraction: number) => void,
  ): Promise<boolean> =>
    renderFilm(plan, fps, {
      wayTo,
      showScene: (index, tMs, showMs) => {
        engine.filmScene(scenes[index]!.frameId, tMs, showMs);
        engine.paintFilm();
      },
      showFlight: (index, at, camera, showMs) => {
        engine.filmFlight(scenes[index - 1]!.frameId, scenes[index]!.frameId, at, camera, showMs);
        engine.paintFilm();
      },
      ready: (index) => engine.sceneReady(scenes[index]!.frameId),
      take,
      rest,
      onProgress,
      cancelled: job.cancelled,
    });
  return { plan, render };
}

async function exportGif(job: FilmJob): Promise<Filmed> {
  const { width, height, canvas } = job;
  const { plan, render } = filming(job, GIF_RATE);
  // Read back at every picture, which the board's own canvas is not kept for.
  const mirror = Object.assign(document.createElement("canvas"), { width, height });
  const context = mirror.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("this browser gave no canvas to export onto");
  const pixels = (): Uint8ClampedArray => {
    context.drawImage(canvas, 0, 0);
    return context.getImageData(0, 0, width, height).data;
  };
  // Twice: once to learn the colours, once to write the frames with them. Playback is
  // deterministic, so both passes are the same pictures (`gif.ts` › `GifStream`).
  const histogram = new GifHistogram();
  const counted = await render(
    () => histogram.add(pixels()),
    (fraction) => job.onProgress(fraction / 2),
  );
  if (!counted) return { kind: "cancelled" };
  const stream = new GifStream(width, height, histogram.palette());
  const written = await render(
    () => stream.add({ rgba: pixels(), delayMs: 1000 / GIF_RATE }),
    (fraction) => job.onProgress(0.5 + fraction / 2),
  );
  if (!written) return { kind: "cancelled" };
  return {
    kind: "made",
    blob: new Blob([whole(stream.finish())], { type: "image/gif" }),
    ext: "gif",
    durationMs: (plan.shots.length * 1000) / GIF_RATE,
  };
}

async function exportVideo(job: FilmJob, container: Container): Promise<Filmed> {
  const { width, height, rate, canvas } = job;
  const pictures = await pictureEncoder(container, width, height, rate);
  if (!pictures) return { kind: "no-encoder", of: "pictures" };
  const sounds = job.sound ? await soundEncoder(container) : null;
  if (job.sound && !sounds) return { kind: "no-encoder", of: "sound" };

  const { plan, render } = filming(job, rate);
  const count = plan.shots.length;
  const { packets, unheard } = sounds
    ? await encodedSound(job, plan, sounds)
    : { packets: [], unheard: [] };
  if (job.cancelled()) return { kind: "cancelled" };
  if (unheard.length > 0 && !job.withoutUnheard) return { kind: "unheard", scenes: unheard };

  const frames: Mp4Frame[] = [];
  let failure: unknown = null;
  let avcC: Uint8Array | null = null;
  let colorSpace: VideoColorSpaceInit | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      const index = Math.round((chunk.timestamp * rate) / 1e6);
      frames.push({ data, index, key: chunk.type === "key" });
      const said = metadata?.decoderConfig;
      if (said?.description && !avcC) avcC = tidyAvcC(bytesOf(said.description));
      if (said?.colorSpace) colorSpace ??= said.colorSpace;
    },
    error: (error) => (failure = error),
  });
  const everyKey = Math.round((KEY_EVERY_MS * rate) / 1000);
  let sinceKey = Infinity;
  try {
    encoder.configure(pictures.config);
    const taken = await render(async ({ index, cut }) => {
      if (failure) throw failure;
      const from = Math.round((index * 1e6) / rate);
      const frame = new VideoFrame(canvas, {
        timestamp: from,
        duration: Math.round(((index + 1) * 1e6) / rate) - from,
        // The paper is painted: there is nothing to see through, and no plane to keep it in.
        alpha: "discard",
      });
      const keyFrame = cut || sinceKey >= everyKey;
      sinceKey = keyFrame ? 1 : sinceKey + 1;
      encoder.encode(frame, { keyFrame });
      frame.close();
      // The encoder works behind: let it catch up rather than queue the whole film. One
      // that failed or a film cancelled is the loop's to find; one that has simply stopped
      // is not waited for until she gives up.
      const over = (): boolean => failure !== null || job.cancelled();
      const space = {
        waiting: () => encoder.encodeQueueSize,
        over,
        now: () => performance.now(),
        rest: breathe,
      };
      if (!(await room(space, STALL_MS)) && !over()) {
        throw new Error("this browser's encoder stopped part way");
      }
    }, job.onProgress);
    if (!taken) return { kind: "cancelled" };
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  if (frames.length !== count) {
    throw new Error(`the encoder kept ${frames.length} pictures of ${count}`);
  }

  const sound = sounds
    ? {
        head: sounds.head,
        lead: sounds.lead,
        channels: sounds.config.numberOfChannels,
        sampleRate: sounds.config.sampleRate,
        packets,
      }
    : undefined;
  const file =
    container === "mp4"
      ? muxMp4({
          width,
          height,
          fps: rate,
          pictures: count,
          avcC: avcC ?? new Uint8Array(0),
          colorSpace,
          frames,
          sound,
        })
      : muxWebm({
          width,
          height,
          codec: pictures.webmId,
          fps: rate,
          durationMs: (count * 1000) / rate,
          frames: [...frames]
            .sort((a, b) => a.index - b.index)
            .map(({ data, index, key }) => ({ data, key, timestampMs: (index * 1000) / rate })),
          sound,
        });
  return {
    kind: "made",
    blob: new Blob([whole(file)], { type: `video/${container}` }),
    ext: container,
    durationMs: (count * 1000) / rate,
  };
}

/** Decodes a sound file's bytes at the rate the film's sound is made at. */
export async function decodeSound(bytes: ArrayBuffer, rate: number): Promise<Float32Array[]> {
  // An offline context: it decodes to its own rate, and needs no press of hers to run.
  const buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes);
  return Array.from({ length: buffer.numberOfChannels }, (_, at) => buffer.getChannelData(at));
}
