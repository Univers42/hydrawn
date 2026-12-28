/**
 * The board's canvas as a video stream, at a steady rate.
 *
 * The board's own stream is not enough. A canvas stream carries a frame only when the
 * canvas is drawn to, and the engine draws only when something changed
 * (`docs/reference/rendering.md`) — so a board she is talking over without touching
 * records as nothing at all: measured in Chromium, 1.5 seconds of a still canvas is a
 * file of **zero bytes** in every container, whether the stream is opened at 30 frames a
 * second or pumped with `requestFrame`.
 *
 * So the recording is taken from a second canvas, a mirror, onto which the board's pixels
 * are copied thirty times a second. Every copy is a draw, so every tick is a frame, moving
 * or still. The same measurement with a mirror: 2.0 seconds in, a 2.0-second file out.
 *
 * The mirror only copies what the engine painted. It computes nothing about the scene and
 * draws nothing onto the engine's canvas: the picture is the engine's and stays the
 * engine's (law 3). It is also where a fixed output size will go, when there is one.
 *
 * Approximation, stated once: the timer is the browser's, so a tab in the background or a
 * busy main thread copies fewer than thirty frames a second. The recording keeps its real
 * length; it gets less smooth, not shorter.
 */

export const CAPTURE_FPS = 30;

/** What is drawn behind the board when the mirror and the board stop being one shape. */
const LETTERBOX = "#000000";

/** As much of a canvas as the mirror reads and writes. */
export interface CanvasLike {
  width: number;
  height: number;
}

/** As much of a 2D context as the copy needs. */
export interface MirrorContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillRect(x: number, y: number, width: number, height: number): void;
  drawImage(source: CanvasImageSource, x: number, y: number, width: number, height: number): void;
}

export interface MirrorCanvas extends CanvasLike {
  getContext(kind: "2d"): MirrorContext | null;
  captureStream(frameRate?: number): MediaStream;
}

export interface CaptureDeps {
  createCanvas: (width: number, height: number) => MirrorCanvas;
  setInterval: (run: () => void, ms: number) => unknown;
  clearInterval: (handle: unknown) => void;
}

/** Where a `from`-sized picture sits, whole and centred, in a `to`-sized frame. */
export function containFit(
  from: CanvasLike,
  to: CanvasLike,
): { x: number; y: number; width: number; height: number } {
  const scale = Math.min(to.width / from.width, to.height / from.height);
  const width = from.width * scale;
  const height = from.height * scale;
  return { x: (to.width - width) / 2, y: (to.height - height) / 2, width, height };
}

/**
 * The stream of a mirror of `source`, at the size `source` has now.
 *
 * Throws when there is nothing to record — a board with no size yet — and lets through
 * what the browser throws: a `SecurityError` for a canvas a picture from another origin
 * has tainted. Both are the caller's to put into words.
 *
 * The copying ends itself: the recorder stops the stream's track, and the next tick sees
 * that it has ended.
 */
export function captureBoard(
  source: CanvasLike & CanvasImageSource,
  deps: CaptureDeps,
): MediaStream {
  if (source.width <= 0 || source.height <= 0) throw new Error("the board has no size yet");
  const mirror = deps.createCanvas(source.width, source.height);
  const context = mirror.getContext("2d");
  if (!context) throw new Error("this browser gave no canvas to record onto");

  const copy = (): void => {
    // The window can be resized mid-take. The video keeps the size it started with, and
    // the board is fitted into it whole rather than stretched.
    if (source.width <= 0 || source.height <= 0) return;
    const at = containFit(source, mirror);
    if (at.width < mirror.width || at.height < mirror.height) {
      context.fillStyle = LETTERBOX;
      context.fillRect(0, 0, mirror.width, mirror.height);
    }
    context.drawImage(source, at.x, at.y, at.width, at.height);
  };

  copy();
  const stream = mirror.captureStream(CAPTURE_FPS);
  const track = stream.getVideoTracks()[0];
  const pump = deps.setInterval(() => {
    if (!track || track.readyState === "ended") deps.clearInterval(pump);
    else copy();
  }, 1000 / CAPTURE_FPS);
  return stream;
}
