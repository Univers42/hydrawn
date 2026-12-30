/**
 * What an encoder is asked for and what it hands back, as bytes: H.264's levels, Opus's
 * packets, where the first sound of a file really is. No browser here — `encoders.ts` has
 * the encoders — so each of these is a unit test.
 */

/** H.264's levels: the most 16-pixel blocks in a picture, and in a second (Table A-1). */
const AVC_LEVELS = [
  { level: 0x1f, picture: 3_600, second: 108_000 },
  { level: 0x20, picture: 5_120, second: 216_000 },
  { level: 0x28, picture: 8_192, second: 245_760 },
  { level: 0x2a, picture: 8_704, second: 522_240 },
  { level: 0x32, picture: 22_080, second: 589_824 },
  { level: 0x33, picture: 36_864, second: 983_040 },
  { level: 0x34, picture: 36_864, second: 2_073_600 },
] as const;

/** High, Main, and the Baseline an old phone reads: best first. */
const AVC_PROFILES = ["6400", "4d00", "4200"] as const;

/**
 * The names H.264 goes by for a picture of this size at this rate, best first: the lowest
 * level that holds it, since a player refuses a file that claims more than it can do.
 */
export function avcCodecs(width: number, height: number, fps: number): string[] {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const { level } =
    AVC_LEVELS.find((each) => blocks <= each.picture && blocks * fps <= each.second) ??
    AVC_LEVELS.at(-1)!;
  return AVC_PROFILES.map((profile) => `avc1.${profile}${level.toString(16).padStart(2, "0")}`);
}

/** The profiles whose description ends with what their colour is (ISO/IEC 14496-15, 5.3.3). */
const AVC_HIGH = [100, 110, 122, 144];

/**
 * An encoder's AVCDecoderConfigurationRecord, as the standard writes one. Firefox (155, in
 * the Playwright image) begins each parameter set with its header byte **twice**, leaves
 * the reserved bits at 0 and the High profile's last four bytes out: a forgiving player
 * finds its way, and a strict one refuses the file. A description that is right comes back
 * byte for byte, and one that cannot be read as it came.
 */
export function tidyAvcC(description: Uint8Array): Uint8Array {
  if (description.length < 7 || description[0] !== 1) return description;
  let at = 6;
  const sets = (count: number): Uint8Array[] | null => {
    const out: Uint8Array[] = [];
    for (let i = 0; i < count; i++) {
      const size = ((description[at] ?? 0) << 8) | (description[at + 1] ?? 0);
      const set = description.subarray(at + 2, at + 2 + size);
      if (size === 0 || set.length < size) return null;
      out.push(set);
      at += 2 + size;
    }
    return out;
  };
  const sequence = sets(description[5]! & 0x1f);
  const pictures = sequence && sets(description[at++] ?? 0);
  if (!sequence?.[0] || !pictures) return description;
  // After its header a sequence set says its profile, and there is no profile 0x67.
  const twice = sequence[0][0] === sequence[0][1];
  const once = (set: Uint8Array): Uint8Array =>
    twice && set[0] === set[1] ? set.subarray(1) : set;
  const first = once(sequence[0]);
  const written = (list: Uint8Array[]): number[] =>
    list.map(once).flatMap((set) => [set.length >> 8, set.length & 0xff, ...set]);
  const rest = [...description.subarray(at)];
  const profile = first[1]!;
  return Uint8Array.from([
    ...[1, profile, first[2]!, first[3]!, 0xfc | description[4]!, 0xe0 | sequence.length],
    ...written(sequence),
    pictures.length,
    ...written(pictures),
    // 4:2:0, eight bits, no more sets: what every picture made here is.
    ...(rest.length === 0 && AVC_HIGH.includes(profile) ? [0xfd, 0xf8, 0xf8, 0] : rest),
  ]);
}

/** About a bit for every ten pixels a second: sharp lines on flat paper need little. */
export function bitrateFor(width: number, height: number, fps: number): number {
  return Math.round(width * height * fps * 0.1);
}

/** Samples in one frame of Opus, at 48 kHz, by the packet's configuration (RFC 6716, 3.1). */
function opusFrame(config: number): number {
  const of = (sizes: readonly number[]): number => sizes[config % sizes.length]!;
  if (config < 12) return of([480, 960, 1920, 2880]);
  if (config < 16) return of([480, 960]);
  return of([120, 240, 480, 960]);
}

/** How many samples a packet of Opus is, at 48 kHz: said by its first byte or two. */
export function opusSamples(packet: Uint8Array): number {
  const toc = packet[0] ?? 0;
  const code = toc & 3;
  const frames = code === 0 ? 1 : code < 3 ? 2 : (packet[1] ?? 1) & 0x3f;
  return opusFrame(toc >> 3) * frames;
}

/** What libopus puts before the first sample at 48 kHz, for an encoder that does not say. */
const OPUS_USUAL_LEAD = 312;

/** An Opus identification header (RFC 7845, 5.1), for an encoder that hands none back. */
export function opusHead(channels: number, lead = OPUS_USUAL_LEAD): Uint8Array {
  const head = new Uint8Array(19);
  head.set([...("OpusHead" as const)].map((letter) => letter.charCodeAt(0)));
  const view = new DataView(head.buffer);
  view.setUint8(8, 1);
  view.setUint8(9, channels);
  view.setUint16(10, lead, true);
  view.setUint32(12, 48_000, true);
  return head;
}

/** The pre-skip an Opus header says: the encoder's own samples before the film's. */
export function opusLead(head: Uint8Array): number {
  if (head.length < 12) return OPUS_USUAL_LEAD;
  return new DataView(head.buffer, head.byteOffset).getUint16(10, true);
}

/**
 * One descriptor of MPEG-4 (ISO/IEC 14496-1, 8.3.3) at `at`: its tag, and where its body
 * is. Its length is seven bits a byte, up to four of them. `null` past the end.
 */
function descriptor(
  bytes: Uint8Array,
  at: number,
): { tag: number; from: number; to: number } | null {
  const tag = bytes[at];
  let from = at + 1;
  let length = 0;
  for (let part = 0; part < 4; part++) {
    const byte = bytes[from++];
    if (tag === undefined || byte === undefined) return null;
    length = (length << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) break;
  }
  return from + length <= bytes.length ? { tag: tag!, from, to: from + length } : null;
}

/**
 * An AAC encoder's AudioSpecificConfig — two bytes, for what is made here — out of what it
 * says of itself. WebKit on a Mac says it inside a whole ES descriptor, the box around it in
 * an MP4 and all; Chrome, and WebKit elsewhere, say it alone. The two cannot be taken for
 * one another: a config that began as the descriptor does would name no codec at all.
 */
export function aacConfig(description: Uint8Array): Uint8Array {
  const stream = descriptor(description, 0);
  if (stream?.tag !== 3) return description;
  // An id and flags, and nothing optional in what an encoder writes; then the decoder's,
  // whose own thirteen bytes come before the config.
  const decoder = descriptor(description, stream.from + 3);
  const config = decoder?.tag === 4 ? descriptor(description, decoder.from + 13) : null;
  return config?.tag === 5 ? description.subarray(config.from, config.to) : description;
}

/** Samples in a packet of AAC: always. */
export const AAC_SAMPLES = 1024;
/** Apple's encoder's priming, the longest in use: what is assumed when it is not measured. */
const AAC_USUAL_LEAD = 2112;

/**
 * What AAC encoders are known to begin with, and how near one a measurement counts as it:
 * one packet, WebKit's on Linux, two packets, and Apple's own, which Chrome and WebKit use
 * on a Mac.
 */
const KNOWN_LEADS = [1024, 1600, 2048, 2112] as const;
const LEAD_SLACK = 32;

/**
 * How far into `heard` — everything a decoder gave back — the burst that was encoded at
 * sample `at` begins: what the encoder put before the first sample. `null` when there is
 * no burst to be found.
 *
 * ponytail: found where the level first passes half its loudest, so it is some samples off,
 * and settled on a lead encoders are known to have when it is that near one.
 */
export function leadHeard(heard: Float32Array, at: number): number | null {
  let loudest = 0;
  for (const sample of heard) loudest = Math.max(loudest, Math.abs(sample));
  if (loudest < 0.05) return null;
  const first = heard.findIndex((sample) => Math.abs(sample) >= loudest / 2);
  const lead = first - at;
  return KNOWN_LEADS.find((known) => Math.abs(known - lead) <= LEAD_SLACK) ?? lead;
}

/**
 * The lead to write for an AAC encoder, from what was measured. A decoder cannot give the
 * first packet whole, so less than one is a decoder that took the priming off by itself,
 * and says nothing of the file.
 */
export function aacLead(measured: number | null): number {
  if (measured === null || measured < AAC_SAMPLES || measured > 4 * AAC_SAMPLES) {
    return AAC_USUAL_LEAD;
  }
  return measured;
}
