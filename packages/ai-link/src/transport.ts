/**
 * The sealed channel without the AI: the session, the relay socket and the parts, for
 * another pair of pages to talk over. The phone remote is one
 * (`apps/web/src/lib/remote/`, `docs/reference/remote.md`): its phone page loads this and
 * neither the AI's tools nor its guide, which the package's index brings.
 */
export {
  concat,
  fromBase64Url,
  fromUtf8,
  randomBytes,
  toBase64Url,
  utf8,
  type Bytes,
} from "./bytes.ts";
export { Assembler, LinkChunkError, toParts } from "./chunks.ts";
export type { Pairing } from "./code.ts";
export { BridgeSession, PageSession, READY_EVERY_MS, type Envelope, type Who } from "./session.ts";
export {
  RelayChannel,
  systemSocket,
  systemTimers,
  type ChannelState,
  type OpenSocket,
  type SocketLike,
  type Timers,
} from "./socket.ts";
