/**
 * Every word the "make a video" flow shows — the New presentation dialog, the strip of steps at
 * the top of the board tab, the Script section, and Play with its slider at the top of a
 * scene's rows — in one place, in English and in French, so the translation layer can
 * take them all at once. Nothing here is logic: a name, a button, a sentence, and how a
 * number of seconds is written.
 *
 * `VideoWords` is the shape; a language that lacks a word does not compile. Components
 * read `VIDEO_WORDS`, which is the English until there is a switch.
 */

import type { LengthFrom } from "@osionos/draw-engine/types";
import { wordsFor } from "../draw-chrome/wordsFor.ts";

type Shape = "landscape" | "vertical" | "square";
type Split = "sentence" | "line";
type Step = "script" | "look" | "pictures" | "voice" | "download";

export interface VideoWords {
  newVideo: {
    /** The main menu's row and the command palette's. */
    menu: string;
    title: string;
    lead: string;
    script: string;
    placeholder: string;
    /** One question of the dialog each: its name, and the name of each answer. */
    shape: string;
    shapes: Record<Shape, string>;
    /** What each shape is for, in a few words. */
    shapeFor: Record<Shape, string>;
    split: string;
    splits: Record<Split, string>;
    preview: string;
    nothing: string;
    /** "7 scenes, about 0:42". */
    summary: (scenes: number, length: string) => string;
    tooMany: (most: number) => string;
    hint: string;
    make: string;
    cancel: string;
    close: string;
  };
  steps: {
    /** The strip's name, for a screen reader. */
    label: string;
    names: Record<Step, string>;
    /** What each step is for: one line under the strip while it is the step she is on. */
    hints: Record<Step, string>;
  };
  script: {
    title: string;
    empty: string;
    /** The button under a script that already has scenes. */
    more: string;
    /** Scenes there are, and not one has a sentence: the button that shows a field each. */
    write: string;
    sentence: (scene: number) => string;
    unsaid: string;
    /**
     * The number badge's name. **Never "Scene 1: Name"**: that is the Scenes list's own
     * button (`PanelScenes.svelte`), and two buttons one name apart are one too many for
     * a screen reader and for a spec.
     */
    visit: (scene: number, name: string) => string;
    total: (scenes: number, length: string) => string;
    flights: string;
  };
  /** Once a sentence is corrected: what became of the words in its picture, and its voice. */
  kept: {
    followed: string;
    own: string;
    voice: string;
  };
  scene: {
    play: string;
    stop: string;
    scrub: string;
    /** "1.2 s of 5.6 s". */
    at: (now: string, whole: string) => string;
    lasts: (length: string) => string;
    from: Record<LengthFrom, string>;
    /** Lets a typed hold go, by what the scene would then last. */
    letGo: Record<"voice" | "words", string>;
  };
  /** A number of seconds as it is written: "2.4 s". */
  seconds: (seconds: number) => string;
}

/** To the tenth of a second. */
function tenths(seconds: number): string {
  return (Math.round(seconds * 10) / 10).toFixed(1);
}

export const VIDEO_WORDS_EN: VideoWords = {
  newVideo: {
    menu: "New presentation…",
    title: "New presentation",
    lead: "Paste what you are going to say. You get a scene for each sentence, with the sentence written in it.",
    script: "Your script",
    placeholder: "Paste or type what you will say…",
    shape: "Shape",
    shapes: { landscape: "Landscape", vertical: "Vertical", square: "Square" },
    shapeFor: {
      landscape: "a laptop, a video site",
      vertical: "a phone held upright",
      square: "a feed",
    },
    split: "A scene for each",
    splits: { sentence: "Sentence", line: "Line" },
    preview: "The scenes it makes",
    nothing: "Nothing yet. Write a sentence.",
    summary: (scenes, length) =>
      scenes === 1 ? `1 scene, about ${length}` : `${scenes} scenes, about ${length}`,
    tooMany: (most) => `Only the first ${most} become scenes.`,
    hint: "Cut in the wrong place? Choose Line, and put each scene on a line of its own. Everything can be changed afterwards, and one undo takes it all back.",
    make: "Make the scenes",
    cancel: "Cancel",
    close: "Close",
  },
  steps: {
    label: "The steps of a video",
    names: {
      script: "Script",
      look: "Look",
      pictures: "Pictures",
      voice: "Voice",
      download: "Download",
    },
    hints: {
      script: "What you say, a sentence a scene.",
      look: "How things come in.",
      pictures: "Open a scene, then draw or bring in what it shows.",
      voice: "Say each scene's sentence.",
      download: "Get the video as a file you can post.",
    },
  },
  script: {
    title: "Script",
    empty: "No script yet. Paste what you will say and get a scene for each sentence.",
    more: "Add scenes from a script…",
    write: "Write what each scene says",
    sentence: (scene) => `What is said in scene ${scene}`,
    unsaid: "Nothing is said here yet",
    visit: (scene, name) => `Go to ${name}, scene ${scene}`,
    total: (scenes, length) =>
      scenes === 1 ? `1 scene, ${length} in all` : `${scenes} scenes, ${length} in all`,
    flights: "The camera's flights between scenes add a little.",
  },
  kept: {
    followed: "Kept. The words in the picture followed.",
    own: "Kept. The words in the picture are yours and did not change.",
    voice: "Your voice still says the old sentence.",
  },
  scene: {
    play: "Play this scene",
    stop: "Stop",
    scrub: "A moment of the scene",
    at: (now, whole) => `${now} of ${whole}`,
    lasts: (length) => `Lasts ${length}`,
    from: {
      hold: "its drawing, then the time typed below",
      voice: "as long as its voice",
      words: "from the words of its sentence",
      default: "its drawing, then a short pause",
      acts: "until everything in it has finished moving",
      pen: "until the pen that draws it has gone",
    },
    letGo: { voice: "Go by its voice again", words: "Go by its words again" },
  },
  seconds: (seconds) => `${tenths(seconds)} s`,
};

export const VIDEO_WORDS_FR: VideoWords = {
  newVideo: {
    menu: "Nouvelle présentation…",
    title: "Nouvelle présentation",
    lead: "Collez ce que vous allez dire. Vous obtenez une scène par phrase, avec la phrase écrite dedans.",
    script: "Votre texte",
    placeholder: "Collez ou écrivez ce que vous allez dire…",
    shape: "Format",
    shapes: { landscape: "Paysage", vertical: "Vertical", square: "Carré" },
    shapeFor: {
      landscape: "un ordinateur, un site de vidéos",
      vertical: "un téléphone tenu droit",
      square: "un fil d'actualité",
    },
    split: "Une scène par",
    splits: { sentence: "Phrase", line: "Ligne" },
    preview: "Les scènes obtenues",
    nothing: "Rien pour l'instant. Écrivez une phrase.",
    summary: (scenes, length) =>
      scenes === 1 ? `1 scène, environ ${length}` : `${scenes} scènes, environ ${length}`,
    tooMany: (most) => `Seules les ${most} premières deviennent des scènes.`,
    hint: "Coupé au mauvais endroit ? Choisissez Ligne, et mettez chaque scène sur sa propre ligne. Tout peut être modifié ensuite, et une seule annulation retire tout.",
    make: "Créer les scènes",
    cancel: "Annuler",
    close: "Fermer",
  },
  steps: {
    label: "Les étapes d'une vidéo",
    names: {
      script: "Texte",
      look: "Style",
      pictures: "Images",
      voice: "Voix",
      download: "Télécharger",
    },
    hints: {
      script: "Ce que vous dites, une phrase par scène.",
      look: "Comment les choses apparaissent.",
      pictures: "Ouvrez une scène, puis dessinez ou importez ce qu'elle montre.",
      voice: "Dites la phrase de chaque scène.",
      download: "La vidéo en fichier, prête à publier.",
    },
  },
  script: {
    title: "Texte",
    empty: "Pas encore de texte. Collez ce que vous allez dire et obtenez une scène par phrase.",
    more: "Ajouter depuis un texte…",
    write: "Écrire ce que dit chaque scène",
    sentence: (scene) => `Ce qui est dit dans la scène ${scene}`,
    unsaid: "Rien n'est encore dit ici",
    visit: (scene, name) => `Aller à ${name}, scène ${scene}`,
    total: (scenes, length) =>
      scenes === 1 ? `1 scène, ${length} en tout` : `${scenes} scènes, ${length} en tout`,
    flights: "Les trajets de la caméra entre les scènes s'y ajoutent.",
  },
  kept: {
    followed: "Gardé. Les mots dans l'image ont suivi.",
    own: "Gardé. Les mots dans l'image sont les vôtres et n'ont pas changé.",
    voice: "Votre voix dit encore l'ancienne phrase.",
  },
  scene: {
    play: "Lire cette scène",
    stop: "Arrêter",
    scrub: "Un moment de la scène",
    at: (now, whole) => `${now} sur ${whole}`,
    lasts: (length) => `Dure ${length}`,
    from: {
      hold: "son dessin, puis le temps saisi ci-dessous",
      voice: "aussi longtemps que sa voix",
      words: "d'après les mots de sa phrase",
      default: "son dessin, puis une courte pause",
      acts: "jusqu'à ce que tout ait fini d'y bouger",
      pen: "jusqu'à ce que le feutre qui la dessine soit parti",
    },
    letGo: {
      voice: "Suivre de nouveau sa voix",
      words: "Suivre de nouveau ses mots",
    },
  },
  seconds: (seconds) => `${tenths(seconds).replace(".", ",")} s`,
};

/** The words the components show: English, until the language switch is built. */
export const VIDEO_WORDS: VideoWords = wordsFor(VIDEO_WORDS_EN, VIDEO_WORDS_FR);
