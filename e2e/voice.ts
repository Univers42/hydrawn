import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type Page } from "@playwright/test";

/**
 * A known sound in place of a microphone, and the ear to check what comes back.
 *
 * A voice spec that only asserts "a sound was stored" passes on silence. So what is fed
 * in is a **click track**: four short tones at uneven, known times in a two-second loop
 * ({@link CLICKS}). Uneven so that whatever part of the loop a take happens to start in,
 * the gaps between the tones it holds are the track's and nothing else's.
 *
 * How a browser test can stand in for a microphone, both ways:
 *
 * - **Chromium** takes a file as its microphone: `--use-fake-device-for-media-stream`
 *   with `--use-file-for-fake-audio-capture=<wav>`, and `--use-fake-ui-for-media-stream`
 *   answers the permission prompt ({@link fakeMicrophoneArgs}). This is the real capture
 *   path: `getUserMedia`, its constraints and the browser's own audio processing.
 * - **Any browser**, WebKit and Firefox included, can be handed a stream made in the page
 *   ({@link fakeMicrophone}): `getUserMedia` is replaced by one that plays the same track
 *   through a `MediaStreamAudioDestinationNode`. No permission, no device, no processing.
 *
 * Listening is measurement: the tones are found in decoded samples ({@link tonesIn}), in
 * a take as it is stored and in what the page plays (`window.__voiceOut`, development
 * builds).
 */

export const CLICKS = {
  /** The loop's length. */
  loopMs: 2000,
  /** When each tone begins. The gaps are 250, 500, 750 and — round the loop — 500. */
  atMs: [100, 350, 850, 1600],
  /** How long a tone lasts. */
  toneMs: 60,
  hz: 1000,
  level: 0.6,
  sampleRate: 48_000,
} as const;

/** The gaps between one tone and the next, round the loop, in milliseconds. */
export const CLICK_GAPS = CLICKS.atMs.map(
  (at, index) =>
    (CLICKS.atMs[(index + 1) % CLICKS.atMs.length]! - at + CLICKS.loopMs) % CLICKS.loopMs ||
    CLICKS.loopMs,
);

/** One loop of the click track as samples, -1 to 1. */
function clickSamples(): Float32Array {
  const { loopMs, atMs, toneMs, hz, level, sampleRate } = CLICKS;
  const samples = new Float32Array((loopMs * sampleRate) / 1000);
  for (const at of atMs) {
    const from = (at * sampleRate) / 1000;
    const count = (toneMs * sampleRate) / 1000;
    for (let i = 0; i < count; i++) {
      // Faded in and out over 3 ms, so a tone is a tone and not two clicks.
      const edge = Math.min(1, i / 144, (count - i) / 144);
      samples[from + i] = level * edge * Math.sin((2 * Math.PI * hz * i) / sampleRate);
    }
  }
  return samples;
}

/** The click track as a WAV file: one loop, one channel, 16 bits at 48 kHz. */
export function clickTrackWav(): Buffer {
  const samples = clickSamples();
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((sample, at) => data.writeInt16LE(Math.round(sample * 32767), at * 2));
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(CLICKS.sampleRate, 24);
  header.writeUInt32LE(CLICKS.sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/**
 * The least a take holds, in milliseconds, when its clock showed `seconds` as it was
 * stopped: all of them but the last. **A take is always shorter than its clock.** The clock
 * is the page's, from the call that starts the recorder; the sound is what the microphone
 * gave since, in whole packets of 60 ms, of which the last, unfinished, is not kept. So one
 * stopped at 6.03 s holds 6.00 s, and is right to. 76 takes were 1 to 71 ms short
 * (Chromium, 2026-12-30), and one, on a machine doing other work, more than a third of a
 * second. That nothing is missing from inside a take is for its tones to say
 * ({@link tonesOfSound}), not its length.
 */
export const leastTakeMs = (seconds: number): number => (seconds - 1) * 1000;

let written: string | null = null;

/** The click track on disk, for the browser that takes a file as its microphone. */
function clickTrackFile(): string {
  written ??= join(mkdtempSync(join(tmpdir(), "clicks-")), "clicks.wav");
  writeFileSync(written, clickTrackWav());
  return written;
}

/** Whether this run's browser is the one that takes a file as its microphone. */
export const FILE_MICROPHONE =
  process.env.E2E_BROWSER !== "webkit" && process.env.E2E_BROWSER !== "firefox";

/**
 * Chromium's switches for a microphone that is the click track, looping, with the
 * permission prompt answered yes. For `test.use({ launchOptions: { args } })`.
 */
export function fakeMicrophoneArgs(): string[] {
  return [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-audio-capture=${clickTrackFile()}`,
  ];
}

/**
 * Replaces the page's microphone by the click track, played in the page: for a browser
 * with no switch for it. `refuse` makes it the microphone she said no to. Call before the
 * page is opened.
 */
export async function fakeMicrophone(
  page: Page,
  options: { refuse?: boolean } = {},
): Promise<void> {
  await page.addInitScript(
    ({ samples, sampleRate, refuse }) => {
      // On the prototype: Safari's engine makes `navigator.mediaDevices` anew once nothing
      // holds it, and what was set on the first one is gone with it.
      MediaDevices.prototype.getUserMedia = async () => {
        if (refuse) throw new DOMException("Permission denied", "NotAllowedError");
        const context = new AudioContext();
        // Made inside her press on Record, and asked to run: one made any earlier, or left
        // to itself, stays silent in some engines. Not waited for — where the engine will
        // not run it, the take is silence and the spec says so, rather than hang.
        void context.resume();
        const buffer = context.createBuffer(1, samples.length, sampleRate);
        buffer.copyToChannel(Float32Array.from(samples), 0);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const out = context.createMediaStreamDestination();
        source.connect(out);
        source.start();
        return out.stream;
      };
    },
    {
      samples: [...clickSamples()],
      sampleRate: CLICKS.sampleRate,
      refuse: options.refuse ?? false,
    },
  );
}

/**
 * Skips the test where this browser records nothing: the image's WebKit has no
 * `MediaRecorder`, and Safari's own has one. Asked of the page, not of the browser's name.
 */
export async function needsRecorder(page: Page): Promise<void> {
  const none = await page.evaluate(() => typeof MediaRecorder === "undefined");
  test.skip(none, "this browser has no MediaRecorder");
}

/** A scene's voice as the engine lists it (`engine.sceneVoices`), without its loudness. */
export interface ListedVoice {
  frameId: string;
  id: string;
  ms: number;
  playedMs: number;
  from?: number;
  to?: number;
  gain?: number;
  hasSound: boolean;
  chars: number;
}

/** What the engine says of the scenes' voices. */
export function sceneVoices(page: Page): Promise<ListedVoice[]> {
  return page.evaluate(() =>
    (window.__drawEngine as unknown as { sceneVoices(): (ListedVoice & { env?: string })[] })
      .sceneVoices()
      .map(({ env: _loudness, ...voice }) => voice),
  );
}

/** The sound of scene `frameId`, as its `data:` URL, or `null` when it has none here. */
export function sceneSound(page: Page, frameId: string): Promise<string | null> {
  return page.evaluate(
    (id) =>
      (window.__drawEngine as unknown as { sceneSound(id: string): string | null }).sceneSound(id),
    frameId,
  );
}

/**
 * When each tone begins in `samples`, in milliseconds: where the level, read every 2 ms,
 * first passes a third of the loudest after at least 50 ms under it. Runs in the page.
 */
export function tonesIn(samples: number[] | Float32Array, sampleRate: number): number[] {
  const step = Math.max(1, Math.round(sampleRate / 500));
  const levels: number[] = [];
  for (let at = 0; at + step <= samples.length; at += step) {
    let peak = 0;
    for (let i = at; i < at + step; i++) peak = Math.max(peak, Math.abs(samples[i]!));
    levels.push(peak);
  }
  const loudest = levels.reduce((a, b) => Math.max(a, b), 0);
  if (loudest < 0.01) return [];
  const starts: number[] = [];
  let quiet = 25;
  levels.forEach((level, at) => {
    if (level >= loudest / 3) {
      if (quiet >= 25) starts.push((at * step * 1000) / sampleRate);
      quiet = 0;
    } else {
      quiet += 1;
    }
  });
  return starts;
}

/** Decodes a stored sound in the page and finds its tones. */
export async function tonesOfSound(page: Page, sound: string): Promise<number[]> {
  const decoded = await page.evaluate(async (url) => {
    const bytes = await (await fetch(url)).arrayBuffer();
    const context = new AudioContext();
    const buffer = await context.decodeAudioData(bytes);
    await context.close();
    return { samples: [...buffer.getChannelData(0)], sampleRate: buffer.sampleRate };
  }, sound);
  return tonesIn(decoded.samples, decoded.sampleRate);
}

declare global {
  interface Window {
    __voiceOut?: { context: AudioContext; output: AudioNode };
    __heard?: {
      /** The loudest sample of each block the page played, and the context time it began at. */
      blocks: [number, number][];
      /** The page's clock against the audio's: the least `performance.now() - currentTime` seen. */
      offsetMs: number;
      /** The scene's clock at every frame the engine was shown: `[performance.now(), tMs]`. */
      clock: [number, number][];
    };
  }
}

/**
 * Starts listening to what the page plays: the level of every block of 128 samples that
 * passes the voices' output (`window.__voiceOut`), stamped by the audio thread with the
 * time it is for — and beside it the scene's clock at every frame the engine is shown
 * (`setPlayback`), on the page's clock. The page must have made its audio already: a take
 * recorded, or a sound brought in.
 *
 * The two clocks are tied by watching both: `performance.now() - context.currentTime` is
 * read once a frame, and its least value is how far apart they are (the audio's clock
 * moves a block at a time, so every other reading is that plus a wait).
 */
export async function startListening(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const out = window.__voiceOut;
    if (!out) throw new Error("the page has made no sound yet");
    const { context, output } = out;
    const heard: NonNullable<Window["__heard"]> = {
      blocks: [],
      offsetMs: Number.POSITIVE_INFINITY,
      clock: [],
    };
    window.__heard = heard;
    const code = `registerProcessor("ear", class extends AudioWorkletProcessor {
      process(inputs) {
        const samples = inputs[0] && inputs[0][0];
        let peak = 0;
        if (samples) for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
        this.port.postMessage([currentTime, peak]);
        return true;
      }
    });`;
    await context.audioWorklet.addModule(
      URL.createObjectURL(new Blob([code], { type: "text/javascript" })),
    );
    const ear = new AudioWorkletNode(context, "ear");
    ear.port.onmessage = (event) => heard.blocks.push(event.data as [number, number]);
    output.connect(ear);
    // It writes nothing out; joined to the loudspeaker so every engine keeps running it.
    ear.connect(context.destination);
    const watch = (): void => {
      heard.offsetMs = Math.min(heard.offsetMs, performance.now() - context.currentTime * 1000);
      requestAnimationFrame(watch);
    };
    watch();
    const engine = window.__drawEngine as unknown as {
      setPlayback: (frameId: string, tMs: number, showMs?: number) => void;
    };
    const show = engine.setPlayback.bind(engine);
    engine.setPlayback = (frameId, tMs, showMs) => {
      heard.clock.push([performance.now(), tMs]);
      show(frameId, tMs, showMs);
    };
  });
}

/**
 * What was heard since {@link startListening}: for each tone, where the scene's clock
 * stood when it began, in milliseconds. A tone heard while the clock was not running is
 * not listed.
 */
export async function heardTones(page: Page): Promise<number[]> {
  const heard = await page.evaluate(() => window.__heard!);
  const loudest = heard.blocks.reduce((most, [, peak]) => Math.max(most, peak), 0);
  if (loudest < 0.01) return [];
  const tones: number[] = [];
  let quietSince = Number.NEGATIVE_INFINITY;
  let quiet = true;
  for (const [time, peak] of heard.blocks) {
    const at = heard.offsetMs + time * 1000;
    if (peak >= loudest / 3) {
      if (quiet && at - quietSince >= 50) tones.push(at);
      quiet = false;
    } else {
      if (!quiet) quietSince = at;
      quiet = true;
    }
  }
  return tones.flatMap((at) => {
    // The scene's clock at that moment: between the two frames either side of it.
    const after = heard.clock.findIndex(([when]) => when >= at);
    if (after <= 0) return [];
    const [t0, s0] = heard.clock[after - 1]!;
    const [t1, s1] = heard.clock[after]!;
    return [s0 + ((s1 - s0) * (at - t0)) / Math.max(1e-6, t1 - t0)];
  });
}
