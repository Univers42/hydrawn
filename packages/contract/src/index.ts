/**
 * @drawnosaurus/contract — the wire contract shared by web and api.
 *
 * Everything here is transport-shaped: schemas that validate untrusted JSON, and
 * the pure merge/geometry primitives both sides need. No Fastify, no Mongo, no
 * DOM — so it stays testable on its own and cannot drag infrastructure into a
 * consumer.
 */

export {
  ACT_EASES,
  ARROWHEADS,
  DRAW_ELEMENT_TYPES,
  ENTER_KINDS,
  ENTER_SPEEDS,
  FIGURE_KINDS,
  FILL_STYLES,
  LEAVE_KINDS,
  LEGACY_ARROWHEADS,
  MAX_ACTS,
  MAX_CUT_SAMPLES,
  MAX_ACTS_EVERY_MS,
  MAX_ACT_AT_MS,
  MAX_ACT_OVER_MS,
  MAX_ACT_SCALE,
  MAX_ACT_TURN,
  MAX_LOOSE_MS,
  MAX_MOTIONS,
  MAX_SCENE_HOLD_MS,
  FILM_RATES,
  MAX_SCENE_STEP,
  MAX_STAY_MS,
  MAX_WAIT_MS,
  MAX_VOICE_ENV_LENGTH,
  MAX_VOICE_GAIN,
  MAX_VOICE_ID_LENGTH,
  MIN_ACTS_EVERY_MS,
  MIN_ACT_SCALE,
  MIN_VOICE_GAIN,
  MOTION_AMOUNTS,
  MOTION_KINDS,
  DRAWS_WITH,
  SCENE_TRANSITIONS,
  STROKE_STYLES,
  WIPE_FROMS,
  WIRE_ARROWHEADS,
  DRAW_ORDERS,
  drawElementSchema,
  type DrawElementDto,
  type DrawElementType,
} from "./element.ts";

export {
  BLOB_FIELDS,
  blobKept,
  blobsOf,
  withoutBlobs,
  type BlobBearer,
  type BlobField,
} from "./blobs.ts";

export {
  boardListSchema,
  boardSchema,
  boardSummarySchema,
  createBoardSchema,
  errorSchema,
  listQuerySchema,
  boardQuerySchema,
  osidrawFileSchema,
  patchElementsSchema,
  renameBoardSchema,
  replaceBoardSchema,
  slugSchema,
  type ApiError,
  type Board,
  type BoardList,
  type BoardSummary,
  type CreateBoardBody,
  type ListQuery,
  type OsidrawFile,
  type PatchElementsBody,
  type ReplaceBoardBody,
} from "./board.ts";

export { elementBounds, sceneBounds, worldBoundsSchema, type WorldBounds } from "./bounds.ts";

export {
  applyOrder,
  compareStamps,
  isNewer,
  liveElements,
  reconcileElements,
  type Reconcilable,
  type ReconcileResult,
  type VersionStamp,
} from "./reconcile.ts";

export {
  DEFAULT_PAGE_SIZE,
  FORMAT,
  FORMAT_BEFORE_THE_GATE,
  MAX_COLOR_LENGTH,
  MAX_ELEMENTS_PER_BOARD,
  MAX_FORMAT,
  MAX_ID_LENGTH,
  MAX_DRAW_PLAN_LENGTH,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_PAGE_SIZE,
  MAX_POINTS_PER_ELEMENT,
  MAX_SOUND_DATA_URL_LENGTH,
  MAX_TEXT_LENGTH,
  MAX_THUMBNAIL_BYTES,
  MAX_TITLE_LENGTH,
  SUPPORTED_OSIDRAW_VERSION,
} from "./limits.ts";

export {
  isAddressHost,
  isLoopbackHost,
  lanLinkSchema,
  networkKindSchema,
  shareInfoSchema,
  shareRoleSchema,
  tunnelStateSchema,
  type LanLink,
  type NetworkKind,
  type ShareInfo,
  type ShareRole,
  type TunnelState,
} from "./share.ts";

export type { BoardStore, PatchAck, ScenePatch, StampedElement } from "./boardStore.ts";

export { isPngBytes } from "./thumbnail.ts";
