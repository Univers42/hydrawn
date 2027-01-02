/**
 * Hard ceilings for anything crossing the wire. The engine trusts its own scene;
 * the API does not trust the network, so every unbounded field gets a bound here
 * and nowhere else.
 */

/** Highest `.osidraw` envelope version this service understands. */
export const SUPPORTED_OSIDRAW_VERSION = 1;

/**
 * Which build of the app wrote something, counted by what it can keep: raised by one in
 * each release that adds a field an element may carry or a word one may hold (`element.ts`),
 * and by nothing else; `tests/format.test.ts` turns red when it was forgotten.
 *
 * An older build strips what it does not know and saves the element back without it, so
 * the number goes wherever two builds can meet. On a save (`patchElementsSchema`) and on the
 * stored board, the older one is refused. In the `format.json` the built site serves, a tab
 * reads that it is behind, and stops (`reloadGate.ts`). In a live room, elements cross only
 * between tabs of the same number (`realtimeClient.ts`); a higher one there stops nobody by
 * itself, since it may not be out yet: it makes the tab ask the site. Absent means
 * `FORMAT_BEFORE_THE_GATE`.
 *
 * Never lowered, a revert included: a board saved at a higher number refuses every save
 * from a build below it, and reloading brings that build no nearer to it. Not the envelope's
 * `version` above, which an older tab must still be able to open.
 *
 * What each number added:
 *
 * - 2: a text's `fontWeight`, `letterSpacing` and `squeeze`.
 * - 3: a piece's `enter.at` and `enter.wait`, a tracing picture's `underlay`, and
 *   `strokeOptions.variability`.
 * - 4: a frame's `scene.pen`, what the film is seen drawn with.
 * - 5: a frame's `film`, the name of its presentation.
 */
export const FORMAT = 5;
export const MAX_FILM_NAME_LENGTH = 64;

/**
 * What a build that says no number is taken for, on a save and in a live room alike.
 *
 * The release that brought the number added no field, so a tab opened before it keeps all
 * that a build at 1 keeps: refusing it would protect nothing, and would split a room in two
 * without a word to either side. It falls behind by itself once `FORMAT` is 2.
 */
export const FORMAT_BEFORE_THE_GATE = 1;

/** Past any number of releases; a bound because everything on the wire has one. */
export const MAX_FORMAT = 1_000_000;

/**
 * A board is one MongoDB document with its elements embedded. At roughly 300
 * bytes per element this stays far under the 16MB document cap; the request body
 * limit in the API is the tighter, real guard.
 */
export const MAX_ELEMENTS_PER_BOARD = 20_000;

/** Freehand strokes are the only unbounded point array. */
export const MAX_POINTS_PER_ELEMENT = 10_000;

export const MAX_ID_LENGTH = 128;
export const MAX_TEXT_LENGTH = 10_000;
/**
 * The highest font family id a text may carry. Excalidraw's run 1–10 today; the headroom
 * lets a newer client's font survive a trip through the server, which keeps the id and
 * leaves drawing an unknown one to the engine (it falls back to the system stack).
 */
export const MAX_FONT_FAMILY = 64;
/**
 * A text's line height, as a multiple of its font size. Excalidraw's families use 1.15
 * to 1.25; outside this range lines overlap or drift apart past any use.
 */
export const MIN_LINE_HEIGHT = 0.5;
export const MAX_LINE_HEIGHT = 4;
/** How heavy a text's letters may be: a CSS weight, by the hundred. */
export const MIN_FONT_WEIGHT = 100;
export const MAX_FONT_WEIGHT = 900;
export const FONT_WEIGHT_STEP = 100;
/** The space after each letter, in em. Closer than this, letters lie on one another. */
export const MIN_LETTER_SPACING = -0.1;
export const MAX_LETTER_SPACING = 1;
/** How wide the letters are drawn, 1 as the face has them. */
export const MIN_SQUEEZE = 0.4;
export const MAX_SQUEEZE = 2;
export const MAX_COLOR_LENGTH = 64;
export const MAX_TITLE_LENGTH = 200;
/** An embed's address. Long enough for any real link, signed ones included. */
export const MAX_URL_LENGTH = 4096;

/** List endpoints paginate; this is the ceiling a caller can ask for. */
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 24;

/**
 * How deeply groups may nest.
 *
 * Nesting is unbounded in principle — a group can contain a group indefinitely — but a
 * wire format has to bound it, or a crafted document can carry an arbitrarily long array
 * per element. Thirty-two is far past any drawing anyone makes by hand and still cheap to
 * validate.
 */
export const MAX_GROUP_DEPTH = 32;

/**
 * The longest image a single element may carry, as its `data:` URL.
 *
 * The web app refuses files over 4MB after shrinking them to 1440px, and base64 costs a
 * third on top: 4MB of bytes is about 5.6MB of URL. Six leaves headroom for the header
 * and stays under the 8MB request body limit, so one image always fits in one autosave.
 *
 * It does **not** make a board of many images fit: a board is one MongoDB document and
 * the images live inline in it, so the 16MB document ceiling is reached at two or three
 * large pictures. The fix for that is a file store keyed by id, as Excalidraw has; see
 * `docs/reference/images.md`.
 */
export const MAX_IMAGE_DATA_URL_LENGTH = 6 * 1024 * 1024;

/**
 * The longest plan a picture may carry (`drawPlan`): the strokes it is drawn in along,
 * packed by the engine. The engine simplifies a plan until it is under this
 * (`scene/draw_plan.rs` › `MAX_DRAW_PLAN_LENGTH`), so a longer one is not the engine's.
 * Forty-eight thousand characters is some nine thousand points, far more than a picture
 * needs to be uncovered along, and it travels with every edit of its picture.
 */
export const MAX_DRAW_PLAN_LENGTH = 48_000;

/**
 * The longest sound a single frame may carry, as its `data:` URL: a scene's voice.
 *
 * The same ceiling as a picture, for the same reason — one always fits in one autosave
 * request. At the 32 kbit/s the app records at it is about eighteen minutes, which no
 * scene is: a scene lasts ten at most (`MAX_SCENE_HOLD_MS`). What it bounds is a file
 * brought in, which is kept as it came. The engine's `MAX_SOUND_CHARS`.
 */
export const MAX_SOUND_DATA_URL_LENGTH = 6 * 1024 * 1024;

/**
 * The largest board thumbnail the API stores. The engine renders it at most 480px on a
 * side, so a PNG of this size is a scene the front should not have tried to upload.
 */
export const MAX_THUMBNAIL_BYTES = 512 * 1024;
