import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_THUMBNAIL_BYTES } from "@drawnosaurus/contract";
import { BUSY_WAIT_MS } from "./idleThumbnail.ts";
import { ThumbnailUploader } from "./thumbnailUploader.ts";

const png = (size = 100): Blob => new Blob([new Uint8Array(size)], { type: "image/png" });

function setup(
  overrides: {
    render?: (urgent: boolean) => Promise<Blob | null>;
    upload?: () => Promise<void>;
    busy?: () => boolean;
  } = {},
) {
  const render = vi.fn(overrides.render ?? (async () => png()));
  const upload = vi.fn(overrides.upload ?? (async () => undefined));
  const { busy } = overrides;
  const uploader = new ThumbnailUploader({
    render,
    upload,
    now: () => Date.now(),
    ...(busy && { busy }),
  });
  return { render, upload, uploader };
}

/** One autosave that landed: the status the page reports on `saving` then `idle`. */
const saved = (uploader: ThumbnailUploader): void => {
  uploader.noteChanged();
  uploader.onStatus("pending", "saving");
  uploader.onStatus("saving", "idle");
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ThumbnailUploader", () => {
  it("uploads once, 3s after the save lands, however many saves came before", async () => {
    const { upload, uploader } = setup();
    saved(uploader);
    await vi.advanceTimersByTimeAsync(2_000);
    saved(uploader);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(upload).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("arms only on saving to idle, not on pending, error or idle to idle", async () => {
    const { upload, uploader } = setup();
    uploader.noteChanged();
    uploader.onStatus("idle", "pending");
    uploader.onStatus("saving", "error");
    uploader.onStatus("idle", "idle");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(upload).not.toHaveBeenCalled();
  });

  it("does nothing when nothing changed since the last upload", async () => {
    const { render, upload, uploader } = setup();
    uploader.onStatus("saving", "idle");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(render).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });

  it("runs one upload at a time", async () => {
    let release: () => void = () => undefined;
    const { upload, uploader } = setup({
      upload: () => new Promise<void>((resolve) => (release = resolve)),
    });
    saved(uploader);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(upload).toHaveBeenCalledTimes(1);

    saved(uploader);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(upload).toHaveBeenCalledTimes(1);

    release();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("keeps uploads at least 10s apart", async () => {
    const { upload, uploader } = setup();
    saved(uploader);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(upload).toHaveBeenCalledTimes(1);

    saved(uploader);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(upload).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(7_000);
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("skips a null render without uploading", async () => {
    const { upload, uploader } = setup({ render: async () => null });
    saved(uploader);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(upload).not.toHaveBeenCalled();
  });

  it("skips a blob over the limit and keeps the old picture", async () => {
    const { upload, uploader } = setup({ render: async () => png(MAX_THUMBNAIL_BYTES + 1) });
    saved(uploader);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(upload).not.toHaveBeenCalled();
  });

  it("uploads a blob of exactly the limit", async () => {
    const { upload, uploader } = setup({ render: async () => png(MAX_THUMBNAIL_BYTES) });
    saved(uploader);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("swallows a failed upload, stays dirty, and retries on the next save", async () => {
    const upload = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);
    const uploader = new ThumbnailUploader({ render: async () => png(), upload, now: Date.now });

    saved(uploader);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(upload).toHaveBeenCalledTimes(1);

    // Dirty still: a save with no new noteChanged() retries.
    uploader.onStatus("saving", "idle");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(upload).toHaveBeenCalledTimes(2);

    uploader.onStatus("saving", "idle");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("flushNow uploads at once when dirty, ignoring the debounce and the spacing", async () => {
    const { upload, uploader } = setup();
    saved(uploader);
    await vi.advanceTimersByTimeAsync(3_000);
    uploader.noteChanged();
    await uploader.flushNow();
    expect(upload).toHaveBeenCalledTimes(2);

    await uploader.flushNow();
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("asks for the picture in idle time after a save, and at once when the tab is hidden", async () => {
    const { render, uploader } = setup();
    saved(uploader);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(render).toHaveBeenLastCalledWith(false);
    uploader.noteChanged();
    await uploader.flushNow();
    expect(render).toHaveBeenLastCalledWith(true);
  });

  it("a picture that cannot be whole at once is not uploaded, and is made in idle time after", async () => {
    // Hidden with pictures still to decode: nothing whole to send yet.
    const { render, upload, uploader } = setup({
      render: async (urgent) => (urgent ? null : png()),
    });
    uploader.noteChanged();
    await uploader.flushNow();
    expect(upload).not.toHaveBeenCalled();
    // Still out of date, so it is made the ordinary way: no save has to come first.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(render).toHaveBeenLastCalledWith(false);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("begins no picture while the person's hands are on the board, and one once they are off", async () => {
    let busy = true;
    const { render, upload, uploader } = setup({ busy: () => busy });
    saved(uploader);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(render).toHaveBeenCalledTimes(0);

    busy = false;
    await vi.advanceTimersByTimeAsync(BUSY_WAIT_MS);
    expect(render.mock.calls).toEqual([[false]]);
    expect(upload).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("a tab hidden while the picture waits for the hands has it made at once", async () => {
    // The picture made in idle time waits for the hands too (`idleThumbnail`), so none is
    // begun under them: the urgent one is the only one asked for.
    const { render, upload, uploader } = setup({
      busy: () => true,
      render: (urgent) => (urgent ? Promise.resolve(png()) : new Promise(() => undefined)),
    });
    saved(uploader);
    await vi.advanceTimersByTimeAsync(5_000);
    await uploader.flushNow();
    expect(render.mock.calls).toEqual([[true]]);
    expect(upload).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("a flush takes the place of a picture that was begun and waits, though nothing changed since", async () => {
    // Begun with the hands off the board, then held up by them: it was never delivered.
    const late: ((blob: Blob | null) => void)[] = [];
    const { render, upload, uploader } = setup({
      busy: () => false,
      render: (urgent) =>
        urgent ? Promise.resolve(png(7)) : new Promise((resolve) => late.push(resolve)),
    });
    saved(uploader);
    await vi.advanceTimersByTimeAsync(3_000);
    await uploader.flushNow();
    expect(render.mock.calls).toEqual([[false], [true]]);
    expect(upload).toHaveBeenCalledTimes(1);

    // The one it replaced comes to nothing, whole or not, and no third is made.
    late[0]!(png());
    await vi.advanceTimersByTimeAsync(60_000);
    expect(render).toHaveBeenCalledTimes(2);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("a begun picture a flush could not replace at once is made in idle time after", async () => {
    let begun = 0;
    const { render, upload, uploader } = setup({
      render: (urgent) => {
        if (urgent) return Promise.resolve(null);
        begun += 1;
        return begun === 1 ? new Promise(() => undefined) : Promise.resolve(png());
      },
    });
    saved(uploader);
    await vi.advanceTimersByTimeAsync(3_000);
    await uploader.flushNow();
    expect(upload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(render.mock.calls).toEqual([[false], [true], [false]]);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("a flush replaces neither a picture on its way to the store nor one made at once", async () => {
    let made: (blob: Blob) => void = () => undefined;
    let sent: () => void = () => undefined;
    const { render, upload, uploader } = setup({
      render: () => new Promise((resolve) => (made = resolve)),
      upload: () => new Promise((resolve) => (sent = resolve)),
    });
    uploader.noteChanged();
    void uploader.flushNow();
    await uploader.flushNow();
    expect(render).toHaveBeenCalledTimes(1);
    made(png());
    await vi.advanceTimersByTimeAsync(0);
    expect(upload).toHaveBeenCalledTimes(1);
    await uploader.flushNow();
    sent();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("backfill uploads once for a board that has none", async () => {
    const { upload, uploader } = setup();
    uploader.backfill();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(upload).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("dispose cancels a pending upload", async () => {
    const { upload, uploader } = setup();
    saved(uploader);
    uploader.dispose();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(upload).not.toHaveBeenCalled();
  });
});
