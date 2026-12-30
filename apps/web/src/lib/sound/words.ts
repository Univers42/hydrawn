/**
 * Every word a scene's voice shows — the Voice section of the board tab, the voice row of
 * a scene, the bar that prompts her while she records — in one place, in English and in
 * French, so the translation layer can take them all at once. Nothing here is logic: a
 * name, a button, a sentence, and how a size is written.
 *
 * `SoundWords` is the shape; a language that lacks a word does not compile. Components
 * read `SOUND_WORDS`, which is the English until there is a switch.
 */

export interface SoundWords {
  /** The section's name, and the row's. */
  title: string;
  /** What the section is for, while no scene has a voice. */
  lead: string;
  /** No scenes at all. */
  noScenes: string;
  record: string;
  recordAgain: string;
  stopKeep: string;
  cancel: string;
  bringIn: string;
  remove: string;
  listen: string;
  stopListening: string;
  /** A scene with no voice. */
  none: string;
  /** The scene names a take whose sound has not reached this device yet. */
  onItsWay: string;
  asking: string;
  reading: string;
  /** The voice is ready, and someone else holds its scene. */
  waiting: string;
  /** "Recording 0:07". */
  recording: (clock: string) => string;
  /** How loud the microphone hears her, for a screen reader. */
  level: string;
  /** The waveform, for a screen reader: "Voice, 4.2 s". */
  waveform: (length: string) => string;
  trimStart: string;
  trimEnd: string;
  /** "From 0.3 s to 4.1 s". */
  trimmed: (from: string, to: string) => string;
  /** A take is kept in this browser for a scene that has no voice any more. */
  putBack: string;
  /** The bar while recording: what to say. */
  say: string;
  nothingWritten: string;
  /** "Scene 3: Opening", in the bar. */
  scene: (number: number, name: string) => string;
  /**
   * The number badge's name in the list. **Never "Scene 3: Opening"** nor the Script
   * section's "Go to Opening, scene 3": those are other buttons' (`PanelScenes.svelte`,
   * `PanelScript.svelte`), and two buttons one name apart are one too many for a screen
   * reader and for a spec.
   */
  visit: (number: number, name: string) => string;
  /** The button that puts a sentence about what went wrong away. */
  dismiss: string;
  /** The row's own name for a screen reader: "Voice of scene 3". */
  ofScene: (number: number) => string;
  refused: Record<"unreadable" | "too-long" | "too-large", string>;
  microphoneRefused: string;
  /** Nothing to allow: the device has no microphone. */
  noMicrophone: string;
  /** There is one, and something else holds it. */
  microphoneBusy: string;
  cannotRecord: string;
  recorderFailed: string;
  /** The scene went while she was recording it; the take is kept in this browser. */
  sceneGone: string;
  /** The same, where this browser could not keep the take either. */
  sceneGoneLost: string;
  /** The take is on the scene, but this browser could not keep its own copy. */
  notKeptHere: string;
  /** "3 scenes of 7 have a voice, 180 KB". */
  weight: (voiced: number, scenes: number, size: string) => string;
  /** The public build: what a shared drawing holds. */
  sharedCap: (cap: string) => string;
  /** The shared copy refused the drawing for its size. */
  sharedOver: (cap: string) => string;
  /** A number of seconds as it is written: "4.2 s". */
  seconds: (seconds: number) => string;
}

function tenths(seconds: number): string {
  return (Math.round(seconds * 10) / 10).toFixed(1);
}

export const SOUND_WORDS_EN: SoundWords = {
  title: "Voice",
  lead: "Record what you say over each scene, or bring in a sound. A scene lasts as long as its voice.",
  noScenes: "No scenes yet. A voice belongs to a scene.",
  record: "Record",
  recordAgain: "Record again",
  stopKeep: "Stop and keep",
  cancel: "Cancel",
  bringIn: "Bring in a sound…",
  remove: "Remove the voice",
  listen: "Listen",
  stopListening: "Stop",
  none: "No voice yet",
  onItsWay: "Its sound is still on its way to this device.",
  asking: "Waiting for the microphone…",
  reading: "Reading the sound…",
  waiting: "Someone else is working on this scene. Your voice goes on it once they let go.",
  recording: (clock) => `Recording ${clock}`,
  level: "How loud the microphone hears you",
  waveform: (length) => `Voice, ${length}`,
  trimStart: "Where the voice starts",
  trimEnd: "Where the voice ends",
  trimmed: (from, to) => `From ${from} to ${to}`,
  putBack: "Put back the last recording",
  say: "Say",
  nothingWritten: "Nothing is written for this scene. Say what you like.",
  scene: (number, name) => `Scene ${number}: ${name}`,
  visit: (number, name) => `Show scene ${number}, ${name}`,
  dismiss: "OK",
  ofScene: (number) => `Voice of scene ${number}`,
  refused: {
    unreadable: "This browser cannot read that file as a sound. Try an MP3, an M4A or a WAV.",
    "too-long": "That sound is longer than ten minutes, the longest a scene can be.",
    "too-large": "That file is too large for one scene: 4 MB at most. A voice does not need more.",
  },
  microphoneRefused:
    "The microphone was not allowed. Allow it for this page in the browser, or bring in a sound file.",
  noMicrophone:
    "No microphone was found. Plug one in and press Record again, or bring in a sound file.",
  microphoneBusy:
    "The microphone could not be opened: another program may be using it. Close that one and press Record again, or bring in a sound file.",
  cannotRecord: "This browser cannot record sound here. Bring in a sound file instead.",
  recorderFailed: "The recording stopped by itself and was lost. Record it again.",
  sceneGone:
    "The scene this was for is gone. The recording is kept in this browser: bring the scene back with Redo, or by undoing what took it away, then press Put back the last recording.",
  sceneGoneLost:
    "The scene this was for is gone, and this browser had no room to keep the recording. Record it again.",
  notKeptHere:
    "The voice is on its scene. This browser had no room to keep its own spare copy of it.",
  weight: (voiced, scenes, size) =>
    `${voiced} of ${scenes} ${scenes === 1 ? "scene has" : "scenes have"} a voice, ${size}`,
  sharedCap: (cap) =>
    `A shared drawing holds ${cap} in all, pictures and voices together: about forty minutes of voice recorded here.`,
  sharedOver: (cap) =>
    `This drawing is over the ${cap} a shared drawing holds. Its voices are safe on this device, but people with the link do not get what was added last. Remove a picture or a voice.`,
  seconds: (seconds) => `${tenths(seconds)} s`,
};

export const SOUND_WORDS_FR: SoundWords = {
  title: "Voix",
  lead: "Enregistrez ce que vous dites sur chaque scène, ou importez un son. Une scène dure aussi longtemps que sa voix.",
  noScenes: "Pas encore de scène. Une voix appartient à une scène.",
  record: "Enregistrer",
  recordAgain: "Réenregistrer",
  stopKeep: "Arrêter et garder",
  cancel: "Annuler",
  bringIn: "Importer un son…",
  remove: "Retirer la voix",
  listen: "Écouter",
  stopListening: "Arrêter",
  none: "Pas encore de voix",
  onItsWay: "Son enregistrement n'est pas encore arrivé sur cet appareil.",
  asking: "En attente du microphone…",
  reading: "Lecture du son…",
  waiting:
    "Quelqu'un d'autre travaille sur cette scène. Votre voix y sera mise dès qu'il la laissera.",
  recording: (clock) => `Enregistrement ${clock}`,
  level: "Le niveau auquel le microphone vous entend",
  waveform: (length) => `Voix, ${length}`,
  trimStart: "Où la voix commence",
  trimEnd: "Où la voix finit",
  trimmed: (from, to) => `De ${from} à ${to}`,
  putBack: "Remettre le dernier enregistrement",
  say: "Dites",
  nothingWritten: "Rien n'est écrit pour cette scène. Dites ce que vous voulez.",
  scene: (number, name) => `Scène ${number} : ${name}`,
  visit: (number, name) => `Montrer la scène ${number}, ${name}`,
  dismiss: "OK",
  ofScene: (number) => `Voix de la scène ${number}`,
  refused: {
    unreadable:
      "Ce navigateur ne peut pas lire ce fichier comme un son. Essayez un MP3, un M4A ou un WAV.",
    "too-long": "Ce son dure plus de dix minutes, le plus long qu'une scène puisse durer.",
    "too-large":
      "Ce fichier est trop lourd pour une scène : 4 Mo au plus. Une voix n'a pas besoin de plus.",
  },
  microphoneRefused:
    "Le microphone n'a pas été autorisé. Autorisez-le pour cette page dans le navigateur, ou importez un fichier son.",
  noMicrophone:
    "Aucun microphone trouvé. Branchez-en un et appuyez de nouveau sur Enregistrer, ou importez un fichier son.",
  microphoneBusy:
    "Le microphone n'a pas pu être ouvert : un autre programme l'utilise peut-être. Fermez-le et appuyez de nouveau sur Enregistrer, ou importez un fichier son.",
  cannotRecord: "Ce navigateur ne peut pas enregistrer de son ici. Importez plutôt un fichier son.",
  recorderFailed: "L'enregistrement s'est arrêté tout seul et a été perdu. Recommencez.",
  sceneGone:
    "La scène à laquelle il était destiné n'est plus là. L'enregistrement est gardé dans ce navigateur : faites revenir la scène avec Rétablir, ou en annulant ce qui l'a retirée, puis appuyez sur Remettre le dernier enregistrement.",
  sceneGoneLost:
    "La scène à laquelle il était destiné n'est plus là, et ce navigateur n'avait plus de place pour garder l'enregistrement. Recommencez.",
  notKeptHere:
    "La voix est sur sa scène. Ce navigateur n'avait plus de place pour en garder sa propre copie de secours.",
  weight: (voiced, scenes, size) =>
    `${voiced} ${scenes === 1 ? "scène" : "scènes"} sur ${scenes} ${voiced === 1 ? "a" : "ont"} une voix, ${size}`,
  sharedCap: (cap) =>
    `Un dessin partagé contient ${cap} en tout, images et voix ensemble : environ quarante minutes de voix enregistrée ici.`,
  sharedOver: (cap) =>
    `Ce dessin dépasse les ${cap} qu'un dessin partagé peut contenir. Ses voix sont en sécurité sur cet appareil, mais les personnes qui ont le lien ne reçoivent pas ce qui a été ajouté en dernier. Retirez une image ou une voix.`,
  seconds: (seconds) => `${tenths(seconds).replace(".", ",")} s`,
};

/** The words the components show: English, until the language switch is built. */
export const SOUND_WORDS: SoundWords = SOUND_WORDS_EN;
