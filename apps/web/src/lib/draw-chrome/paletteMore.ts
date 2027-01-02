/**
 * What "Find a command…" offers beside the oracle's commands and the panel's styles
 * (`commandPalette.ts`): the film, every way a thing can appear and move, the rows of the
 * panel as places to go to, and the rows of the main menu it did not have.
 *
 * Plain and DOM-free as the rest of the registry is: every action is the host's.
 */
import type { DrawEngine } from "@osionos/draw-engine/engine";
import type { EnterFacts, EnterKind, EnterSpeed, MotionKind } from "@osionos/draw-engine/types";
import { AI_CONNECT_LABEL } from "./aiConnect.ts";
import { ANIMATE_PRESETS, applyPreset } from "./animatePresets.ts";
import type { Choice, PreviewGroup } from "./animatePreview.ts";
import { ANIMATE_WORDS, ANIMATE_WORDS_EN, ANIMATE_WORDS_FR } from "./animateWords.ts";
import { BACK_WORDS } from "./backWords.ts";
import type { Command } from "./commandPalette.ts";
import { FIND_WORDS as WORDS } from "./findWords.ts";
import {
  ENTER_KIND_OPTIONS,
  ENTER_SPEED_OPTIONS,
  MOTION_KIND_OPTIONS,
  motionChoice,
} from "./inspector.ts";
import type { PanelPlace } from "./panelPlaces.ts";
import { shortcutFor } from "./shortcutRegistry.ts";
import { shortcutLabel } from "./shortcuts.ts";

/** An action there may be nothing to do it to: `null` leaves its command out. */
type Maybe = (() => void) | null;

import { FILMS_WORDS as fw } from "./filmsWords.ts";
export interface PaletteMore {
  presentation?: { name: string | null; actions: Record<keyof typeof fw.find, Maybe> };
  film: {
    playScene: Maybe;
    playVideo: Maybe;
    before: Maybe;
    next: Maybe;
    record: Maybe;
    bringIn: Maybe;
    download: Maybe;
    /** Turns the scene meant over to what is said, or back. */
    turnScene: Maybe;
    /** Whether it is turned already, which is what the command says it would do. */
    sceneTurned: boolean;
    /** The same of every scene at once. */
    turnScenes: Maybe;
    scenesTurned: boolean;
  };
  /** What is selected is in a scene: how it appears and moves now, and how a pick is kept. */
  animate: {
    now: EnterFacts;
    keep: (choice: Choice, write: (engine: DrawEngine) => void, playOn: boolean) => void;
  } | null;
  places: readonly PanelPlace[];
  goTo: (place: PanelPlace) => void;
  menu: {
    gallery: Maybe;
    openFile: () => void;
    save: () => void;
    share: Maybe;
    connectAi: Maybe;
    shortcuts: () => void;
    report: () => void;
    reset: () => void;
    settings: () => void;
    background: () => void;
    gridSize: () => void;
    dynamicSize: () => void;
  };
}

type Offer = Omit<Command, "category" | "run"> & { run: Maybe };

const offered = (category: string, offers: readonly Offer[]): Command[] =>
  offers.flatMap(({ run, ...offer }) => (run ? [{ ...offer, category, run }] : []));

/** Both languages' names of one choice, its row's, and the value it has always had. */
function saidOf(
  value: string,
  rows: readonly { label: string; choices: Record<string, string> }[],
  old: string,
): string[] {
  return [
    ...rows.map((row) => `${row.label}: ${row.choices[value] ?? ""}`),
    `animate ${value}`,
    `${old} ${value}`,
  ];
}

function animateCommands({ now, keep }: NonNullable<PaletteMore["animate"]>): Command[] {
  const words = ANIMATE_WORDS;
  const both = [ANIMATE_WORDS_EN, ANIMATE_WORDS_FR];
  const enter = both.map((each) => each.enter);
  const speed = both.map((each) => ({ label: each.speed.aria, choices: each.speed.choices }));
  const moves = both.map((each) => ({
    label: each.motion.names[0].kinds,
    choices: each.motion.choices,
  }));
  const ready = both.map((each) => each.presets);
  const choice = (
    group: PreviewGroup,
    row: string,
    value: string,
    name: string,
    draft: Choice["draft"],
    same: boolean,
  ): Choice => ({ group, row, value, name, draft, same });
  return [
    ...ENTER_KIND_OPTIONS.map(({ label, value }) => {
      const kind = value as EnterKind;
      const draft = { enter: { kind } };
      return {
        id: `animate:appears:${kind}`,
        label: `${words.enter.label}: ${label}`,
        category: WORDS.groups.animate,
        keywords: saidOf(kind, enter, "enter"),
        run: () =>
          keep(
            choice("enter", "enter", kind, label, draft, now.kind === kind),
            (e) => e.setEntrance({ kind }),
            false,
          ),
      };
    }),
    ...MOTION_KIND_OPTIONS.map(({ label, value }) => {
      const kind = value === "still" ? null : (value as MotionKind);
      const same = motionChoice(now) === value;
      // Several things that do not move alike: said of all of them, as their row does.
      const move = now.motionMixed ? { kind } : { index: 0, kind };
      return {
        id: `animate:moves:${value}`,
        label: `${words.motion.names[0].kinds}: ${label}`,
        category: WORDS.groups.animate,
        keywords: saidOf(value, moves, "motion"),
        run: () =>
          keep(
            choice("move", "move-0", value, label, { move }, same),
            (e) => (kind === null ? e.setMotion(null) : void e.setMotionAt(0, kind)),
            true,
          ),
      };
    }),
    ...ENTER_SPEED_OPTIONS.map(({ label, value }) => {
      const pace = value as EnterSpeed;
      const draft = { enter: { speed: pace } };
      return {
        id: `animate:speed:${pace}`,
        label: `${words.speed.aria}: ${label}`,
        category: WORDS.groups.animate,
        keywords: saidOf(pace, speed, "speed"),
        run: () =>
          keep(
            choice("enter", "speed", pace, label, draft, now.speed === pace),
            (e) => e.setEntrance({ speed: pace }),
            false,
          ),
      };
    }),
    ...ANIMATE_PRESETS.map((preset) => {
      const name = words.presets.choices[preset.id];
      return {
        id: `animate:ready:${preset.id}`,
        label: `${words.presets.label}: ${name}`,
        category: WORDS.groups.animate,
        keywords: saidOf(preset.id, ready, "preset"),
        run: () =>
          keep(
            choice("enter", "preset", preset.id, name, { move: {}, acts: true }, false),
            (e) => applyPreset(e, preset),
            false,
          ),
      };
    }),
  ];
}

/**
 * What finds a place beside its name, in both languages and by the name it had: the
 * Animate rows were "Enter" and "Moves", the ready-made ones "Presets".
 */
const PLACE_ALSO: Readonly<Record<string, readonly string[]>> = {
  presets: ["saved styles", "styles enregistrés"],
  fillStyle: ["remplissage", "hachures"],
  width: ["thick", "thin", "thickness", "épaisseur", "stroke width", "largeur"],
  pressure: ["pression", "thins", "s'affine"],
  smoothing: ["lissage", "steady", "stabiliser"],
  fontWeight: ["bold", "gras", "épaisseur des lettres"],
  letterSpacing: ["espacement des lettres"],
  letterWidth: ["largeur des lettres"],
  angle: ["rotate", "rotation", "turn it", "tourner", "degrees"],
  tracing: ["image à décalquer"],
  piece: ["morceau", "pause before it"],
  strokeStyle: ["pointillés", "dashes", "dots"],
  sloppiness: ["tremblé", "hand-drawn", "main levée"],
  edges: ["coins", "corners", "arrondi"],
  arrowType: ["sorte de flèche"],
  shape: ["forme"],
  sides: ["côtés"],
  ratio: ["proportion"],
  fontFamily: ["police", "typeface"],
  fontSize: ["taille du texte", "text size"],
  wrap: ["retour à la ligne"],
  arrowheads: ["pointes de flèche"],
  opacity: ["opacité", "transparency", "transparence", "see-through"],
  appears: ["animate", "animation", "appear", "enter", "entrance", "animer", "apparition"],
  moves: ["motion", "move", "moves", "mouvement", "bouger"],
  readyMade: ["presets", "tout prêts", "préréglages"],
  speed: ["speed", "vitesse"],
  start: ["départ", "quand il commence"],
  stays: ["durée à l'écran", "leaves", "part après"],
  joint: ["joint", "pivot", "où il pivote", "hinge"],
  acts: ["gesture", "geste", "acts", "à un moment"],
  sceneHold: ["durée de la scène", "length of the scene", "seconds of the scene"],
  sceneNext: ["transition", "passer à la suivante"],
  sceneShows: ["everything from the start", "tout dès le début"],
  sceneRhythm: ["rythme", "in steps", "par à-coups"],
  sceneEnter: ["ici, tout apparaît"],
  scenePen: ["drawn with a hand", "dessinée avec", "main qui dessine"],
  layers: ["calques", "ordre des couches"],
  group: ["grouper et dégrouper"],
  align: ["aligner"],
  distribute: ["répartir"],
  script: ["script", "sentence", "phrases", "texte de la vidéo", "length", "seconds", "durée"],
  voice: ["voix", "voices of the scenes"],
  video: ["vidéo", "record the board", "enregistrer le tableau", "mp4 file"],
  chat: ["discuter", "message", "discussion"],
};

function placeCommands({ places, goTo }: PaletteMore): Command[] {
  return places.map((place) => ({
    id: `go:${place.id}`,
    label: WORDS.goTo(place.name),
    category: WORDS.groups.goTo,
    keywords: PLACE_ALSO[place.id] ?? [],
    ...(place.id === "chat" && { shortcut: shortcutFor("view.chat") }),
    run: () => goTo(place),
  }));
}

export function moreCommands(more: PaletteMore): Command[] {
  const { film, menu } = more;
  const words = WORDS;
  return [
    ...offered(words.groups.film, [
      ...Object.entries(more.presentation?.actions ?? {}).map(([id, run]) => ({
        id: "film:" + id,
        label: fw.find[id as keyof typeof fw.find],
        keywords: [
          "presentation",
          "présentation",
          "deck",
          "film",
          "slides",
          "split",
          "famille",
          "répartir",
        ],
        run,
      })),
      {
        id: "film:playScene",
        label: words.film.playScene,
        shortcut: shortcutFor("video.playScene"),
        run: film.playScene,
      },
      {
        id: "film:playVideo",
        label: more.presentation?.name ? fw.play(more.presentation.name) : words.film.playVideo,
        shortcut: shortcutFor("video.playVideo"),
        run: film.playVideo,
      },
      {
        id: "film:before",
        label: words.film.before,
        shortcut: shortcutFor("video.sceneBefore"),
        run: film.before,
      },
      {
        id: "film:next",
        label: words.film.next,
        shortcut: shortcutFor("video.sceneNext"),
        run: film.next,
      },
      {
        id: "film:turnScene",
        label: film.sceneTurned ? BACK_WORDS.front : BACK_WORDS.back,
        shortcut: shortcutFor("video.turnScene"),
        run: film.turnScene,
      },
      {
        id: "film:turnScenes",
        label: film.scenesTurned ? BACK_WORDS.allFronts : BACK_WORDS.allBacks,
        run: film.turnScenes,
      },
      { id: "film:record", label: words.film.record, run: film.record },
      { id: "film:bringIn", label: words.film.bringIn, run: film.bringIn },
      {
        id: "film:download",
        label: more.presentation?.name ? fw.download(more.presentation.name) : words.film.download,
        run: film.download,
      },
    ]),
    ...(more.animate ? animateCommands(more.animate) : []),
    ...placeCommands(more),
    ...offered("File", [
      { id: "file:gallery", label: words.file.gallery, run: menu.gallery },
      {
        id: "file:open",
        label: words.file.open,
        shortcut: shortcutLabel("CtrlOrCmd+O"),
        run: menu.openFile,
      },
      {
        id: "file:save",
        label: words.file.save,
        shortcut: shortcutLabel("CtrlOrCmd+S"),
        run: menu.save,
      },
      { id: "file:share", label: words.file.share, run: menu.share },
      { id: "file:connectAi", label: `${AI_CONNECT_LABEL}…`, run: menu.connectAi },
    ]),
    ...offered("View", [
      { id: "board:settings", label: words.board.settings, run: menu.settings },
      { id: "board:background", label: words.board.background, run: menu.background },
      { id: "board:gridSize", label: words.board.gridSize, run: menu.gridSize },
      { id: "board:dynamicSize", label: words.board.dynamic, run: menu.dynamicSize },
      { id: "board:reset", label: words.board.reset, run: menu.reset },
    ]),
    ...offered(words.groups.help, [
      {
        id: "help:shortcuts",
        label: words.help.shortcuts,
        shortcut: "?",
        run: menu.shortcuts,
      },
      { id: "help:report", label: words.help.report, run: menu.report },
    ]),
  ];
}
