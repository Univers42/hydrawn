/**
 * Every word of the Animate rows and of a scene's own rows (`AnimateRows.svelte`,
 * `SceneRows.svelte`), and of the bar over the board while one of them asks for a click
 * (`canvasPick.ts`), in English and in French, side by side.
 *
 * `AnimateWords` is the shape; a language that lacks a word does not compile. Components
 * and the option lists of `inspector.ts` read `ANIMATE_WORDS`, which is the English until
 * there is a switch (`wordsFor.ts`).
 *
 * The rules they are written by (`animateWords.test.ts`):
 *
 * - A row asks how a thing is or when, and a choice answers it: "How it appears", "Pops
 *   up". Never an order ("Pop"), and never a word of how it is built ("Build", "act").
 * - No two rows are read aloud alike, and a word that stands in two rows says one thing.
 * - The values are the engine's and never shown: `none` is a thing that is already there.
 *
 * No oracle: Excalidraw animates nothing.
 */
import type {
  DrawElementType,
  DrawOrder,
  DrawsWith,
  EnterKind,
  EnterSpeed,
  MotionAmount,
  MotionKind,
  SceneTransition,
  WipeFrom,
} from "@osionos/draw-engine/types";
import { wordsFor } from "./wordsFor.ts";

/** What a row is called over its choices, and read aloud. */
interface Row {
  label: string;
  aria: string;
}

interface Choices<Value extends string> extends Row {
  choices: Record<Value, string>;
}

/** What the rows of one motion are called, read by a screen reader and by the specs. */
export interface MotionRowNames {
  /** The whole of one motion: its kinds, speed, amount and boxes. */
  group: string;
  /** Over its kinds, and read aloud. */
  kinds: string;
  pace: string;
  amount: string;
  bends: string;
}

export type Press = "click" | "tap";

export type PresetId =
  | "wave"
  | "nod"
  | "step"
  | "step-other"
  | "walk"
  | "walk-other"
  | "sway"
  | "breathe"
  | "wag"
  | "talk"
  | "blink"
  | "appear-later"
  | "still";

export interface AnimateWords {
  enter: Choices<EnterKind> & {
    /** Said under it of a thing that comes in bit by bit. */
    pieces: string;
    /** Said under it of a picture drawn along its own lines, and of one scribbled in. */
    lines: string;
    scribble: string;
  };
  from: Choices<WipeFrom>;
  order: Choices<DrawOrder>;
  /** One word over two rows, how fast it appears and how fast it moves: read aloud apart. */
  speed: Choices<EnterSpeed>;
  start: Choices<"after" | "with"> & { hint: string };
  stays: Choices<"end" | "for"> & { seconds: string; unit: string; hint: string };
  presets: Choices<PresetId> & {
    /** What each does, on the button's own label for a pointer. */
    says: Record<PresetId, string>;
    /** One leg's motion on several things at once. */
    limbs: string;
  };
  joint: Row & {
    choose: string;
    move: string;
    remove: string;
    removeAria: string;
    attach: string;
    detach: string;
    another: string;
    mixed: string;
    says: string;
    /** `null` for a thing the board has no word for. */
    attachedTo: (kind: DrawElementType | null) => string;
    hint: (press: Press) => string;
    hintOnLine: (press: Press) => string;
    hintAnother: string;
  };
  trails: Choices<"none" | "little" | "lot">;
  motion: {
    names: readonly [MotionRowNames, MotionRowNames, MotionRowNames];
    choices: Record<MotionKind | "still", string>;
    amount: string;
    amounts: Record<MotionAmount, string>;
    bends: string;
    bend: Record<"along" | "stiff", string>;
    together: string;
    otherBeat: string;
    going: string;
    goingNowhere: string;
    also: string;
    notAfterAll: string;
    remove: string;
    removeNamed: (row: string) => string;
    others: (count: number) => string;
    mixed: string;
    hint: string;
  };
  acts: Row & {
    mixed: string;
    add: string;
    removeAll: string;
    removeAllAria: string;
    /** The one numbered `nth`, from 1. */
    named: (nth: number) => string;
    remove: string;
    removeNamed: (nth: number) => string;
    after: string;
    afterAria: string;
    over: string;
    overAria: string;
    unit: string;
    turn: string;
    turnAria: string;
    across: string;
    acrossAria: string;
    down: string;
    downAria: string;
    size: string;
    sizeAria: string;
    seen: string;
    seens: Record<"shown" | "hidden", string>;
    bounce: string;
    pointAt: string;
    moveTo: string;
    reachFor: string;
    full: string;
    again: string;
    againAria: string;
    hint: string;
    /** The line of a folded one: when, then what it does. Numbers come written. */
    summary: {
      at: (seconds: string, does: string) => string;
      turns: (degrees: string) => string;
      moves: string;
      size: (percent: string) => string;
      hides: string;
      asDrawn: string;
    };
  };
  /** Of a selection that is in no scene, and of one in several. */
  noScene: string;
  scenes: string;
  /** The button beside the first: a frame round what is selected, holding it. */
  wrap: string;
  scene: {
    /** Said first, of a scene that holds nothing. */
    empty: string;
    hold: Row & { mixed: string };
    next: Choices<Exclude<SceneTransition, "fade">>;
    shows: Choices<"drawn" | "instant">;
    rhythm: Choices<"smooth" | "steps">;
    step: Row & { says: (pictures: number, ms: number) => string };
    enter: Row & { hint: string };
    /** What the whole film is seen drawn with: one row for all its scenes. */
    pen: Choices<"nothing" | DrawsWith> & { hint: string };
    before: string;
  };
  /** The bar over the board while a click is asked for, and what came of the click. */
  pick: {
    joint: (press: Press) => string;
    cut: (press: Press) => string;
    onEnd: (press: Press) => string;
    along: (press: Press) => string;
    attach: (press: Press) => string;
    pointAt: (press: Press) => string;
    moveTo: (press: Press) => string;
    reachFor: (press: Press) => string;
    /** After any of them where there is a keyboard. */
    escCancels: string;
    escFinishes: string;
    cancel: string;
    done: string;
    noJoint: string;
    notOnLine: string;
    noAttach: string;
    noPoint: string;
    noMove: string;
    noReach: string;
    outside: string;
  };
}

const KIND_EN: Record<DrawElementType, string> = {
  rectangle: "rectangle",
  diamond: "diamond",
  ellipse: "ellipse",
  line: "line",
  arrow: "arrow",
  freedraw: "stroke",
  text: "text",
  image: "picture",
  frame: "frame",
  embed: "page",
  stickynote: "note",
  figure: "shape",
};

/** With the little word each takes: « attaché au trait », « attaché à la flèche ». */
const KIND_FR: Record<DrawElementType, string> = {
  rectangle: "au rectangle",
  diamond: "au losange",
  ellipse: "à l'ellipse",
  line: "à la ligne",
  arrow: "à la flèche",
  freedraw: "au trait",
  text: "au texte",
  image: "à l'image",
  frame: "au cadre",
  embed: "à la page",
  stickynote: "à la note",
  figure: "à la forme",
};

const pressEn = (press: Press): string => (press === "tap" ? "Tap" : "Click");
const pressFr = (press: Press): string => (press === "tap" ? "Touchez" : "Cliquez");

export const ANIMATE_WORDS_EN: AnimateWords = {
  enter: {
    label: "How it appears",
    aria: "How it appears",
    choices: {
      draw: "Drawn",
      fade: "Fades in",
      pop: "Pops up",
      none: "Already there",
      build: "Rises",
      drop: "Falls",
      slide: "Slides in",
      grow: "Grows",
      scratch: "Scribbled in",
      cut: "At once",
      pieces: "Bit by bit",
      wipe: "Uncovered",
    },
    pieces:
      "A group comes in one part at a time, a group inside it as one part. A text on its own comes in line by line.",
    lines: "The picture is drawn along its own lines, each thing's colour after them.",
    scribble:
      "A marker scribbles across the picture and it shows through. A drawing is drawn along its own lines once they have been found.",
  },
  from: {
    label: "From",
    aria: "Where it is uncovered from",
    choices: { left: "Left", right: "Right", top: "Top", bottom: "Bottom", round: "Round" },
  },
  order: {
    label: "Order",
    aria: "The order the picture is drawn in",
    choices: {
      plan: "As it comes",
      across: "Left to right",
      down: "Top to bottom",
      inward: "Outside in",
    },
  },
  speed: {
    label: "Speed",
    aria: "Speed it appears",
    choices: { slow: "Slow", normal: "Normal", fast: "Fast" },
  },
  start: {
    label: "Start",
    aria: "When it starts",
    choices: { after: "In turn", with: "Together with the one before" },
    hint: "Things further back come first.",
  },
  stays: {
    label: "How long it stays",
    aria: "How long it stays",
    choices: { end: "Stays", for: "Leaves after" },
    seconds: "How long it stays, in seconds",
    unit: "s",
    hint: "Then it is gone, at once. The time counts from when all of it has arrived.",
  },
  presets: {
    label: "Ready-made",
    aria: "Ready-made",
    choices: {
      // Never "Waves": beside "Ripples", which is what a line does.
      wave: "Waves hello",
      nod: "Nods",
      step: "Steps",
      "step-other": "Steps, other leg",
      walk: "Walks",
      "walk-other": "Walks, other leg",
      sway: "Sways",
      breathe: "Breathes",
      wag: "Wags",
      talk: "Talks",
      blink: "Blinks",
      "appear-later": "Appears later",
      still: "Stays still",
    },
    says: {
      wave: "It rises 70° and stays up, with a small quick swing",
      nod: "Every 2.4 seconds it dips 12° and comes back",
      step: "It swings as one stiff piece, as a leg does",
      "step-other": "The same swing on the other beat: two legs so set, step",
      walk: "A leg's stiff swing, only while it is going somewhere",
      "walk-other":
        "The same on the other beat: two legs so set walk, and stand when it has arrived",
      sway: "It leans from side to side",
      breathe: "It swells and settles, slowly and a little",
      wag: "A small quick swing that trails a little behind what it is attached to",
      talk: "It opens and shuts in bursts, as a mouth does",
      blink: "It shuts for a moment every few seconds, as an eye does",
      "appear-later": "It is hidden when it arrives, and shown a second and a half later",
      still: "It does nothing: every motion and every gesture is taken off",
    },
    limbs:
      "Each of these now swings by itself. Steps and Walks are for one leg: select one leg alone, then the other for “other leg”.",
  },
  joint: {
    label: "Where it turns",
    aria: "Where it turns",
    choose: "Choose it",
    move: "Move it",
    remove: "Remove",
    removeAria: "Remove where it turns",
    attach: "Attach it to…",
    detach: "Detach",
    another: "Add another along it…",
    mixed: "These do not all turn about one point.",
    says: "It turns about its own point.",
    attachedTo: (kind) =>
      `It turns about its own point, attached to the ${kind ? KIND_EN[kind] : "thing"} under it.`,
    hint: (press) => `${pressEn(press)} where it turns: a shoulder, a hip, a hinge.`,
    hintOnLine: (press) =>
      `${pressEn(press)} where it turns: a shoulder, a hip, a hinge. ${pressEn(press)} on its line to cut it there.`,
    hintAnother:
      "Another along its line cuts it there — an elbow, a knee — and the far piece is attached to this one.",
  },
  trails: {
    label: "Trails behind",
    aria: "How far it trails behind",
    choices: { none: "Not at all", little: "A little", lot: "A lot" },
  },
  motion: {
    names: [
      {
        group: "What it keeps doing",
        kinds: "How it moves",
        pace: "Speed it moves",
        amount: "How much it moves",
        bends: "How it bends",
      },
      {
        group: "What it also keeps doing",
        kinds: "How it also moves",
        pace: "Speed it also moves",
        amount: "How much it also moves",
        bends: "How it also bends",
      },
      {
        group: "A third thing it keeps doing",
        kinds: "A third way it moves",
        pace: "Speed of the third way it moves",
        amount: "How much the third way moves",
        bends: "How the third way bends",
      },
    ],
    choices: {
      still: "Stays still",
      sway: "Sways",
      bob: "Bobs",
      drift: "Drifts",
      wave: "Ripples",
      swing: "Swings",
      flap: "Flaps",
      dance: "Dances",
      spin: "Spins",
      pulse: "Pulses",
      boil: "Trembles",
      talk: "Talks",
      blink: "Blinks",
    },
    amount: "Amount",
    amounts: { small: "Small", normal: "Normal", big: "Big" },
    bends: "Bends",
    bend: { along: "Along its length", stiff: "Not at all" },
    together: "The whole group moves as one",
    otherBeat: "On the other beat",
    going: "Only while it is going somewhere",
    goingNowhere:
      "It moves only while something takes it somewhere. To send it: + Add a gesture, then Move it to…",
    also: "+ It also…",
    notAfterAll: "Not after all",
    remove: "Remove",
    removeNamed: (row) => `Remove: ${row}`,
    others: (count) =>
      count === 1
        ? "It also moves one other way, which is kept as it is."
        : "It also moves two other ways, which are kept as they are.",
    mixed: "These do not all move alike. A pick says what all of them do.",
    hint: "It moves once it has arrived, while its scene is played.",
  },
  acts: {
    label: "At a moment",
    aria: "At a moment",
    mixed: "These do not all do the same.",
    add: "+ Add a gesture",
    removeAll: "Remove all",
    removeAllAria: "Remove all the gestures",
    named: (nth) => `Gesture ${nth}`,
    remove: "Remove",
    removeNamed: (nth) => `Remove gesture ${nth}`,
    after: "After",
    afterAria: "After, in seconds",
    over: "over",
    overAria: "Over, in seconds",
    unit: "s",
    turn: "Turn",
    turnAria: "Turn, in degrees",
    across: "Move",
    acrossAria: "Move across",
    down: "down",
    downAria: "Move down",
    size: "Size",
    sizeAria: "Size, in per cent",
    seen: "Whether it is seen",
    seens: { shown: "Shown", hidden: "Hidden" },
    bounce: "With a bounce",
    pointAt: "Point it at…",
    moveTo: "Move it to…",
    reachFor: "Reach for…",
    full: "Eight gestures is the most a thing has. Remove one to add another.",
    again: "Again and again, every",
    againAria: "How often it starts over, in seconds",
    hint: "A gesture happens once it has arrived, and it stays: an arm that rises, a head that turns.",
    summary: {
      at: (seconds, does) => `After ${seconds} s: ${does}`,
      turns: (degrees) => `turns ${degrees}°`,
      moves: "moves",
      size: (percent) => `${percent}% size`,
      hides: "hides",
      asDrawn: "as it was drawn",
    },
  },
  noScene: "Only things in a scene are animated. Put a frame around it.",
  scenes: "These are not all in one scene: each plays with its own.",
  wrap: "Put it in a scene of its own",
  scene: {
    empty:
      "Nothing is in this scene, so there is nothing to play. A frame holds what lies wholly inside it: make it bigger, or select the drawing and press “Put it in a scene of its own” under Animate.",
    hold: {
      label: "Stays for (seconds)",
      aria: "How long the finished scene stays, in seconds",
      mixed: "mixed",
    },
    next: {
      label: "To go to the next scene",
      aria: "To go to the next scene",
      choices: { fly: "Camera glides", cut: "Cut" },
    },
    shows: {
      label: "Shows what it holds",
      aria: "When it shows what it holds",
      choices: { drawn: "In turn", instant: "Everything from the start" },
    },
    rhythm: {
      label: "Rhythm",
      aria: "The rhythm of the scene",
      choices: { smooth: "Smooth", steps: "In steps" },
    },
    step: {
      label: "A step lasts (pictures)",
      aria: "How many pictures of the video a step lasts",
      says: (pictures, ms) =>
        `${pictures} ${pictures === 1 ? "picture" : "pictures"} of the video to a step: ${ms} ms. Everything here comes in a step at a time.`,
    },
    enter: {
      label: "Everything here appears",
      aria: "How everything here appears",
      hint: "Unless a thing says otherwise in its own “How it appears”.",
    },
    pen: {
      label: "Drawn with",
      aria: "What the whole video is seen drawn with",
      choices: { nothing: "Nothing", pen: "Pen", right: "Right hand", left: "Left hand" },
      hint: "The same for every scene of the video. It draws what comes in “Drawn”, and rubs clear what is “Scribbled in” or “Uncovered”.",
    },
    before: "Show the frame before, faintly",
  },
  pick: {
    joint: (press) => `${pressEn(press)} where it turns`,
    cut: (press) => `Cut there. ${pressEn(press)} the next place it turns`,
    onEnd: (press) => `It turns at that end. ${pressEn(press)} the next place it turns`,
    along: (press) => `${pressEn(press)} on its line, where it turns next`,
    attach: (press) => `${pressEn(press)} what to attach it to`,
    pointAt: (press) => `${pressEn(press)} where it points`,
    moveTo: (press) => `${pressEn(press)} where it goes`,
    reachFor: (press) => `${pressEn(press)} what it reaches for`,
    escCancels: " — Esc to cancel",
    escFinishes: " — Esc to finish",
    cancel: "Cancel",
    done: "Done",
    noJoint: "It cannot turn there.",
    notOnLine: "That is not on its line, away from both ends: nothing was cut.",
    noAttach: "There is nothing there to attach it to.",
    noPoint: "It cannot be pointed there.",
    noMove: "It cannot be moved there.",
    noReach: "It cannot reach: it is not attached to something that turns.",
    outside: "It goes outside its scene there, where it is not seen.",
  },
};

export const ANIMATE_WORDS_FR: AnimateWords = {
  enter: {
    label: "Apparition",
    aria: "Apparition",
    choices: {
      draw: "Se dessine",
      fade: "En fondu",
      pop: "Surgit",
      none: "Déjà là",
      build: "Monte",
      drop: "Tombe",
      slide: "Glisse",
      grow: "Grandit",
      scratch: "Se gribouille",
      cut: "D'un coup",
      pieces: "Petit à petit",
      wipe: "Se dévoile",
    },
    pieces:
      "Un groupe arrive une partie à la fois, un groupe à l'intérieur comme une seule partie. Un texte seul arrive ligne par ligne.",
    lines: "L'image est dessinée le long de ses propres traits, puis la couleur de chaque chose.",
    scribble:
      "Un feutre gribouille sur l'image et elle apparaît dessous. Un dessin est tracé le long de ses propres traits une fois qu'ils ont été trouvés.",
  },
  from: {
    label: "Depuis",
    aria: "Depuis quel côté il se dévoile",
    choices: {
      left: "Gauche",
      right: "Droite",
      top: "Haut",
      bottom: "Bas",
      round: "En rond",
    },
  },
  order: {
    label: "Ordre",
    aria: "Ordre dans lequel l'image se dessine",
    choices: {
      plan: "Comme ça vient",
      across: "De gauche à droite",
      down: "De haut en bas",
      inward: "Vers le centre",
    },
  },
  speed: {
    label: "Vitesse",
    aria: "Vitesse d'apparition",
    choices: { slow: "Lente", normal: "Normale", fast: "Rapide" },
  },
  start: {
    label: "Départ",
    aria: "Départ : quand il commence",
    choices: { after: "À son tour", with: "Avec ce qui précède" },
    hint: "Ce qui est derrière vient en premier.",
  },
  stays: {
    label: "Durée à l'écran",
    aria: "Durée à l'écran",
    choices: { end: "Reste", for: "Part après" },
    seconds: "Durée à l'écran, en secondes",
    unit: "s",
    hint: "Puis il disparaît d'un coup. Le temps compte à partir du moment où tout est arrivé.",
  },
  presets: {
    label: "Tout prêts",
    aria: "Tout prêts",
    choices: {
      wave: "Fait coucou",
      nod: "Hoche la tête",
      step: "Fait un pas",
      "step-other": "Fait un pas, autre jambe",
      walk: "Marche",
      "walk-other": "Marche, autre jambe",
      sway: "Se balance",
      breathe: "Respire",
      wag: "Remue",
      talk: "Parle",
      blink: "Cligne",
      "appear-later": "Apparaît plus tard",
      still: "Immobile",
    },
    says: {
      wave: "Il se lève de 70° et reste levé, en oscillant un peu, vite",
      nod: "Toutes les 2,4 secondes, il s'incline de 12° et revient",
      step: "Il oscille d'un seul bloc, comme une jambe",
      "step-other": "La même oscillation à contretemps : deux jambes ainsi réglées font des pas",
      walk: "L'oscillation d'une jambe, seulement quand il va quelque part",
      "walk-other":
        "La même à contretemps : deux jambes ainsi réglées marchent, et s'arrêtent à l'arrivée",
      sway: "Il penche d'un côté puis de l'autre",
      breathe: "Il gonfle et se pose, lentement et un peu",
      wag: "Une petite oscillation rapide, un peu en retard sur ce à quoi il est attaché",
      talk: "Il s'ouvre et se ferme par moments, comme une bouche",
      blink: "Il se ferme un instant toutes les quelques secondes, comme un œil",
      "appear-later": "Il est caché à son arrivée, et se montre une seconde et demie après",
      still: "Il ne fait rien : tous les mouvements et tous les gestes sont retirés",
    },
    limbs:
      "Chacun oscille maintenant pour lui-même. Un pas ou une marche, c'est pour une jambe : sélectionnez une seule jambe, puis l'autre pour «\u00a0autre jambe\u00a0».",
  },
  joint: {
    label: "Où il pivote",
    aria: "Où il pivote",
    choose: "Choisir",
    move: "Déplacer",
    remove: "Retirer",
    removeAria: "Retirer le point où il pivote",
    attach: "L'attacher à…",
    detach: "Détacher",
    another: "En ajouter un autre…",
    mixed: "Tous ne pivotent pas au même point.",
    says: "Il pivote sur son propre point.",
    attachedTo: (kind) =>
      `Il pivote sur son propre point, attaché ${kind ? KIND_FR[kind] : "à la chose"} dessous.`,
    hint: (press) => `${pressFr(press)} là où il pivote : une épaule, une hanche, une charnière.`,
    hintOnLine: (press) =>
      `${pressFr(press)} là où il pivote : une épaule, une hanche, une charnière. Sur son trait, il y est coupé.`,
    hintAnother:
      "Un autre point sur son trait le coupe à cet endroit — un coude, un genou — et le bout est attaché à celui-ci.",
  },
  trails: {
    label: "Suit en retard",
    aria: "Suit en retard : de combien",
    choices: { none: "Non", little: "Un peu", lot: "Beaucoup" },
  },
  motion: {
    names: [
      {
        group: "Ce qu'il fait sans cesse",
        kinds: "Mouvement",
        pace: "Vitesse du mouvement",
        amount: "Ampleur du mouvement",
        bends: "Se plie : comment",
      },
      {
        group: "Ce qu'il fait aussi sans cesse",
        kinds: "Deuxième mouvement",
        pace: "Vitesse du deuxième mouvement",
        amount: "Ampleur du deuxième mouvement",
        bends: "Se plie : comment, au deuxième mouvement",
      },
      {
        group: "Une troisième chose qu'il fait sans cesse",
        kinds: "Troisième mouvement",
        pace: "Vitesse du troisième mouvement",
        amount: "Ampleur du troisième mouvement",
        bends: "Se plie : comment, au troisième mouvement",
      },
    ],
    choices: {
      still: "Immobile",
      sway: "Se balance",
      bob: "Flotte",
      drift: "Dérive",
      wave: "Ondule",
      swing: "Oscille",
      flap: "Bat des ailes",
      dance: "Danse",
      spin: "Tourne",
      pulse: "Palpite",
      boil: "Tremble",
      talk: "Parle",
      blink: "Cligne",
    },
    amount: "Ampleur",
    amounts: { small: "Petite", normal: "Normale", big: "Grande" },
    bends: "Se plie",
    bend: { along: "Sur sa longueur", stiff: "Pas du tout" },
    together: "Tout le groupe bouge d'un bloc",
    otherBeat: "À contretemps",
    going: "Seulement quand il va quelque part",
    goingNowhere:
      "Il bouge seulement quand quelque chose l'emmène. Pour l'envoyer : + Ajouter un geste, puis Va vers…",
    also: "+ Et aussi…",
    notAfterAll: "Finalement non",
    remove: "Retirer",
    removeNamed: (row) => `Retirer : ${row}`,
    others: (count) =>
      count === 1
        ? "Il a un autre mouvement, laissé tel quel."
        : "Il a deux autres mouvements, laissés tels quels.",
    mixed: "Tous ne bougent pas pareil. Un choix vaut pour tous.",
    hint: "Il bouge une fois arrivé, pendant que sa scène est jouée.",
  },
  acts: {
    label: "À un moment",
    aria: "À un moment",
    mixed: "Tous ne font pas la même chose.",
    add: "+ Ajouter un geste",
    removeAll: "Tout retirer",
    removeAllAria: "Tout retirer : tous les gestes",
    named: (nth) => `Geste ${nth}`,
    remove: "Retirer",
    removeNamed: (nth) => `Retirer le geste ${nth}`,
    after: "Après",
    afterAria: "Après, en secondes",
    over: "en",
    overAria: "En combien de secondes",
    unit: "s",
    turn: "Tourner",
    turnAria: "Tourner, en degrés",
    across: "À droite",
    acrossAria: "À droite, de combien",
    down: "en bas",
    downAria: "En bas, de combien",
    size: "Taille",
    sizeAria: "Taille, en pour cent",
    seen: "S'il est visible",
    seens: { shown: "Visible", hidden: "Caché" },
    bounce: "Avec un rebond",
    pointAt: "Viser…",
    moveTo: "Va vers…",
    reachFor: "Atteindre…",
    full: "Huit gestes au plus pour une chose. Retirez-en un pour en ajouter un autre.",
    again: "Encore et encore, toutes les",
    againAria: "Toutes les combien il recommence, en secondes",
    hint: "Un geste se fait une fois arrivé, et il reste : un bras qui se lève, une tête qui tourne.",
    summary: {
      at: (seconds, does) => `Après ${seconds.replace(".", ",")} s : ${does}`,
      turns: (degrees) => `tourne de ${degrees.replace(".", ",")}°`,
      moves: "va ailleurs",
      size: (percent) => `taille ${percent} %`,
      hides: "se cache",
      asDrawn: "comme il est dessiné",
    },
  },
  noScene: "Seul ce qui est dans une scène s'anime. Mettez un cadre autour.",
  scenes: "Tous ne sont pas dans la même scène : chacun joue avec la sienne.",
  wrap: "Le mettre dans sa propre scène",
  scene: {
    empty:
      "Rien n'est dans cette scène, il n'y a donc rien à jouer. Un cadre tient ce qui est entièrement dedans : agrandissez-le, ou sélectionnez le dessin et appuyez sur «\u00a0Le mettre dans sa propre scène\u00a0» sous Animer.",
    hold: {
      label: "Reste encore (secondes)",
      aria: "Combien de temps la scène finie reste, en secondes",
      mixed: "divers",
    },
    next: {
      label: "Pour passer à la scène suivante",
      aria: "Pour passer à la scène suivante",
      choices: { fly: "La caméra glisse", cut: "Coupe" },
    },
    shows: {
      label: "Montre ce qu'elle contient",
      aria: "Montre ce qu'elle contient : quand",
      choices: { drawn: "À son tour", instant: "Tout dès le début" },
    },
    rhythm: {
      label: "Rythme",
      aria: "Rythme de la scène",
      choices: { smooth: "Fluide", steps: "Par à-coups" },
    },
    step: {
      label: "Un pas dure (images)",
      aria: "Combien d'images de la vidéo dure un pas",
      says: (pictures, ms) =>
        `${pictures} ${pictures === 1 ? "image" : "images"} de la vidéo par pas : ${ms} ms. Tout ici arrive un pas à la fois.`,
    },
    enter: {
      label: "Ici, tout apparaît",
      aria: "Ici, tout apparaît : comment",
      hint: "Sauf si une chose dit autrement dans sa propre «\u00a0Apparition\u00a0».",
    },
    pen: {
      label: "Dessinée avec",
      aria: "Avec quoi on voit toute la vidéo se dessiner",
      choices: { nothing: "Rien", pen: "Un feutre", right: "Main droite", left: "Main gauche" },
      hint: "La même chose pour toutes les scènes de la vidéo. Il trace ce qui «\u00a0Se dessine\u00a0», et efface ce qui cache ce qui «\u00a0Se gribouille\u00a0» ou «\u00a0Se dévoile\u00a0».",
    },
    before: "Voir l'image d'avant en transparence",
  },
  pick: {
    joint: (press) => `${pressFr(press)} là où il pivote`,
    cut: (press) => `Coupé là. ${pressFr(press)} le prochain endroit où il pivote`,
    onEnd: (press) => `Il pivote à ce bout. ${pressFr(press)} le prochain endroit où il pivote`,
    along: (press) => `${pressFr(press)} sur son trait, là où il pivote ensuite`,
    attach: (press) => `${pressFr(press)} ce à quoi l'attacher`,
    pointAt: (press) => `${pressFr(press)} là où il pointe`,
    moveTo: (press) => `${pressFr(press)} là où il va`,
    reachFor: (press) => `${pressFr(press)} ce qu'il veut atteindre`,
    escCancels: " — Échap pour annuler",
    escFinishes: " — Échap pour finir",
    cancel: "Annuler",
    done: "Terminé",
    noJoint: "Il ne peut pas pivoter là.",
    notOnLine: "Ce n'est pas sur son trait, loin des deux bouts : rien n'est coupé.",
    noAttach: "Il n'y a rien là à quoi l'attacher.",
    noPoint: "Il ne peut pas pointer là.",
    noMove: "Il ne peut pas aller là.",
    noReach: "Il ne peut pas l'atteindre : il n'est pas attaché à quelque chose qui pivote.",
    outside: "Il sort de sa scène à cet endroit, où on ne le voit pas.",
  },
};

export const ANIMATE_WORDS: AnimateWords = wordsFor(ANIMATE_WORDS_EN, ANIMATE_WORDS_FR);
