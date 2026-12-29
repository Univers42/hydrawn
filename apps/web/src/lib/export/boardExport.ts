import type { PlayerScene } from "../draw-chrome/scenePlayer.ts";
import { containFit } from "../recording/capture.ts";
import { GifHistogram, GifStream } from "./gif.ts";
import { renderVideo, type RenderDeps } from "./videoExport.ts";
import { muxWebm, type WebmFrame } from "./webm.ts";

/**
 * The export over the real browser: a mirror canvas the board's pixels are copied onto,
 * WebCodecs' `VideoEncoder`, `getImageData`. The one place those are named, so the plan
 * and the loop (`videoExport.ts`) and the two encoders (`gif.ts`, `webm.ts`) stay testable
 * in node — this file is only the plugs, and `e2e/videoExport.spec.ts` is what runs it.
 *
 * The mirror copies what the engine painted and computes nothing about the scene, as the
 * recorder's does (`recording/capture.ts`).
 */

export type ExportFormat = "webm" | "gif";

export const EXPORT_LABEL: Record<ExportFormat, string> = { webm: "WebM", gif: "GIF" };

/** Frames a second. A GIF's are fewer: it has no way to say "the same as before". */
export const EXPORT_FPS: Record<ExportFormat, number> = { webm: 30, gif: 10 };

/** A GIF's width at most: it is a picture for a chat, and it grows with every pixel. */
const GIF_MAX_WIDTH = 480;

/** How long the engine takes to come back for the full picture after the camera moves. */
const SETTLE_MS = 180;

/** A key frame this often, so a player can seek to within it. */
const KEY_FRAME_MS = 2000;

/** The codecs asked for, best first: WebCodecs' name, and Matroska's. */
const WEBM_CODECS = [
  { codec: "vp09.00.10.08", id: "V_VP9" },
  { codec: "vp8", id: "V_VP8" },
] as const;

interface WebmSupport {
  config: VideoEncoderConfig;
  id: "V_VP9" | "V_VP8";
}

async function webmSupport(
  width: number,
  height: number,
  fps: number,
): Promise<WebmSupport | null> {
  if (typeof VideoEncoder === "undefined") return null;
  for (const { codec, id } of WEBM_CODECS) {
    // About a bit for every ten pixels a second: sharp lines on flat paper need little.
    const config = { codec, width, height, framerate: fps, bitrate: width * height * fps * 0.1 };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, id };
    } catch {
      // A codec string this browser does not know: the next one.
    }
  }
  return null;
}

/** The formats this browser can export. A GIF needs nothing; a WebM needs an encoder. */
export async function exportFormats(): Promise<ExportFormat[]> {
  return (await webmSupport(1280, 720, EXPORT_FPS.webm)) ? ["webm", "gif"] : ["gif"];
}

/** The size the video is made at, from the board's canvas. */
function videoSize(
  source: HTMLCanvasElement,
  format: ExportFormat,
): { width: number; height: number } {
  const scale = format === "gif" ? Math.min(1, GIF_MAX_WIDTH / source.width) : 1;
  // Even, both ways: an encoder that subsamples colour wants pairs of pixels.
  const even = (value: number) => Math.max(2, Math.floor((value * scale) / 2) * 2);
  return { width: even(source.width), height: even(source.height) };
}

/**
 * An encoder's bytes as a blob's part. Both encoders build their output in an array of
 * their own, exactly as long as the file, so its buffer is the file and nothing else.
 */
const whole = (bytes: Uint8Array): ArrayBuffer => bytes.buffer as ArrayBuffer;

export interface BoardExport {
  format: ExportFormat;
  scenes: readonly PlayerScene[];
  /** The board's canvas: what the engine paints. */
  canvas: HTMLCanvasElement;
  deps: Pick<RenderDeps, "cameraFor" | "viewport" | "setCamera" | "show" | "clear" | "ready">;
  onProgress: (fraction: number) => void;
  cancelled: () => boolean;
}

export interface Exported {
  blob: Blob;
  ext: ExportFormat;
  durationMs: number;
}

/** Null when it was cancelled. Throws what the browser's encoder throws. */
export async function exportBoard(job: BoardExport): Promise<Exported | null> {
  const { format, scenes, canvas } = job;
  const fps = EXPORT_FPS[format];
  const { width, height } = videoSize(canvas, format);
  const mirror = Object.assign(document.createElement("canvas"), { width, height });
  const context = mirror.getContext("2d", { willReadFrequently: format === "gif" });
  if (!context) throw new Error("this browser gave no canvas to export onto");

  /** The board as it is now, onto the mirror at the video's size. */
  const copy = (): void => {
    const at = containFit(canvas, mirror);
    context.drawImage(canvas, at.x, at.y, at.width, at.height);
  };
  const painted = (moved: boolean): Promise<void> =>
    new Promise((resolve) => {
      // The engine asked for its own frame when it was told what to show, before this
      // one: by the time this runs, it has painted.
      const next = () => requestAnimationFrame(() => resolve());
      if (moved) setTimeout(next, SETTLE_MS);
      else next();
    });
  const render = (take: RenderDeps["take"], onProgress: (fraction: number) => void) =>
    renderVideo(scenes, fps, { ...job.deps, painted, take, onProgress, cancelled: job.cancelled });

  if (format === "gif") {
    // Twice: once to learn the colours, once to write the frames with them. Playback is
    // deterministic, so both passes are the same pictures (`gif.ts` › `GifStream`).
    const histogram = new GifHistogram();
    const counted = await render(
      () => {
        copy();
        histogram.add(context.getImageData(0, 0, width, height).data);
      },
      (fraction) => job.onProgress(fraction / 2),
    );
    if (!counted.complete) return null;
    const stream = new GifStream(width, height, histogram.palette());
    const written = await render(
      (_at, durationMs) => {
        copy();
        stream.add({ rgba: context.getImageData(0, 0, width, height).data, delayMs: durationMs });
      },
      (fraction) => job.onProgress(0.5 + fraction / 2),
    );
    if (!written.complete) return null;
    return {
      blob: new Blob([whole(stream.finish())], { type: "image/gif" }),
      ext: "gif",
      durationMs: written.durationMs,
    };
  }

  const support = await webmSupport(width, height, fps);
  if (!support) throw new Error("this browser has no video encoder for WebM");
  const frames: WebmFrame[] = [];
  let failure: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ data, timestampMs: chunk.timestamp / 1000, key: chunk.type === "key" });
    },
    error: (error) => {
      failure = error;
    },
  });
  encoder.configure(support.config);
  let count = 0;
  const everyKey = Math.round((KEY_FRAME_MS * fps) / 1000);
  try {
    const rendered = await render(async (timestampMs, durationMs) => {
      if (failure) throw failure;
      copy();
      const frame = new VideoFrame(mirror, {
        timestamp: Math.round(timestampMs * 1000),
        duration: Math.round(durationMs * 1000),
      });
      encoder.encode(frame, { keyFrame: count % everyKey === 0 });
      frame.close();
      count += 1;
      // The encoder works behind: let it catch up rather than queue the whole video.
      while (encoder.encodeQueueSize > 4) await new Promise((resolve) => setTimeout(resolve, 0));
    }, job.onProgress);
    if (!rendered.complete) return null;
    await encoder.flush();
    if (failure) throw failure;
    frames.sort((a, b) => a.timestampMs - b.timestampMs);
    const file = muxWebm({
      width,
      height,
      codec: support.id,
      frames,
      durationMs: rendered.durationMs,
    });
    return {
      blob: new Blob([whole(file)], { type: "video/webm" }),
      ext: "webm",
      durationMs: rendered.durationMs,
    };
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}
