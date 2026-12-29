import { describe, expect, it } from "vitest";
import { KEPT_CLIPS, VoiceBank } from "./voiceBank.ts";

function setup(scenes: Record<string, { take: string; fromMs?: number; toMs?: number } | null>) {
  const asked: string[] = [];
  const bad = new Set<string>();
  const bank = new VoiceBank({
    plan: (frameId) => {
      const scene = scenes[frameId];
      return scene
        ? { id: scene.take, fromMs: scene.fromMs ?? 0, toMs: scene.toMs ?? 4000, gain: 2 }
        : undefined;
    },
    sound: (frameId) => (scenes[frameId] ? `sound of ${frameId}` : null),
    decode: async (sound) => {
      asked.push(sound);
      if (bad.has(sound)) throw new Error("EncodingError");
      return `decoded ${sound}`;
    },
  });
  const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  return { bank, asked, bad, settle };
}

describe("VoiceBank", () => {
  it("is ready at once for a scene with no voice", () => {
    const { bank, asked } = setup({ silent: null });
    expect(bank.ready("silent")).toBe(true);
    expect(bank.clip("silent")).toBeNull();
    expect(asked).toEqual([]);
  });

  it("decodes a scene's voice when first asked, once, and is ready when it is done", async () => {
    const { bank, asked, settle } = setup({ one: { take: "t1", fromMs: 300, toMs: 2500 } });
    expect(bank.ready("one")).toBe(false);
    expect(bank.ready("one")).toBe(false);
    expect(bank.clip("one")).toBeNull();
    await settle();
    expect(asked, "decoded once however often it is asked for").toEqual(["sound of one"]);
    expect(bank.ready("one")).toBe(true);
    expect(bank.clip("one")).toEqual({
      buffer: "decoded sound of one",
      fromMs: 300,
      toMs: 2500,
      gain: 2,
    });
  });

  it("lets a voice that cannot be decoded play silent rather than hold the show", async () => {
    const { bank, bad, settle } = setup({ one: { take: "t1" } });
    bad.add("sound of one");
    expect(bank.ready("one")).toBe(false);
    await settle();
    expect(bank.ready("one"), "a film that will not start for one bad file").toBe(true);
    expect(bank.clip("one")).toBeNull();
  });

  it("decodes a retake: it is another take", async () => {
    const scenes = { one: { take: "t1" } };
    const { bank, asked, settle } = setup(scenes);
    bank.ready("one");
    await settle();
    scenes.one = { take: "t2" };
    expect(bank.ready("one")).toBe(false);
    await settle();
    expect(asked).toHaveLength(2);
    expect(bank.ready("one")).toBe(true);
  });

  it("keeps only a few decoded takes, the latest", async () => {
    const scenes = Object.fromEntries(
      Array.from({ length: KEPT_CLIPS + 2 }, (_, i) => [`s${i}`, { take: `t${i}` }]),
    );
    const { bank, asked, settle } = setup(scenes);
    for (const frameId of Object.keys(scenes)) {
      bank.ready(frameId);
      await settle();
    }
    expect(bank.clip("s0"), "the first decoded is the first to go").toBeNull();
    expect(bank.clip(`s${KEPT_CLIPS + 1}`)).not.toBeNull();
    expect(bank.ready("s0")).toBe(false);
    await settle();
    expect(asked).toHaveLength(KEPT_CLIPS + 3);
  });

  it("waits for a voice when an export asks for it", async () => {
    const { bank } = setup({ one: { take: "t1" }, silent: null });
    expect(await bank.clipWhenDecoded("one")).toMatchObject({ buffer: "decoded sound of one" });
    expect(await bank.clipWhenDecoded("silent")).toBeNull();
    bank.forget();
    expect(bank.clip("one")).toBeNull();
  });
});
