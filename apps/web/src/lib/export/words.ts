/**
 * Every word Download shows — the rows that say what the file is, what this browser can and
 * cannot do, and what went wrong — in one place, in English and in French, so the
 * translation layer can take them all at once. Nothing here is logic: which of these is
 * shown when is `filmChoice.ts`.
 *
 * `FilmWords` is the shape; a language that lacks a word does not compile. Components read
 * `FILM_WORDS`, which is the English until there is a switch.
 */

export interface FilmWords {
  title: string;
  /** Each row: its name, and the names of its answers. */
  shape: string;
  shapes: Record<"scenes" | "landscape" | "vertical" | "square", string>;
  size: string;
  /** The short side: "1080". */
  side: (pixels: number) => string;
  rate: string;
  paper: string;
  /** The board's own background, whatever it is on this screen. */
  paperOwn: string;
  /** One paper, by its place in the list and its colour, for a screen reader. */
  paperNamed: (place: number, colour: string) => string;
  format: string;
  formats: Record<"mp4" | "webm" | "gif", string>;
  /** "1080 × 1920, 0:42, with your voice". */
  facts: (
    width: number,
    height: number,
    length: string,
    voice: "with" | "without" | null,
  ) => string;
  /** What the browser can make is still being asked. */
  asking: string;
  download: string;
  /** The button where the file will not have the voice the board has. */
  downloadSilent: string;
  /** The button for a GIF beside a way to a video. */
  downloadGif: string;
  /** The live recorder, where it is the way to a file with the voice in it. */
  record: string;
  /** The same on a board with nothing said on it. */
  recordPlain: string;
  /** Under the button. */
  hint: string;
  /** Over the live recorder, under Download. */
  orRecord: string;
  /** The film is made: its name, how long it is, what it weighs. */
  done: (name: string, length: string, weight: string) => string;
  noVideo: string;
  /** No encoder of video, where the live recorder writes one. */
  noPictures: string;
  /** This browser puts no sound in one format and does in the other. */
  soundIn: (chosen: string, other: string) => string;
  noSound: string;
  recordInstead: string;
  recordQuiet: string;
  elsewhere: string;
  gifSilent: string;
  /** What a GIF is whatever is picked for a video, whose rows are then put away. */
  gifMade: (width: number, rate: number) => string;
  webmWhy: string;
  barred: (scenes: number) => string;
  onTheWay: (scenes: readonly number[]) => string;
  /** Before the first picture: these voices are not here, or cannot be read. */
  unheard: (scenes: readonly number[]) => string;
  downloadWithout: string;
  /** Before the first picture: an encoder that said yes and would not. */
  refused: (format: string, of: "pictures" | "sound") => string;
  failed: (why: string) => string;
  /** The dialog over the board while the film is made. */
  making: (format: string) => string;
  progress: string;
  cancel: string;
  keepFront: string;
}

function list(scenes: readonly number[], and: string): string {
  const last = scenes.at(-1);
  if (scenes.length < 2) return String(last ?? "");
  return `${scenes.slice(0, -1).join(", ")} ${and} ${last}`;
}

const of = (scenes: readonly number[]): string =>
  `${scenes.length === 1 ? "scene" : "scenes"} ${list(scenes, "and")}`;
const de = (scenes: readonly number[]): string =>
  scenes.length === 1 ? `de la scène ${list(scenes, "et")}` : `des scènes ${list(scenes, "et")}`;

export const FILM_WORDS_EN: FilmWords = {
  title: "Download",
  shape: "Shape",
  shapes: {
    scenes: "As my scenes",
    landscape: "Landscape",
    vertical: "Vertical",
    square: "Square",
  },
  size: "Size",
  side: (pixels) => `${pixels}`,
  rate: "Pictures a second",
  paper: "Paper",
  paperOwn: "The board's own",
  paperNamed: (place, colour) => `Paper ${place}, ${colour}`,
  format: "Format",
  formats: { mp4: "MP4", webm: "WebM", gif: "GIF" },
  facts: (width, height, length, voice) =>
    `${width} × ${height}, ${length}${
      voice === "with" ? ", with your voice" : voice === "without" ? ", without your voice" : ""
    }`,
  asking: "Asking this browser what it can make…",
  download: "Download the video",
  downloadSilent: "Download without your voice",
  downloadGif: "Download a GIF instead",
  record: "Record it with your voice",
  recordPlain: "Record it as it plays",
  hint: "Smooth on any computer: every picture is drawn one by one. It is also kept below, in this browser.",
  orRecord: "Or record it as it plays",
  done: (name, length, weight) =>
    `It is done: ${name}, ${length}, ${weight}. It is with your downloads, and in the list below.`,
  noVideo:
    "This browser cannot make a video file, only a GIF. Chrome, Edge, Firefox and Safari can.",
  noPictures: "This browser cannot make a video picture by picture.",
  soundIn: (chosen, other) =>
    `This browser cannot put sound in an ${chosen}. Choose ${other}: it will have your voice in it.`,
  noSound: "This browser cannot put sound in a video it makes picture by picture.",
  recordInstead:
    "Record the video instead: it plays once from start to end, and the file has your voice in it.",
  recordQuiet:
    "Record the video instead: it plays once from start to end, and is filmed as it plays.",
  elsewhere:
    "To have your voice in the file, open this drawing in Chrome or Edge, or in Safari 26 or later.",
  gifSilent: "A GIF has no sound.",
  gifMade: (width, rate) =>
    `A GIF is at most ${width} wide and shows ${rate} pictures a second, whatever a video is made at.`,
  webmWhy:
    "This browser cannot make an MP4 of this video, so it is a WebM. Computers, Android and YouTube play it; an iPhone and some chat apps may not. For an MP4, open this drawing in Chrome, Edge or Safari on a Mac or a PC.",
  barred: (scenes) =>
    scenes === 1
      ? "1 scene is of another shape. It is shown whole, with paper on either side."
      : `${scenes} scenes are of another shape. They are shown whole, with paper on either side.`,
  onTheWay: (scenes) =>
    `The voice of ${of(scenes)} has not reached this device yet. Wait for it, or the video will not have it.`,
  unheard: (scenes) =>
    `The voice of ${of(scenes)} could not be read here, so nothing was made. Record it again, or open this drawing in the browser it was recorded in.`,
  downloadWithout: "Download without it",
  refused: (format, what) =>
    what === "sound"
      ? `This browser would not put sound in this ${format}. Nothing was made. Try the other format.`
      : `This browser would not make an ${format} of this size. Nothing was made. Try the smaller size, or the other format.`,
  failed: (why) => `The video could not be made: ${why}.`,
  making: (format) => `Making the video, ${format}`,
  progress: "How much of the video is made",
  cancel: "Cancel",
  keepFront: "Keep this tab in front until it is done.",
};

export const FILM_WORDS_FR: FilmWords = {
  title: "Télécharger",
  shape: "Forme",
  shapes: {
    scenes: "Comme mes scènes",
    landscape: "Paysage",
    vertical: "Vertical (portrait)",
    square: "Carré",
  },
  size: "Taille",
  side: (pixels) => `${pixels}`,
  rate: "Images par seconde",
  paper: "Papier",
  paperOwn: "Celui du tableau",
  paperNamed: (place, colour) => `Papier ${place}, ${colour}`,
  format: "Type de fichier",
  formats: { mp4: "MP4", webm: "WebM", gif: "GIF" },
  facts: (width, height, length, voice) =>
    `${width} × ${height}, ${length}${
      voice === "with" ? ", avec votre voix" : voice === "without" ? ", sans votre voix" : ""
    }`,
  asking: "On demande à ce navigateur ce qu'il sait faire…",
  download: "Télécharger la vidéo",
  downloadSilent: "Télécharger sans votre voix",
  downloadGif: "Télécharger plutôt un GIF",
  record: "L'enregistrer avec votre voix",
  recordPlain: "L'enregistrer pendant qu'elle se joue",
  hint: "Fluide sur n'importe quel ordinateur : chaque image est dessinée une à une. Elle est aussi gardée ci-dessous, dans ce navigateur.",
  orRecord: "Ou l'enregistrer pendant qu'elle se joue",
  done: (name, length, weight) =>
    `C'est fait : ${name}, ${length}, ${weight}. Il est dans vos téléchargements, et dans la liste ci-dessous.`,
  noPictures: "Ce navigateur ne sait pas faire une vidéo image par image.",
  noVideo:
    "Ce navigateur ne sait pas faire de fichier vidéo, seulement un GIF. Chrome, Edge, Firefox et Safari savent.",
  soundIn: (chosen, other) =>
    `Ce navigateur ne sait pas mettre de son dans un ${chosen}. Choisissez ${other} : il aura votre voix.`,
  noSound: "Ce navigateur ne sait pas mettre de son dans une vidéo faite image par image.",
  recordInstead:
    "Enregistrez plutôt la vidéo : elle se joue une fois du début à la fin, et le fichier a votre voix.",
  recordQuiet:
    "Enregistrez plutôt la vidéo : elle se joue une fois du début à la fin, et elle est filmée pendant ce temps.",
  elsewhere:
    "Pour avoir votre voix dans le fichier, ouvrez ce dessin dans Chrome ou Edge, ou dans Safari 26 ou plus récent.",
  gifSilent: "Un GIF n'a pas de son.",
  gifMade: (width, rate) =>
    `Un GIF fait au plus ${width} de large et montre ${rate} images par seconde, quels que soient les réglages d'une vidéo.`,
  webmWhy:
    "Ce navigateur ne sait pas faire un MP4 de cette vidéo : c'est donc un WebM. Les ordinateurs, Android et YouTube le lisent ; un iPhone et certaines messageries peut-être pas. Pour un MP4, ouvrez ce dessin dans Chrome, Edge ou Safari sur un Mac ou un PC.",
  barred: (scenes) =>
    scenes === 1
      ? "1 scène a une autre forme. Elle est montrée en entier, avec du papier de chaque côté."
      : `${scenes} scènes ont une autre forme. Elles sont montrées en entier, avec du papier de chaque côté.`,
  onTheWay: (scenes) =>
    `La voix ${de(scenes)} n'est pas encore arrivée sur cet appareil. Attendez-la, sinon la vidéo ne l'aura pas.`,
  unheard: (scenes) =>
    `La voix ${de(scenes)} n'a pas pu être lue ici : rien n'a été fait. Réenregistrez-la, ou ouvrez ce dessin dans le navigateur où elle a été enregistrée.`,
  downloadWithout: "Télécharger sans elle",
  refused: (format, what) =>
    what === "sound"
      ? `Ce navigateur n'a pas voulu mettre de son dans ce ${format}. Rien n'a été fait. Essayez l'autre type de fichier.`
      : `Ce navigateur n'a pas voulu faire un ${format} de cette taille. Rien n'a été fait. Essayez la plus petite taille, ou l'autre type de fichier.`,
  failed: (why) => `La vidéo n'a pas pu être faite : ${why}.`,
  making: (format) => `Fabrication de la vidéo, ${format}`,
  progress: "Quelle part de la vidéo est faite",
  cancel: "Annuler",
  keepFront: "Gardez cet onglet au premier plan jusqu'à la fin.",
};

/** The words the components show: English, until the language switch is built. */
export const FILM_WORDS: FilmWords = FILM_WORDS_EN;
