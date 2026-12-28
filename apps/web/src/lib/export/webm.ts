/**
 * A WebM muxer: encoded video frames in, a `.webm` file out.
 *
 * The browser encodes (`VideoEncoder`, WebCodecs); what it hands back is bare frames, and
 * a file is those frames in a container. WebM's container is Matroska, which is EBML: every
 * element is an id, a length and a body. This writes the handful a video-only file needs —
 * the header, the segment's info, one track, the frames in clusters, and cues so a player
 * can seek — and nothing else.
 *
 * Written here rather than installed, for the reason `gif.ts` is. The whole file is built in
 * memory, so every length is known when it is written and none is left "unknown": a file
 * with known lengths and a `Duration` is one every player can seek in, which the live
 * recorder's WebM is not (`docs/reference/recording.md`).
 *
 * Checked two ways: a reader written from the Matroska specification walks what this
 * writes (`webm.test.ts`), and a browser plays it (`e2e/videoExport.spec.ts`).
 */

export interface WebmFrame {
  data: Uint8Array;
  /** When the frame is shown, in milliseconds from the start. */
  timestampMs: number;
  /** A frame that needs no other to be decoded. A cluster begins on each. */
  key: boolean;
}

export interface WebmInput {
  width: number;
  height: number;
  /** The Matroska codec id: `V_VP9` or `V_VP8`. */
  codec: "V_VP9" | "V_VP8";
  frames: readonly WebmFrame[];
  /** The length of the whole video, in milliseconds. */
  durationMs: number;
}

/** A cluster's frames are timed relative to it in a signed 16-bit field. */
const MAX_CLUSTER_MS = 30_000;

const ID = {
  ebml: [0x1a, 0x45, 0xdf, 0xa3],
  ebmlVersion: [0x42, 0x86],
  ebmlReadVersion: [0x42, 0xf7],
  ebmlMaxIdLength: [0x42, 0xf2],
  ebmlMaxSizeLength: [0x42, 0xf3],
  docType: [0x42, 0x82],
  docTypeVersion: [0x42, 0x87],
  docTypeReadVersion: [0x42, 0x85],
  segment: [0x18, 0x53, 0x80, 0x67],
  info: [0x15, 0x49, 0xa9, 0x66],
  timecodeScale: [0x2a, 0xd7, 0xb1],
  duration: [0x44, 0x89],
  muxingApp: [0x4d, 0x80],
  writingApp: [0x57, 0x41],
  tracks: [0x16, 0x54, 0xae, 0x6b],
  trackEntry: [0xae],
  trackNumber: [0xd7],
  trackUid: [0x73, 0xc5],
  flagLacing: [0x9c],
  codecId: [0x86],
  trackType: [0x83],
  video: [0xe0],
  pixelWidth: [0xb0],
  pixelHeight: [0xba],
  cluster: [0x1f, 0x43, 0xb6, 0x75],
  timecode: [0xe7],
  simpleBlock: [0xa3],
  cues: [0x1c, 0x53, 0xbb, 0x6b],
  cuePoint: [0xbb],
  cueTime: [0xb3],
  cueTrackPositions: [0xb7],
  cueTrack: [0xf7],
  cueClusterPosition: [0xf1],
} as const;

type Part = Uint8Array | readonly number[];

function concat(parts: readonly Part[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A length as EBML writes one: the fewest bytes, the first marked with how many. */
export function ebmlSize(size: number): number[] {
  for (let bytes = 1; bytes <= 8; bytes++) {
    // All ones is reserved for "unknown", so a width holds one value fewer than its bits.
    if (size < 2 ** (7 * bytes) - 1) {
      const out: number[] = [];
      let rest = size;
      for (let i = 0; i < bytes; i++) {
        out.unshift(rest % 256);
        rest = Math.floor(rest / 256);
      }
      out[0]! |= 1 << (8 - bytes);
      return out;
    }
  }
  throw new Error(`too large for an EBML length: ${size}`);
}

/** An unsigned integer, big-endian, in the fewest bytes (at least one). */
function uint(value: number): number[] {
  const out: number[] = [];
  let rest = Math.max(0, Math.floor(value));
  do {
    out.unshift(rest % 256);
    rest = Math.floor(rest / 256);
  } while (rest > 0);
  return out;
}

function float64(value: number): Uint8Array {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, value);
  return bytes;
}

const ascii = (value: string): number[] => Array.from(value, (c) => c.charCodeAt(0));

/** An element that holds a value: its id, the value's length, the value. */
function leaf(id: readonly number[], value: Part): Uint8Array {
  return concat([id, ebmlSize(value.length), value]);
}

/** An element that holds other elements. */
function master(id: readonly number[], children: readonly Uint8Array[]): Uint8Array {
  const body = concat(children);
  return concat([id, ebmlSize(body.length), body]);
}

function block(frame: WebmFrame, clusterMs: number): Uint8Array {
  const relative = Math.round(frame.timestampMs - clusterMs);
  const head = new Uint8Array(4);
  // Track 1, as a one-byte EBML number; then when, relative to the cluster; then flags.
  head[0] = 0x81;
  new DataView(head.buffer).setInt16(1, relative);
  head[3] = frame.key ? 0x80 : 0x00;
  return leaf(ID.simpleBlock, concat([head, frame.data]));
}

/** The frames in clusters: a new one on each key frame, and before one runs too long. */
function clusters(frames: readonly WebmFrame[]): Array<{ startMs: number; bytes: Uint8Array }> {
  const out: Array<{ startMs: number; frames: WebmFrame[] }> = [];
  for (const frame of frames) {
    const current = out.at(-1);
    if (!current || frame.key || frame.timestampMs - current.startMs >= MAX_CLUSTER_MS) {
      out.push({ startMs: Math.round(frame.timestampMs), frames: [frame] });
    } else {
      current.frames.push(frame);
    }
  }
  return out.map(({ startMs, frames: inside }) => ({
    startMs,
    bytes: master(ID.cluster, [
      leaf(ID.timecode, uint(startMs)),
      ...inside.map((frame) => block(frame, startMs)),
    ]),
  }));
}

export function muxWebm({ width, height, codec, frames, durationMs }: WebmInput): Uint8Array {
  const header = master(ID.ebml, [
    leaf(ID.ebmlVersion, [1]),
    leaf(ID.ebmlReadVersion, [1]),
    leaf(ID.ebmlMaxIdLength, [4]),
    leaf(ID.ebmlMaxSizeLength, [8]),
    leaf(ID.docType, ascii("webm")),
    leaf(ID.docTypeVersion, [2]),
    leaf(ID.docTypeReadVersion, [2]),
  ]);
  const info = master(ID.info, [
    // One timecode unit is a millisecond.
    leaf(ID.timecodeScale, uint(1_000_000)),
    leaf(ID.duration, float64(durationMs)),
    leaf(ID.muxingApp, ascii("hydrawn")),
    leaf(ID.writingApp, ascii("hydrawn")),
  ]);
  const tracks = master(ID.tracks, [
    master(ID.trackEntry, [
      leaf(ID.trackNumber, [1]),
      leaf(ID.trackUid, [1]),
      leaf(ID.flagLacing, [0]),
      leaf(ID.codecId, ascii(codec)),
      // 1 is video.
      leaf(ID.trackType, [1]),
      master(ID.video, [leaf(ID.pixelWidth, uint(width)), leaf(ID.pixelHeight, uint(height))]),
    ]),
  ]);

  const made = clusters(frames);
  // Where each cluster starts, counted from the first byte of the segment's body: what a
  // cue points at.
  let position = info.length + tracks.length;
  const cuePoints = made.map((cluster) => {
    const point = master(ID.cuePoint, [
      leaf(ID.cueTime, uint(cluster.startMs)),
      master(ID.cueTrackPositions, [
        leaf(ID.cueTrack, [1]),
        leaf(ID.cueClusterPosition, uint(position)),
      ]),
    ]);
    position += cluster.bytes.length;
    return point;
  });
  // After the clusters, so adding them moves nothing they point at.
  const cues = cuePoints.length > 0 ? master(ID.cues, cuePoints) : new Uint8Array(0);

  const body = concat([info, tracks, ...made.map((cluster) => cluster.bytes), cues]);
  return concat([header, ID.segment, ebmlSize(body.length), body]);
}
