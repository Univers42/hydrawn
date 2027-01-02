import { describe, expect, it, vi } from "vitest";
import { BoardRecorder, type RecorderLike } from "./recorder.ts";
import { RecordingStoreError, type Recording, type RecordingStore } from "./recordingStore.ts";
import { RecordingSession, UNSAVED, type RecordingState } from "./session.ts";

function memoryStore(): RecordingStore & { rows: Recording[]; refuse: RecordingStoreError | null } {
  const store = {
    rows: [] as Recording[],
    refuse: null as RecordingStoreError | null,
    list: async (slug: string) =>
      store.rows
        .filter((row) => row.slug === slug)
        .map(({ blob: _blob, ...info }) => info)
        .sort((a, b) => b.createdAt - a.createdAt),
    add: async (recording: Recording) => {
      if (store.refuse) throw store.refuse;
      store.rows.push(recording);
    },
    blob: async (slug: string, id: string) =>
      store.rows.find((row) => row.slug === slug && row.id === id)?.blob ?? null,
    remove: async (slug: string, id: string) => {
      store.rows = store.rows.filter((row) => !(row.slug === slug && row.id === id));
    },
    removeAll: async (slug: string) => {
      store.rows = store.rows.filter((row) => row.slug !== slug);
    },
  };
  return store;
}

class FakeRecorder implements RecorderLike {
  static made: FakeRecorder[] = [];
  state: "inactive" | "recording" | "paused" = "inactive";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  constructor(
    readonly stream: MediaStream,
    readonly options: { mimeType: string },
  ) {
    FakeRecorder.made.push(this);
  }
  start(): void {
    this.state = "recording";
  }
  stop(): void {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["footage"]) });
    this.onstop?.();
  }
}

const track = (kind: "video" | "audio") => ({ kind, stop: vi.fn() });

function stream(...tracks: Array<ReturnType<typeof track>>): MediaStream {
  return {
    getTracks: () => tracks,
    getVideoTracks: () => tracks.filter((t) => t.kind === "video"),
    getAudioTracks: () => tracks.filter((t) => t.kind === "audio"),
  } as unknown as MediaStream;
}

function setup(
  options: {
    formats?: string[];
    microphone?: () => Promise<MediaStream>;
    clearBoard?: () => Promise<void>;
  } = {},
) {
  FakeRecorder.made = [];
  const formats = options.formats ?? ["video/webm"];
  const store = memoryStore();
  const states: RecordingState[] = [];
  let now = 10_000;
  let ids = 0;
  const board = stream(track("video"));
  const boardStream = vi.fn(() => board);
  const session = new RecordingSession({
    store,
    recorder: new BoardRecorder({ Recorder: FakeRecorder, now: () => now }),
    probe: (mime) => formats.includes(mime),
    ...(options.clearBoard ? { clearBoard: options.clearBoard } : {}),
    boardStream,
    microphone: options.microphone ?? vi.fn(async () => stream(track("audio"))),
    combine: (video, audio) =>
      stream(...(video.getTracks() as never[]), ...(audio.getTracks() as never[])),
    now: () => now,
    today: () => new Date(2026, 11, 28, 9, 5),
    newId: () => `take-${++ids}`,
    slug: () => "board-1",
    title: () => "My video",
    tick: () => () => {},
    onChange: (state) => states.push(state),
  });
  return {
    session,
    store,
    states,
    board,
    boardStream,
    last: () => states.at(-1)!,
    advance: (ms: number) => void (now += ms),
  };
}

describe("RecordingSession", () => {
  it("opens knowing what this browser records and what this drawing already has", async () => {
    const { session, store, last } = setup({ formats: ["video/mp4", "video/webm"] });
    store.rows.push({
      slug: "board-1",
      id: "old",
      name: "old.webm",
      mime: "video/webm",
      bytes: 3,
      ms: 1_000,
      createdAt: 5,
      blob: new Blob(["abc"]),
    });
    await session.load();
    expect(last()).toMatchObject({ status: "idle", formats: ["mp4", "webm"], format: "mp4" });
    expect(last().recordings.map((r) => r.id)).toEqual(["old"]);
  });

  it("records the board, keeps the take, and lists it under the drawing's name", async () => {
    const { session, store, last, advance } = setup();
    await session.load();
    await session.start();
    expect(last().status).toBe("recording");
    expect(FakeRecorder.made[0]!.options.mimeType).toBe("video/webm");

    advance(4_200);
    await session.stop();
    expect(last().status).toBe("idle");
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]).toMatchObject({
      slug: "board-1",
      id: "take-1",
      name: "My-video-2026-12-28-0905.webm",
      mime: "video/webm",
      ms: 4_200,
      bytes: 7,
    });
    expect(last().recordings.map((r) => r.id)).toEqual(["take-1"]);
    expect(last().notice).toBeNull();
  });

  it("copies nothing off the board until what must not be in the file is off it", async () => {
    let clear = (): void => {};
    const { session, boardStream, last } = setup({
      clearBoard: () => new Promise<void>((done) => (clear = done)),
    });
    await session.load();
    const started = session.start();
    await Promise.resolve();
    expect(last().status).toBe("starting");
    expect(boardStream).not.toHaveBeenCalled();
    clear();
    await started;
    expect(boardStream).toHaveBeenCalledOnce();
    expect(last().status).toBe("recording");
  });

  it("adds the microphone when asked, and records without it when it is refused", async () => {
    const withMic = setup();
    await withMic.session.load();
    withMic.session.setMicrophone(true);
    await withMic.session.start();
    expect(FakeRecorder.made[0]!.stream.getAudioTracks()).toHaveLength(1);
    await withMic.session.stop();

    const refused = setup({
      microphone: async () => {
        throw new DOMException("denied", "NotAllowedError");
      },
    });
    await refused.session.load();
    refused.session.setMicrophone(true);
    await refused.session.start();
    expect(refused.last().status).toBe("recording");
    expect(FakeRecorder.made[0]!.stream.getAudioTracks()).toHaveLength(0);
    expect(refused.last().notice).toMatch(/microphone/i);
  });

  it("records the scenes' voices with a take of the video, the microphone in with them", async () => {
    const heard: (MediaStream | null)[] = [];
    const voices = (microphone: MediaStream | null): MediaStream => {
      heard.push(microphone);
      return stream(track("audio"));
    };
    const { session } = setup();
    await session.load();
    await session.start(voices);
    expect(FakeRecorder.made[0]!.stream.getAudioTracks(), "one sound").toHaveLength(1);
    expect(heard).toEqual([null]);
    await session.stop();

    session.setMicrophone(true);
    await session.start(voices);
    expect(FakeRecorder.made[1]!.stream.getAudioTracks(), "still one").toHaveLength(1);
    expect(heard[1]?.getAudioTracks()).toHaveLength(1);
  });

  it("says so, and records nothing, in a browser that cannot record", async () => {
    const { session, last } = setup({ formats: [] });
    await session.load();
    expect(last().formats).toEqual([]);
    await session.start();
    expect(last().status).toBe("idle");
    expect(FakeRecorder.made).toHaveLength(0);
  });

  it("keeps a take the browser had no room for in hand, to be downloaded", async () => {
    const { session, store, last, advance } = setup();
    await session.load();
    store.refuse = new RecordingStoreError("full", "no room");
    await session.start();
    advance(1_000);
    await session.stop();

    expect(store.rows).toHaveLength(0);
    expect(last().notice).toMatch(/no room|full/i);
    expect(last().unsaved?.name).toBe("My-video-2026-12-28-0905.webm");
    const file = await session.file("unsaved");
    expect(await file?.blob.text()).toBe("footage");
  });

  it("hands a kept recording over as a file, and forgets one that is deleted", async () => {
    const { session, last } = setup();
    await session.load();
    await session.start();
    await session.stop();

    const file = await session.file("take-1");
    expect(file?.name).toBe("My-video-2026-12-28-0905.webm");
    expect(await file?.blob.text()).toBe("footage");

    await session.remove("take-1");
    expect(last().recordings).toEqual([]);
    expect(await session.file("take-1")).toBeNull();
  });

  it("keeps nothing, and says so, when the browser hands back an empty take", async () => {
    const { session, store, last } = setup();
    await session.load();
    await session.start();
    FakeRecorder.made[0]!.stop = function stopEmpty(this: FakeRecorder) {
      this.state = "inactive";
      this.onstop?.();
    };
    await session.stop();

    expect(store.rows, "a file of no bytes is not a video").toHaveLength(0);
    expect(last().status).toBe("idle");
    expect(last().unsaved).toBeNull();
    expect(last().notice).toMatch(/nothing was recorded/i);
  });

  it("keeps a video made elsewhere, an export, beside the takes and under the same name", async () => {
    const { session, store, last } = setup();
    await session.load();
    await session.keep(new Blob(["GIF89a…"], { type: "image/gif" }), "gif", 3_000);
    expect(store.rows[0]).toMatchObject({
      name: "My-video-2026-12-28-0905.gif",
      mime: "image/gif",
      ms: 3_000,
    });
    expect(last().recordings.map((r) => r.name)).toEqual(["My-video-2026-12-28-0905.gif"]);
    expect(last().status).toBe("idle");
  });

  it("says which take is new until the list has shown it", async () => {
    const { session, store, last } = setup();
    await session.load();
    expect(last().fresh).toBeNull();
    await session.keep(new Blob(["GIF89a…"], { type: "image/gif" }), "gif", 3_000);
    expect(last().fresh).toBe(store.rows[0]!.id);
    expect(last().recordings[0]!.id, "and it is in the list by then").toBe(last().fresh);
    session.seen();
    expect(last().fresh).toBeNull();
    // One the browser had no room for is as new, and is the one row that must be seen.
    store.refuse = new RecordingStoreError("full", "no room");
    await session.keep(new Blob(["GIF89a…"], { type: "image/gif" }), "gif", 3_000);
    expect(last().fresh).toBe(UNSAVED);
  });

  it("calls no video new that was saved as it was made: it is said where she pressed", async () => {
    const { session, store, last } = setup();
    await session.load();
    const gif = new Blob(["GIF89a…"], { type: "image/gif" });
    await session.keep(gif, "gif", 3_000, { saved: true });
    expect(last().recordings).toHaveLength(1);
    expect(last().fresh).toBeNull();
    store.refuse = new RecordingStoreError("full", "no room");
    await session.keep(gif, "gif", 3_000, { saved: true });
    expect(last().unsaved, "it is still offered").not.toBeNull();
    expect(last().fresh).toBeNull();
  });

  it("toggles: one call starts, the next stops", async () => {
    const { session, last } = setup();
    await session.load();
    await session.toggle();
    expect(last().status).toBe("recording");
    await session.toggle();
    expect(last().status).toBe("idle");
    expect(last().recordings).toHaveLength(1);
  });

  it("finishes one that is being stopped by waiting for the same end", async () => {
    const { session, store, last } = setup();
    await session.load();
    await session.start();
    void session.stop();
    expect(last().status).toBe("saving");
    await session.finish();
    expect(store.rows, "kept once, and kept by then").toHaveLength(1);
  });

  it("begins nothing once finished, the microphone's answer included", async () => {
    let answer!: (stream: MediaStream) => void;
    const heard = track("audio");
    const { session, store, board, last } = setup({
      microphone: () => new Promise((resolve) => (answer = resolve)),
    });
    await session.load();
    session.setMicrophone(true);
    const starting = session.start();
    await session.finish();
    answer(stream(heard));
    await starting;
    expect(last().status).toBe("idle");
    expect(FakeRecorder.made, "recorded with nobody able to stop it").toHaveLength(0);
    // The browser's own sign that it listens goes out with the tracks.
    for (const each of [heard, ...board.getTracks()]) expect(each.stop).toHaveBeenCalled();
    await session.start();
    expect(FakeRecorder.made).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("stops and keeps what it has when the board goes away mid-take", async () => {
    const { session, store } = setup();
    await session.load();
    await session.start();
    await session.finish();
    expect(store.rows).toHaveLength(1);
  });
});

it("keeps the video under its presentation name", async () => {
  const { session, store } = setup();
  await session.keep(new Blob(["video"]), "mp4", 1000, { title: "Launch" });
  expect(store.rows[0]?.name).toBe("Launch-2026-12-28-0905.mp4");
});
