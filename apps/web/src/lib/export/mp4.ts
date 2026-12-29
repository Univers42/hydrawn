import { ArrayBufferTarget, Muxer } from "./vendor/mp4-muxer/index.ts";

/**
 * An MP4: encoded H.264 pictures in, and encoded sound beside them, a `.mp4` file out.
 *
 * The container is written by `mp4-muxer`, whose source is in `vendor/` with its licence
 * (`docs/reference/export.md` › "The MP4 writer"). This is the only file that knows it, so
 * it can be changed for another: what goes in and comes out here is this project's own.
 *
 * What is worked out here is **time**, which a phone's player is strict about:
 *
 * - An encoder may hand pictures over out of the order they are shown in, a picture made
 *   from the one after it. Each is then decoded at a time of its own, never after it is
 *   shown, and the track starts that much late: its edit list takes that off.
 * - An AAC encoder puts samples of its own before the first of the film's (its *priming*,
 *   20 to 50 ms). The sound's edit list starts after them and ends where the film does.
 */

export interface Mp4Frame {
  data: Uint8Array;
  /** Which picture of the film it is, from 0. In the order the encoder gave them. */
  index: number;
  key: boolean;
}

/** The sound, as AAC packets one after another (`encoders.ts` › `SoundLine`). */
export interface Mp4Sound {
  /** The encoder's own description: an AudioSpecificConfig. */
  head: Uint8Array;
  channels: number;
  sampleRate: number;
  /** How many samples of the encoder's own come before the first of the film's. */
  lead: number;
  packets: readonly { data: Uint8Array; samples: number }[];
}

export interface Mp4Input {
  width: number;
  height: number;
  /** Pictures a second, a whole number. */
  fps: number;
  /** How many pictures the film has. */
  pictures: number;
  /** The encoder's AVCDecoderConfigurationRecord. */
  avcC: Uint8Array;
  /** What the encoder says of its colours, when it does. */
  colorSpace?: VideoColorSpaceInit | null | undefined;
  frames: readonly Mp4Frame[];
  sound?: Mp4Sound | undefined;
}

/** What the writer has a number for. Anything else is left unsaid, never written wrong. */
const KNOWN = {
  primaries: ["bt709", "bt470bg", "smpte170m"],
  transfer: ["bt709", "smpte170m", "iec61966-2-1"],
  matrix: ["rgb", "bt709", "bt470bg", "smpte170m"],
} as const;

function sayable(space: VideoColorSpaceInit | null | undefined): VideoColorSpaceInit | null {
  if (!space) return null;
  const known = (list: readonly string[], value: string | null | undefined): boolean =>
    typeof value === "string" && list.includes(value);
  return known(KNOWN.primaries, space.primaries) &&
    known(KNOWN.transfer, space.transfer) &&
    known(KNOWN.matrix, space.matrix)
    ? space
    : null;
}

/**
 * How many pictures late the track has to start for every picture to be decoded no later
 * than it is shown: 0 when they come in order.
 */
export function reorderDelay(frames: readonly Pick<Mp4Frame, "index">[]): number {
  return frames.reduce((most, frame, decoded) => Math.max(most, decoded - frame.index), 0);
}

export function muxMp4(input: Mp4Input): Uint8Array {
  const { width, height, fps, pictures, frames, sound } = input;
  const seconds = pictures / fps;
  const delay = reorderDelay(frames);
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    // The description before the pictures: a player starts before it has the whole file.
    fastStart: "in-memory",
    video: {
      codec: "avc",
      width,
      height,
      frameRate: fps,
      ...(delay > 0 ? { mediaStart: delay / fps, presentedFor: seconds } : {}),
    },
    ...(sound
      ? {
          audio: {
            codec: "aac",
            numberOfChannels: sound.channels,
            sampleRate: sound.sampleRate,
            mediaStart: sound.lead / sound.sampleRate,
            presentedFor: seconds,
          },
        }
      : {}),
  });

  const colorSpace = sayable(input.colorSpace);
  const picture = 1e6 / fps;
  // The two are laid down by turns, in the order they are played, so a player that reads
  // the file as it comes never waits for one of them.
  let samples = 0;
  let next = 0;
  const addSoundBefore = (until: number): void => {
    while (sound && next < sound.packets.length) {
      const at = (samples * 1e6) / sound.sampleRate;
      if (at > until) return;
      const packet = sound.packets[next]!;
      const long = (packet.samples * 1e6) / sound.sampleRate;
      const description = {
        decoderConfig: {
          codec: "mp4a.40.2",
          numberOfChannels: sound.channels,
          sampleRate: sound.sampleRate,
          description: sound.head,
        },
      };
      muxer.addAudioChunkRaw(packet.data, "key", at, long, next === 0 ? description : undefined);
      samples += packet.samples;
      next += 1;
    }
  };
  frames.forEach((frame, decoded) => {
    addSoundBefore(decoded * picture);
    const shown = (frame.index + delay) * picture;
    muxer.addVideoChunkRaw(
      frame.data,
      frame.key ? "key" : "delta",
      shown,
      picture,
      decoded === 0
        ? {
            decoderConfig: {
              codec: "avc1",
              description: input.avcC,
              ...(colorSpace ? { colorSpace } : {}),
            },
          }
        : undefined,
      shown - decoded * picture,
    );
  });
  addSoundBefore(Infinity);
  muxer.finalize();
  return new Uint8Array(target.buffer);
}
