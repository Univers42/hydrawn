import {
  AAC_SAMPLES,
  aacConfig,
  aacLead,
  avcCodecs,
  bitrateFor,
  leadHeard,
  opusHead,
  opusLead,
  opusSamples,
} from "./codecs.ts";
import { STALL_MS, room } from "./encoderQueue.ts";
import { SOUND_CHANNELS, SOUND_RATE } from "./filmSound.ts";

/**
 * The browser's own encoders (WebCodecs), and whether they do what they say.
 *
 * **An encoder is believed when it has encoded something.** `isConfigSupported` is a
 * browser's word: Firefox has answered yes for VP9 and then refused the first picture, and
 * WebKit on a Mac took eight for H.264 and gave none back. So before a film is begun —
 * before the first picture is taken — a dozen pictures of its very size, handed over as the
 * film's are, and a third of a second of sound go through, and what comes back is what is
 * used.
 *
 * A packet's own time is not read, only counted: one browser stamps every packet of sound
 * with the same moment. Packets come in order, and how long each is, is in its bytes.
 *
 * The one place `VideoEncoder` and `AudioEncoder` are named; `e2e/videoExport.spec.ts`
 * and `e2e/filmFiles.spec.ts` are what run it.
 */

export type Container = "mp4" | "webm";

/** An encoder that has been seen to work. */
export interface PictureEncoder {
  config: VideoEncoderConfig;
  /** Matroska's name for it, for a WebM. */
  webmId: "V_VP9" | "V_VP8";
}

export interface SoundEncoder {
  config: AudioEncoderConfig;
  /** What the container has to carry for a decoder: an OpusHead, an AudioSpecificConfig. */
  head: Uint8Array;
  /** The encoder's own samples before the first of the film's. */
  lead: number;
}

/** A trial that has not ended by now is not going to: an encoder can take pictures and be silent. */
const TRIAL_MS = 8_000;

function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the encoder gave no answer")), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** Bytes a browser hands over as a buffer or as a view of one, as a copy of our own. */
export function bytesOf(source: AllowSharedBufferSource): Uint8Array {
  const view = ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
    : new Uint8Array(source);
  return view.slice();
}

function pictureConfigs(
  container: Container,
  width: number,
  height: number,
  fps: number,
): PictureEncoder[] {
  const shared = { width, height, framerate: fps, bitrate: bitrateFor(width, height, fps) };
  if (container === "mp4") {
    return avcCodecs(width, height, fps).map((codec) => ({
      // Lengths before each part and the parameters apart, as an MP4 keeps them.
      config: { ...shared, codec, avc: { format: "avc" as const } },
      webmId: "V_VP9" as const,
    }));
  }
  return [
    { config: { ...shared, codec: "vp09.00.40.08" }, webmId: "V_VP9" },
    { config: { ...shared, codec: "vp8" }, webmId: "V_VP8" },
  ];
}

const nextTurn = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/** How many pictures an encoder is tried with: more than any holds before it gives one. */
const TRIAL_PICTURES = 12;
/** An encoder that has taken nothing for this long is waiting for more than it will get. */
const TRIAL_STALL_MS = 2_000;

/**
 * The mode the last encoder of H.264 that worked was in. Where the browser's own choice
 * stalled once it does again, at any size, and the trial that finds out takes seconds.
 */
let quick = false;

/**
 * An encoder as it is and, after it, told to give each picture back as it comes
 * (`latencyMode: "realtime"`): it then looks at no picture ahead, which costs a drawing next
 * to nothing, and has none to wait for.
 */
function eitherWay(encoder: PictureEncoder, container: Container): PictureEncoder[] {
  const now: PictureEncoder = {
    ...encoder,
    config: { ...encoder.config, latencyMode: "realtime" },
  };
  return quick && container === "mp4" ? [now] : [encoder, now];
}

/** Whether `encoder` really encodes: some pictures of the size go through it. */
async function encodes({ config }: PictureEncoder, container: Container): Promise<boolean> {
  if (!(await VideoEncoder.isConfigSupported(config)).supported) return false;
  const canvas = Object.assign(document.createElement("canvas"), {
    width: config.width,
    height: config.height,
  });
  const context = canvas.getContext("2d");
  if (!context) return false;
  let failure: unknown = null;
  let pictures = 0;
  let described = false;
  const encoder = new VideoEncoder({
    output: (_chunk, metadata) => {
      pictures += 1;
      described ||= metadata?.decoderConfig?.description !== undefined;
    },
    error: (error) => (failure = error),
  });
  try {
    encoder.configure(config);
    for (let index = 0; index < TRIAL_PICTURES; index++) {
      const space = {
        waiting: () => encoder.encodeQueueSize,
        over: () => failure !== null,
        now: () => performance.now(),
        rest: nextTurn,
      };
      if (!(await room(space, TRIAL_STALL_MS))) return false;
      context.fillStyle = index % 2 === 0 ? "#ffffff" : "#ff0000";
      context.fillRect(0, 0, config.width, config.height);
      const frame = new VideoFrame(canvas, { timestamp: index * 40_000, duration: 40_000 });
      encoder.encode(frame, { keyFrame: index === 0 });
      frame.close();
    }
    await within(encoder.flush(), TRIAL_MS);
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  return failure === null && pictures === TRIAL_PICTURES && (container === "webm" || described);
}

/** The best encoder of pictures this browser has for `container` at this size, or `null`. */
export async function pictureEncoder(
  container: Container,
  width: number,
  height: number,
  fps: number,
): Promise<PictureEncoder | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
  const ways = pictureConfigs(container, width, height, fps).flatMap((each) =>
    eitherWay(each, container),
  );
  for (const encoder of ways) {
    try {
      if (!(await encodes(encoder, container))) continue;
      if (container === "mp4") quick = encoder.config.latencyMode === "realtime";
      return encoder;
    } catch {
      // A name this browser does not know, or an encoder that would not: the next one.
    }
  }
  return null;
}

/** Where the trial's burst begins, and how long it is, in samples. */
const BURST_AT = 9_600;
const BURST = 2_400;

/** A third of a second: silence, a loud tone, silence. */
function trialSound(): Float32Array[] {
  const samples = new Float32Array(16_384);
  for (let i = 0; i < BURST; i++) {
    // From its very first sample, a cosine: the loudest there is, at a known place.
    samples[BURST_AT + i] = 0.8 * Math.cos((2 * Math.PI * 1000 * i) / SOUND_RATE);
  }
  return Array.from({ length: SOUND_CHANNELS }, () => samples);
}

interface SoundPacket {
  data: Uint8Array;
  samples: number;
}

/**
 * Encodes sound handed over in pieces, in order. What a container is given: the packets,
 * and how long each is.
 */
export class SoundLine {
  private readonly packets: SoundPacket[] = [];
  private readonly encoder: AudioEncoder;
  private failure: unknown = null;
  private taken = 0;
  /** The encoder's description, once it has given one. */
  head: Uint8Array | null = null;

  constructor(config: AudioEncoderConfig) {
    this.encoder = new AudioEncoder({
      output: (chunk, metadata) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        const description = metadata?.decoderConfig?.description;
        if (description && !this.head) {
          const said = bytesOf(description);
          this.head = config.codec === "opus" ? said : aacConfig(said);
        }
        const samples = config.codec === "opus" ? opusSamples(data) : AAC_SAMPLES;
        this.packets.push({ data, samples });
      },
      error: (error) => (this.failure = error),
    });
    this.encoder.configure(config);
  }

  async add(channels: Float32Array[]): Promise<void> {
    if (this.failure) throw this.failure;
    const length = channels[0]?.length ?? 0;
    if (length === 0) return;
    const data = new Float32Array(length * channels.length);
    channels.forEach((channel, index) => data.set(channel, index * length));
    const sound = new AudioData({
      format: "f32-planar",
      sampleRate: SOUND_RATE,
      numberOfFrames: length,
      numberOfChannels: channels.length,
      timestamp: Math.round((this.taken * 1e6) / SOUND_RATE),
      data,
    });
    this.taken += length;
    this.encoder.encode(sound);
    sound.close();
    // The encoder works behind: let it catch up rather than queue the whole film.
    const space = {
      waiting: () => this.encoder.encodeQueueSize,
      over: () => this.failure !== null,
      now: () => performance.now(),
      rest: nextTurn,
    };
    if (!(await room(space, STALL_MS, 16))) {
      throw this.failure ?? new Error("this browser's encoder of sound stopped part way");
    }
  }

  /**
   * The packets that hold everything added after `lead` samples of the encoder's own. A
   * little silence goes in after it, or the last of the sound would stay in the encoder.
   */
  async finish(lead: number): Promise<SoundPacket[]> {
    const wanted = this.taken + lead;
    await this.add(Array.from({ length: SOUND_CHANNELS }, () => new Float32Array(8_192)));
    await within(this.encoder.flush(), 60_000);
    if (this.failure) throw this.failure;
    this.close();
    let samples = 0;
    return this.packets.filter((packet) => {
      const needed = samples < wanted;
      samples += packet.samples;
      return needed;
    });
  }

  /**
   * Lets the encoder go, once it is through with what it was given: closed in the middle of
   * it, WebKit on a Mac throws an error of its own at the page, which nobody can catch.
   */
  close(): void {
    const { encoder } = this;
    const end = (): void => {
      if (encoder.state !== "closed") encoder.close();
    };
    if (encoder.state === "configured") void encoder.flush().then(end, end);
    else end();
  }
}

/** Everything a decoder makes of `packets`, one channel. */
async function decoded(
  config: AudioEncoderConfig,
  head: Uint8Array | null,
  packets: readonly SoundPacket[],
): Promise<Float32Array> {
  const pieces: Float32Array[] = [];
  let failure: unknown = null;
  const decoder = new AudioDecoder({
    output: (sound) => {
      const piece = new Float32Array(sound.numberOfFrames);
      sound.copyTo(piece, { planeIndex: 0, format: "f32-planar" });
      pieces.push(piece);
      sound.close();
    },
    error: (error) => (failure = error),
  });
  try {
    decoder.configure({
      codec: config.codec,
      sampleRate: config.sampleRate,
      numberOfChannels: config.numberOfChannels,
      ...(head ? { description: head as BufferSource } : {}),
    });
    let samples = 0;
    for (const packet of packets) {
      const timestamp = Math.round((samples * 1e6) / SOUND_RATE);
      decoder.decode(
        new EncodedAudioChunk({ type: "key", timestamp, data: packet.data as BufferSource }),
      );
      samples += packet.samples;
    }
    await within(decoder.flush(), TRIAL_MS);
  } finally {
    if (decoder.state !== "closed") decoder.close();
  }
  if (failure) throw failure;
  const all = new Float32Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
  let at = 0;
  for (const piece of pieces) {
    all.set(piece, at);
    at += piece.length;
  }
  return all;
}

const SOUND_CONFIG: Record<Container, AudioEncoderConfig> = {
  mp4: {
    codec: "mp4a.40.2",
    sampleRate: SOUND_RATE,
    numberOfChannels: SOUND_CHANNELS,
    bitrate: 128_000,
  },
  webm: {
    codec: "opus",
    sampleRate: SOUND_RATE,
    numberOfChannels: SOUND_CHANNELS,
    bitrate: 96_000,
  },
};

/**
 * This browser's encoder of the sound `container` carries — AAC in an MP4, Opus in a WebM —
 * or `null` when it has none that works.
 *
 * An AAC encoder does not say how many samples of its own it begins with, and they differ:
 * a burst at a known sample goes through it and back through the browser's decoder, and
 * where it comes out is the answer. An Opus encoder says it in its header.
 */
export async function soundEncoder(container: Container): Promise<SoundEncoder | null> {
  if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") return null;
  const config = SOUND_CONFIG[container];
  try {
    if (!(await AudioEncoder.isConfigSupported(config)).supported) return null;
    const line = new SoundLine(config);
    let packets: SoundPacket[];
    try {
      await line.add(trialSound());
      packets = await line.finish(0);
    } finally {
      line.close();
    }
    if (packets.length === 0) return null;
    if (container === "webm") {
      const head = line.head ?? opusHead(SOUND_CHANNELS);
      return { config, head, lead: opusLead(head) };
    }
    if (!line.head) return null;
    let heard: number | null = null;
    try {
      heard = leadHeard(await decoded(config, line.head, packets), BURST_AT);
    } catch {
      // No decoder to ask: the usual lead is written.
    }
    return { config, head: line.head, lead: aacLead(heard) };
  } catch {
    return null;
  }
}

/** What this browser makes: the pictures and the sound of each container. */
export type FilmCan = Record<Container, { pictures: boolean; sound: boolean }>;

/** Asked once a page: the answer is the browser's and does not change. */
let asked: Promise<FilmCan> | null = null;

/**
 * What this browser can export, found by doing a little of it. For what the panel offers;
 * a film is tried again at its own size before it is begun.
 */
export function filmCan(): Promise<FilmCan> {
  asked ??= (async () => {
    const of = async (container: Container) => ({
      pictures: (await pictureEncoder(container, 640, 360, 30)) !== null,
      sound: (await soundEncoder(container)) !== null,
    });
    return { mp4: await of("mp4"), webm: await of("webm") };
  })();
  return asked;
}
