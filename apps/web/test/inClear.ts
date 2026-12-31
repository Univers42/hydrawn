import { fromBase64Url, toBase64Url, utf8 } from "../../../packages/ai-link/src/bytes.ts";
import { toParts } from "../../../packages/ai-link/src/chunks.ts";

/**
 * What a frame on the relay says to somebody with no key: its own text, and whatever its
 * "sealed" bytes read as. A message is in base64 twice on its way (`chunks.ts`), so a word
 * looked for in the frame alone is never found, sealed or not.
 */
export function inClear(text: string): string {
  const frame = JSON.parse(text) as { payload?: { f?: { ct?: unknown } } };
  const ct = frame.payload?.f?.ct;
  if (typeof ct !== "string") return text;
  const plain = read(ct);
  let data = "";
  try {
    data = read((JSON.parse(plain) as { data: string }).data);
  } catch {
    // Sealed: not a part of a message to anybody but its two ends.
  }
  return [text, plain, data].join("\n");
}

/** Bytes as text, whatever they are. */
const read = (base64: string): string =>
  new TextDecoder().decode(fromBase64Url(base64) ?? new Uint8Array(0));

/** A frame that carries `message` as it would be with nothing sealed: `inClear` reads it. */
export function unsealed(message: unknown): string {
  const ct = toBase64Url(utf8(JSON.stringify(toParts(0, message)[0])));
  return JSON.stringify({ type: "PUBLISH", payload: { v: 1, f: { v: 1, k: "data", ct } } });
}
