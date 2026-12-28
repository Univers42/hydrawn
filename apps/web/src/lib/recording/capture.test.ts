import { describe, expect, it, vi } from "vitest";
import { CAPTURE_FPS, captureBoard, containFit, type MirrorCanvas } from "./capture.ts";

function fakeTimers() {
  const runs = new Map<number, () => void>();
  let next = 0;
  return {
    setInterval: vi.fn((run: () => void, _ms: number) => {
      runs.set(++next, run);
      return next;
    }),
    clearInterval: vi.fn((handle: unknown) => void runs.delete(handle as number)),
    tick: () => [...runs.values()].forEach((run) => run()),
    pending: () => runs.size,
  };
}

function fakeMirror(options: { context?: boolean; taint?: boolean } = {}) {
  const track = { readyState: "live" as "live" | "ended" };
  const context = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() };
  const made: MirrorCanvas[] = [];
  const captureStream = vi.fn((_rate?: number) => {
    if (options.taint) throw new DOMException("tainted", "SecurityError");
    return { getVideoTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream;
  });
  const createCanvas = vi.fn((width: number, height: number) => {
    const canvas: MirrorCanvas = {
      width,
      height,
      getContext: () => (options.context === false ? null : context),
      captureStream,
    };
    made.push(canvas);
    return canvas;
  });
  return { createCanvas, captureStream, context, track, made };
}

/** The board's canvas, as far as the mirror looks at it. */
const board = (width: number, height: number) =>
  ({ width, height }) as unknown as HTMLCanvasElement;

describe("captureBoard", () => {
  it("mirrors the board at its own size and copies it every tick, moving or still", () => {
    const mirror = fakeMirror();
    const timers = fakeTimers();
    const source = board(1280, 800);

    captureBoard(source, { ...mirror, ...timers });
    expect(mirror.createCanvas).toHaveBeenCalledWith(1280, 800);
    expect(mirror.captureStream).toHaveBeenCalledWith(CAPTURE_FPS);
    expect(mirror.context.drawImage, "a first frame before the stream opens").toHaveBeenCalledTimes(
      1,
    );
    expect(timers.setInterval.mock.calls[0]![1]).toBeCloseTo(1000 / CAPTURE_FPS);

    timers.tick();
    timers.tick();
    expect(mirror.context.drawImage).toHaveBeenCalledTimes(3);
    expect(mirror.context.drawImage).toHaveBeenLastCalledWith(source, 0, 0, 1280, 800);
    expect(
      mirror.context.fillRect,
      "nothing to letterbox at the same shape",
    ).not.toHaveBeenCalled();
  });

  it("stops copying once the recorder has stopped the track", () => {
    const mirror = fakeMirror();
    const timers = fakeTimers();
    captureBoard(board(100, 100), { ...mirror, ...timers });

    mirror.track.readyState = "ended";
    timers.tick();
    expect(mirror.context.drawImage).toHaveBeenCalledTimes(1);
    expect(timers.pending()).toBe(0);
  });

  it("keeps the video's size and fits the board in whole when the window is resized", () => {
    const mirror = fakeMirror();
    const timers = fakeTimers();
    const source = board(1000, 500);
    captureBoard(source, { ...mirror, ...timers });

    source.width = 500;
    source.height = 500;
    timers.tick();
    expect(mirror.made[0]).toMatchObject({ width: 1000, height: 500 });
    expect(mirror.context.fillRect).toHaveBeenCalledWith(0, 0, 1000, 500);
    expect(mirror.context.drawImage).toHaveBeenLastCalledWith(source, 250, 0, 500, 500);
  });

  it("refuses a board with no size, and a browser with no canvas to record onto", () => {
    const timers = fakeTimers();
    expect(() => captureBoard(board(0, 600), { ...fakeMirror(), ...timers })).toThrow(/no size/);
    expect(() =>
      captureBoard(board(10, 10), { ...fakeMirror({ context: false }), ...timers }),
    ).toThrow(/no canvas/);
    expect(timers.setInterval).not.toHaveBeenCalled();
  });

  it("lets a tainted board's refusal through, and leaves no timer running", () => {
    const timers = fakeTimers();
    expect(() =>
      captureBoard(board(10, 10), { ...fakeMirror({ taint: true }), ...timers }),
    ).toThrow(/tainted/);
    expect(timers.setInterval).not.toHaveBeenCalled();
  });
});

describe("containFit", () => {
  it("fills the frame at the same shape, and centres a different one whole", () => {
    expect(containFit({ width: 10, height: 5 }, { width: 20, height: 10 })).toEqual({
      x: 0,
      y: 0,
      width: 20,
      height: 10,
    });
    expect(containFit({ width: 10, height: 10 }, { width: 20, height: 10 })).toEqual({
      x: 5,
      y: 0,
      width: 10,
      height: 10,
    });
    expect(containFit({ width: 20, height: 10 }, { width: 10, height: 10 })).toEqual({
      x: 0,
      y: 2.5,
      width: 10,
      height: 5,
    });
  });
});
