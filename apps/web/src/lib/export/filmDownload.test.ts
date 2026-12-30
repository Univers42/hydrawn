import { describe, expect, it, vi } from "vitest";
import type { Filmed, FilmJob } from "./boardExport.ts";
import type { FilmCan } from "./encoders.ts";
import { FilmDownload, type FilmDeps, type FilmReady, type FilmState } from "./filmDownload.ts";
import { FILM_WORDS_EN as words } from "./words.ts";

const CAN: FilmCan = {
  mp4: { pictures: true, sound: true },
  webm: { pictures: true, sound: true },
};
const READY = { width: 1080, height: 1920, rate: 25 } as FilmReady;
const made: Filmed = { kind: "made", blob: new Blob(["film"]), ext: "mp4", durationMs: 42_000 };

function setup(film: (job: FilmJob) => Promise<Filmed>, more: Partial<FilmDeps> = {}) {
  const log: string[] = [];
  const states: FilmState[] = [];
  const deps: FilmDeps = {
    can: vi.fn(async () => CAN),
    ready: vi.fn(async (format, _picks, voiced) => {
      log.push(`ready ${format} ${voiced ? "voiced" : "silent"}`);
      return READY;
    }),
    release: async () => void log.push("release"),
    film: async (job) => {
      log.push("film");
      return film(job);
    },
    save: async (_blob, ext, ms) => {
      log.push(`save ${ext} ${ms}`);
      return `film.${ext}`;
    },
    storage: undefined,
    onChange: (state) => states.push(state),
    words,
    ...more,
  };
  return { download: new FilmDownload(deps), deps, log, states };
}

describe("FilmDownload", () => {
  it("asks the browser what it makes once, when the rows are first shown", async () => {
    const { download, deps } = setup(async () => made);
    expect(deps.can).not.toHaveBeenCalled();
    download.ask();
    download.ask();
    await vi.waitFor(() => expect(download.current.can).toBe(CAN));
    expect(deps.can).toHaveBeenCalledOnce();
  });

  it("gets the board ready, makes the film, saves it, and gives the board back", async () => {
    const { download, log, states } = setup(async (job) => {
      job.onProgress(0.5);
      return made;
    });
    await download.make("mp4", true);
    expect(log).toEqual(["ready mp4 voiced", "film", "save mp4 42000", "release"]);
    expect(states.map((state) => state.making?.fraction)).toContain(0.5);
    expect(download.current).toMatchObject({ making: null, notice: null, unheard: false });
    // And says so, until she does something else.
    expect(download.current.made).toEqual({ name: "film.mp4", bytes: 4, ms: 42_000 });
    download.pick({ side: 720 });
    expect(download.current.made).toBeNull();
  });

  it("stops before a file that would be missing voices, says whose, and goes on when told", async () => {
    const { download, log } = setup(async (job) =>
      job.withoutUnheard ? made : { kind: "unheard", scenes: [1, 4] },
    );
    await download.make("mp4", true);
    expect(log, "nothing was saved").toEqual(["ready mp4 voiced", "film", "release"]);
    expect(download.current.unheard).toBe(true);
    expect(download.current.notice).toBe(words.unheard([2, 5]));
    await download.make("mp4", true, true);
    expect(log.slice(3)).toEqual(["ready mp4 voiced", "film", "save mp4 42000", "release"]);
    expect(download.current).toMatchObject({ notice: null, unheard: false });
  });

  it("says in words what an encoder would not do, and gives the board back", async () => {
    const refused = setup(async () => ({ kind: "no-encoder", of: "sound" }));
    await refused.download.make("mp4", true);
    expect(refused.download.current.notice).toBe(words.refused("MP4", "sound"));
    expect(refused.log.at(-1)).toBe("release");

    const broke = setup(async () => {
      throw new Error("out of memory");
    });
    await broke.download.make("webm", false);
    expect(broke.download.current.notice).toBe(words.failed("out of memory"));
    expect(broke.download.current.making).toBeNull();
    expect(broke.log.at(-1)).toBe("release");
  });

  it("is cancelled without a word, and makes one film at a time", async () => {
    let cancelled = () => false;
    let end: (value: Filmed) => void = () => {};
    const { download, log } = setup((job) => {
      cancelled = job.cancelled;
      return new Promise((resolve) => (end = resolve));
    });
    const making = download.make("mp4", true);
    await vi.waitFor(() => expect(log).toContain("film"));
    await download.make("gif", false);
    expect(log.filter((line) => line === "film")).toHaveLength(1);
    // Nor is what is being made changed under it: the rows go on saying what it is.
    const { picks } = download.current;
    download.pick({ format: "gif", side: 720 });
    expect(download.current.picks).toBe(picks);
    expect(download.current.making).not.toBeNull();
    expect(cancelled()).toBe(false);
    download.cancel();
    expect(cancelled()).toBe(true);
    end({ kind: "cancelled" });
    await making;
    expect(log).not.toContain("save mp4 42000");
    expect(download.current).toMatchObject({ notice: null, made: null });
  });

  it("does nothing with nothing to film", async () => {
    const { download, log } = setup(async () => made, { ready: async () => null });
    await download.make("mp4", true);
    expect(log).toEqual(["release"]);
  });
});
