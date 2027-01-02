/**
 * Why "Find a command…" has nothing for a word: what there would be, with everything there
 * is selected on a board with scenes, and what is missing for it now.
 *
 * It is the registry itself, asked with a host behind which nothing happens; so a command
 * added there is known here, and no list of names is kept twice. The tests of the registry
 * use the same host, with their own spies over it.
 */
import type { EnterFacts } from "@osionos/draw-engine/types";
import { ANIMATE_WORDS } from "./animateWords.ts";
import {
  buildCommands,
  filterCommands,
  matchedWhole,
  type Command,
  type PaletteHost,
  type PaletteSelection,
} from "./commandPalette.ts";
import { FIND_WORDS } from "./findWords.ts";
import type { PaletteMore } from "./paletteMore.ts";
import { panelPlaces } from "./panelPlaces.ts";
import { PIECE_WORDS } from "./pieces.ts";
import type { ShapeActions } from "./shapeActions.ts";

const nothing = (): void => {};

/** Every row of the panel, but for those in `off`. */
export const everyRow = (off: readonly (keyof ShapeActions)[] = []): ShapeActions =>
  new Proxy({} as ShapeActions, { get: (_, row) => !off.includes(row as keyof ShapeActions) });

/** Something selected that every row is for. */
export const everythingSelected: PaletteSelection = {
  can: everyRow(),
  element: { locked: false, multi: true, grouped: false, vectorizeId: null, wrapFrame: true },
  switchable: true,
};

/** A thing in a scene that does nothing yet. */
export const NOT_ANIMATED = {
  kind: "draw",
  speed: "normal",
  motion: null,
  motionMixed: false,
} as unknown as EnterFacts;

const BOARD_SECTIONS = ["script", "scenes", "voice", "video", "library", "chat"] as const;

/** A board with no scene and nothing selected: what is there the first time. */
export function emptyBoard(): PaletteMore {
  return {
    film: {
      playScene: null,
      playVideo: null,
      before: null,
      next: null,
      record: null,
      bringIn: null,
      download: null,
      turnScene: null,
      sceneTurned: false,
      turnScenes: null,
      scenesTurned: false,
    },
    animate: null,
    places: panelPlaces({
      can: null,
      animate: false,
      scene: false,
      turned: false,
      count: 0,
      group: false,
      board: BOARD_SECTIONS,
    }),
    goTo: nothing,
    menu: {
      gallery: nothing,
      openFile: nothing,
      save: nothing,
      share: nothing,
      connectAi: nothing,
      shortcuts: nothing,
      report: nothing,
      reset: nothing,
      settings: nothing,
      background: nothing,
      gridSize: nothing,
      dynamicSize: nothing,
    },
  };
}

/** A board with scenes, and things of one selected. */
export function wholeBoard(): PaletteMore {
  const film: PaletteMore["film"] = {
    playScene: nothing,
    playVideo: nothing,
    before: nothing,
    next: nothing,
    record: nothing,
    bringIn: nothing,
    download: nothing,
    turnScene: nothing,
    sceneTurned: false,
    turnScenes: nothing,
    scenesTurned: false,
  };
  return {
    ...emptyBoard(),
    film,
    presentation: {
      name: null,
      actions: {
        put: nothing,
        out: nothing,
        choose: nothing,
        select: nothing,
        split: nothing,
      },
    },
    animate: { now: NOT_ANIMATED, keep: nothing },
    places: panelPlaces({
      can: everyRow(),
      animate: true,
      scene: true,
      turned: true,
      count: 2,
      group: false,
      board: BOARD_SECTIONS,
    }),
  };
}

export function paletteHost(overrides: Partial<PaletteHost> = {}): PaletteHost {
  return {
    setTool: nothing,
    takeEraser: nothing,
    insertShape: nothing,
    insertFigure: nothing,
    zoomIn: nothing,
    zoomOut: nothing,
    zoomReset: nothing,
    zoomToFit: nothing,
    zoomToFitSelectionInViewport: nothing,
    zoomToFitSelection: nothing,
    pickTheme: nothing,
    toggleGrid: nothing,
    toggleObjectsSnap: nothing,
    toggleFocusMode: nothing,
    toggleZenMode: nothing,
    openExport: nothing,
    openTemplates: nothing,
    openVideo: nothing,
    traceOver: nothing,
    toggleTracing: null,
    pickColour: nothing,
    nextPiece: null,
    openMermaid: nothing,
    openAi: nothing,
    enterPresent: nothing,
    // Not every board has these two, and no selection brings them.
    openRemote: null,
    toggleBand: null,
    openPath: nothing,
    presets: [],
    applyStylePreset: nothing,
    selection: null,
    run: nothing,
    applyStyle: nothing,
    openPicker: nothing,
    openShapeSwitch: nothing,
    copyStyles: nothing,
    addToLibrary: nothing,
    stepFontSize: nothing,
    vectorize: nothing,
    more: emptyBoard(),
    ...overrides,
  };
}

/** Every command there can be, for one thing selected and for several. */
function everyCommand(multi: boolean): Command[] {
  const element = { locked: false, multi, grouped: true, vectorizeId: "", wrapFrame: true };
  const more = wholeBoard();
  if (!multi) more.places = more.places.filter((place) => !SEVERAL.has(place.id));
  const selection = { ...everythingSelected, element };
  return buildCommands(paletteHost({ selection, more, nextPiece: nothing }));
}

/** The rows of the panel that are for two things or more. */
const SEVERAL: ReadonlySet<string> = new Set(["group", "align", "distribute"]);

/** Built once: the words do not change while the page is open. */
let ghosts: { all: Command[]; ofOne: ReadonlySet<string> } | null = null;

function why(missing: Command, offered: ReadonlySet<string>): string {
  const words = FIND_WORDS.nothing;
  if (missing.id.startsWith("film:")) return FIND_WORDS.noScene;
  if (missing.id.startsWith("editor:nextPiece")) return PIECE_WORDS.noScene;
  if (!ghosts!.ofOne.has(missing.id)) return words.selectSeveral;
  if (!offered.has("element:copy")) return words.selectOne;
  return missing.category === FIND_WORDS.groups.animate || missing.id === "go:appears"
    ? ANIMATE_WORDS.noScene
    : words.notForThis;
}

/**
 * The line for `query` over what is offered now: what to do first, where the command meant
 * is not there — nothing was found, or what was is not named by that word while the
 * missing one is ("red" finds "Redo") — or that there is no such command. `null` when
 * there is nothing to say.
 */
export function whyNothing(commands: readonly Command[], query: string): string | null {
  if (query.trim() === "") return null;
  ghosts ??= {
    all: everyCommand(true),
    ofOne: new Set(everyCommand(false).map((command) => command.id)),
  };
  const offered = new Set(commands.map((command) => command.id));
  const found = filterCommands(commands, query);
  const missing = filterCommands(ghosts.all, query).find((command) => !offered.has(command.id));
  if (!missing) return found.length === 0 ? FIND_WORDS.nothing.none : null;
  const named = (command: Command): boolean => matchedWhole(command, query);
  const meant = found.length === 0 || (named(missing) && !named(found[0]!));
  return meant ? why(missing, offered) : null;
}
