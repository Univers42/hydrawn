import { describe, expect, it } from "vitest";
import type { SceneVoice } from "@osionos/draw-engine/types";
import type { Measured } from "./clip.ts";
import { VOICE_TYPES } from "./voiceRecorder.ts";
import { TAKE_TICK_MS, VoiceSession, type VoiceState } from "./voiceSession.ts";
import { SOUND_WORDS_EN as words } from "./words.ts";

const VOICE: SceneVoice = { id: "take-1", ms: 4200, env: "AAEC" };
const SOUND = "data:audio/webm;base64,AAAA";

function track() {
  const one = { stopped: 0, stop: () => (one.stopped += 1) };
  return one;
}

function setup(
  options: {
    type?: null;
    microphone?: () => Promise<MediaStream>;
    measured?: Measured;
    writes?: boolean;
    /** The scene goes — undone, deleted — before the take is kept. */
    gone?: boolean;
    /** Whether someone else in the room holds the scene, asked each time. */
    held?: () => boolean;
    keeps?: boolean;
    maxMs?: number;
  } = {},
) {
  const log: string[] = [];
  const states: VoiceState[] = [];
  const mic = track();
  let elapsed = 0;
  let tick: (() => void) | null = null;
  let fail: ((cause: unknown) => void) | null = null;
  const session = new VoiceSession({
    type: () => (options.type === null ? null : VOICE_TYPES[0]!),
    microphone:
      options.microphone ??
      (async () => {
        log.push("microphone");
        return { getTracks: () => [mic] } as unknown as MediaStream;
      }),
    recorder: {
      start: (_stream, type, onFail) => {
        log.push(`start ${type.mime}`);
        fail = onFail ?? null;
      },
      stop: async () => {
        log.push("stop");
        return new Blob(["take"], { type: "audio/webm" });
      },
      cancel: () => log.push("cancel"),
      elapsed: () => elapsed,
    },
    meter: () => ({ level: () => 0.5, close: () => log.push("meter closed") }),
    measure: async () => {
      log.push("measure");
      return options.measured ?? { ok: true, sound: SOUND, voice: VOICE };
    },
    write: (frameId, sound, voice) => {
      log.push(`write ${frameId} ${voice.id} ${sound.length}`);
      return options.held?.() ? false : (options.writes ?? true);
    },
    here: () => !options.gone,
    held: () => options.held?.() ?? false,
    keep: async (frameId) => {
      log.push(`keep ${frameId}`);
      if (options.keeps === false) throw new Error("full");
    },
    prompt: (frameId) => log.push(`prompt ${frameId}`),
    unprompt: () => log.push("unprompt"),
    every: (ms, run) => {
      expect(ms).toBe(TAKE_TICK_MS);
      tick = run;
      return "timer";
    },
    stopEvery: () => {
      tick = null;
    },
    onChange: (state) => states.push(state),
    words,
    maxMs: options.maxMs ?? 600_000,
  });
  return {
    session,
    log,
    states,
    mic,
    pass: (ms: number) => {
      elapsed += ms;
      tick?.();
    },
    die: () => fail?.("boom"),
    ticking: () => tick !== null,
  };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("VoiceSession: a scene's voice in two presses", () => {
  it("records with the scene playing as the prompter, and keeps the take on its scene", async () => {
    const { session, log, states, pass } = setup();
    await session.record("scene-3");
    expect(log).toEqual(["microphone", "start audio/webm;codecs=opus", "prompt scene-3"]);
    expect(session.current).toMatchObject({ status: "recording", frameId: "scene-3" });
    pass(1300);
    expect(session.current).toMatchObject({ ms: 1300, level: 0.5 });

    await session.stop();
    expect(log.slice(3)).toEqual([
      "meter closed",
      "unprompt",
      "stop",
      "measure",
      `write scene-3 take-1 ${SOUND.length}`,
      "keep scene-3",
    ]);
    expect(session.current).toEqual({
      status: "idle",
      frameId: null,
      ms: 0,
      level: 0,
      notice: null,
      about: null,
    });
    expect(states.map((state) => state.status)).toContain("reading");
  });

  it("says so, and records nothing, where the browser cannot record", async () => {
    const { session, log } = setup({ type: null });
    await session.record("scene-1");
    expect(log).toEqual([]);
    expect(session.current).toMatchObject({ status: "idle", notice: words.cannotRecord });
  });

  it("says the microphone was refused, and how to go on without it", async () => {
    const { session, log } = setup({
      microphone: async () => {
        throw new DOMException("denied", "NotAllowedError");
      },
    });
    await session.record("scene-1");
    expect(log).toEqual([]);
    expect(session.current).toMatchObject({ status: "idle", notice: words.microphoneRefused });
    session.dismiss();
    expect(session.current).toMatchObject({ notice: null, about: null });
  });

  it("says there is no microphone, or that something else has it, where that is what it is", async () => {
    const saying = async (name: string) => {
      const { session } = setup({
        microphone: async () => {
          throw new DOMException("no", name);
        },
      });
      await session.record("scene-1");
      return session.current.notice;
    };
    expect(await saying("NotFoundError"), "there is nothing to allow").toBe(words.noMicrophone);
    expect(await saying("NotReadableError")).toBe(words.microphoneBusy);
    expect(await saying("NotAllowedError")).toBe(words.microphoneRefused);
    expect(await saying("SecurityError")).toBe(words.microphoneRefused);
  });

  it("says which scene it is speaking of, so that it is said where she pressed", async () => {
    const refused = setup({ measured: { ok: false, why: "unreadable" } });
    await refused.session.bringIn("scene-6", new Blob(["x"]));
    expect(refused.session.current).toMatchObject({ frameId: null, about: "scene-6" });
    const spare = setup({ keeps: false });
    await spare.session.bringIn("scene-2", new Blob(["x"]));
    expect(spare.session.current.about).toBe("scene-2");
    // The next thing she does takes it away, wherever it was said.
    void spare.session.bringIn("scene-3", new Blob(["x"]));
    expect(spare.session.current).toMatchObject({ notice: null, about: null });
  });

  it("keeps a take whose scene has gone, and says so: nothing is lost without a word", async () => {
    const { session, log } = setup({ writes: false, gone: true });
    await session.record("scene-1");
    await session.stop();
    expect(log.slice(-2)).toEqual([`write scene-1 take-1 ${SOUND.length}`, "keep scene-1"]);
    expect(session.current).toMatchObject({
      status: "idle",
      notice: words.sceneGone,
      about: "scene-1",
    });
    // And where this browser cannot keep it either, that is what is said.
    const lost = setup({ writes: false, gone: true, keeps: false });
    await lost.session.bringIn("scene-1", new Blob(["x"]));
    expect(lost.session.current.notice).toBe(words.sceneGoneLost);
  });

  it("throws a cancelled take away: nothing is written, the scene is let go", async () => {
    const { session, log, ticking } = setup();
    await session.record("scene-1");
    session.cancel();
    expect(log.slice(3)).toEqual(["cancel", "unprompt", "meter closed"]);
    expect(session.current.status).toBe("idle");
    expect(ticking()).toBe(false);
    await session.stop();
    expect(log.some((line) => line.startsWith("write"))).toBe(false);
  });

  it("lets go of a microphone that arrives after she cancelled the asking", async () => {
    let grant!: (stream: MediaStream) => void;
    const late = track();
    const { session, log } = setup({
      microphone: () =>
        new Promise<MediaStream>((resolve) => {
          grant = resolve;
        }),
    });
    const asking = session.record("scene-1");
    expect(session.current.status).toBe("asking");
    session.cancel();
    grant({ getTracks: () => [late] } as unknown as MediaStream);
    await asking;
    expect(late.stopped, "the microphone stayed on with nothing recording").toBe(1);
    expect(log.some((line) => line.startsWith("start"))).toBe(false);
  });

  it("says a recorder that died lost the take", async () => {
    const { session, log, die } = setup();
    await session.record("scene-1");
    die();
    expect(session.current).toMatchObject({ status: "idle", notice: words.recorderFailed });
    expect(log.at(-2)).toBe("unprompt");
  });

  it("stops and keeps a take that reaches the longest a scene may be", async () => {
    const { session, log, pass } = setup({ maxMs: 5000 });
    await session.record("scene-1");
    pass(4900);
    expect(session.current.status).toBe("recording");
    pass(100);
    await settle();
    expect(log).toContain("keep scene-1");
    expect(session.current.status).toBe("idle");
  });

  it("brings in a file as a scene's voice, the same way", async () => {
    const { session, log } = setup();
    await session.bringIn("scene-2", new Blob(["mp3"], { type: "audio/mpeg" }));
    expect(log).toEqual(["measure", `write scene-2 take-1 ${SOUND.length}`, "keep scene-2"]);
    expect(session.current.status).toBe("idle");
  });

  it("says why a file cannot be a voice, and writes nothing", async () => {
    for (const why of ["unreadable", "too-long", "too-large"] as const) {
      const { session, log } = setup({ measured: { ok: false, why } });
      await session.bringIn("scene-2", new Blob(["x"]));
      expect(session.current.notice).toBe(words.refused[why]);
      expect(log).toEqual(["measure"]);
    }
  });

  it("says the take is on its scene when only the spare copy could not be kept", async () => {
    const { session, log } = setup({ keeps: false });
    await session.bringIn("scene-2", new Blob(["x"]));
    expect(log).toContain(`write scene-2 take-1 ${SOUND.length}`);
    expect(session.current).toMatchObject({ status: "idle", notice: words.notKeptHere });
  });

  it("holds a take whose scene someone else has, and writes it once they let go", async () => {
    let theirs = true;
    const { session, log, pass, ticking } = setup({ held: () => theirs });
    await session.record("scene-3");
    void session.stop();
    await settle();
    // Refused by the engine while they hold it: neither lost nor called unreadable.
    expect(session.current).toMatchObject({ status: "waiting", frameId: "scene-3", notice: null });
    pass(TAKE_TICK_MS);
    expect(session.current.status).toBe("waiting");
    expect(log).not.toContain("keep scene-3");

    theirs = false;
    pass(TAKE_TICK_MS);
    await settle();
    expect(log.slice(-2)).toEqual([`write scene-3 take-1 ${SOUND.length}`, "keep scene-3"]);
    expect(session.current).toMatchObject({ status: "idle", notice: null });
    expect(ticking()).toBe(false);
  });

  it("lets a take that is waiting for its scene be thrown away", async () => {
    let theirs = true;
    const { session, log, pass, ticking } = setup({ held: () => theirs });
    void session.bringIn("scene-3", new Blob(["x"]));
    await settle();
    expect(session.current.status).toBe("waiting");
    session.cancel();
    expect(ticking()).toBe(false);
    theirs = false;
    pass(TAKE_TICK_MS);
    await settle();
    expect(log).not.toContain("keep scene-3");
    expect(session.current.status).toBe("idle");
  });

  it("finishes a take under way by keeping it, says where it is, and begins no other", async () => {
    const { session, log } = setup();
    await session.record("scene-3");
    expect(await session.finish()).toEqual({
      frameId: "scene-3",
      id: VOICE.id,
      written: true,
      kept: true,
    });
    expect(log.slice(-2)).toEqual([`write scene-3 take-1 ${SOUND.length}`, "keep scene-3"]);
    const before = log.length;
    await session.record("scene-1");
    await session.bringIn("scene-1", new Blob(["x"]));
    expect(log).toHaveLength(before);
    expect(session.finish(), "nothing is on its way").toBeNull();
  });

  it("finishes a take that is already ending by waiting for the same end", async () => {
    const { session, log } = setup();
    await session.record("scene-3");
    void session.stop();
    expect(await session.finish()).toMatchObject({ written: true, kept: true });
    expect(log.filter((line) => line.startsWith("write"))).toHaveLength(1);
  });

  it("finishes the asking by letting the microphone go", async () => {
    let grant!: (stream: MediaStream) => void;
    const late = track();
    const { session, log } = setup({
      microphone: () => new Promise<MediaStream>((resolve) => (grant = resolve)),
    });
    const asking = session.record("scene-1");
    expect(session.finish()).toBeNull();
    grant({ getTracks: () => [late] } as unknown as MediaStream);
    await asking;
    expect(late.stopped, "the microphone stayed on with nobody able to stop it").toBe(1);
    expect(log.some((line) => line.startsWith("start"))).toBe(false);
  });

  it("does not wait for a scene someone else has: the take is kept in this browser", async () => {
    for (const waiting of [true, false]) {
      const { session, log, ticking } = setup({ held: () => true });
      await session.record("scene-3");
      if (waiting) {
        void session.stop();
        await settle();
        expect(session.current.status).toBe("waiting");
      }
      expect(await session.finish()).toMatchObject({ written: false, kept: true });
      expect(log).toContain("keep scene-3");
      expect(log.some((line) => line.startsWith("write"))).toBe(false);
      expect(ticking()).toBe(false);
    }
  });

  it("says a take that is nowhere is nowhere", async () => {
    const unread = setup({ measured: { ok: false, why: "unreadable" } });
    await unread.session.record("scene-3");
    expect(await unread.session.finish()).toMatchObject({ written: false, kept: false });
    const full = setup({ held: () => true, keeps: false });
    await full.session.record("scene-3");
    expect(await full.session.finish()).toMatchObject({ written: false, kept: false });
  });

  it("does one thing at a time", async () => {
    const { session, log } = setup();
    await session.record("scene-1");
    await session.record("scene-2");
    await session.bringIn("scene-2", new Blob(["x"]));
    expect(log.filter((line) => line.startsWith("start"))).toHaveLength(1);
    expect(log).not.toContain("measure");
    expect(session.current.frameId).toBe("scene-1");
  });
});
