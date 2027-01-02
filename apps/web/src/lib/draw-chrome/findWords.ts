/**
 * The words of "Find a command…" that no other part of the chrome has — the commands for a
 * film, the rows of the main menu, the ways to a row of the panel — and of the keys for
 * playing one, in English and in French, side by side.
 *
 * And `ALSO`: what else finds a command that is there already. Both languages at once,
 * whatever the interface is in — a person types the word she has — and the name a thing
 * used to have, which it keeps for good ("board", "enter", "trim").
 */
import { wordsFor } from "./wordsFor.ts";

export interface FindWords {
  /** The main menu's row. */
  open: string;
  /** The headings of the list. */
  groups: { film: string; animate: string; goTo: string; help: string };
  /** "Go to Width": the way to a row of the panel. */
  goTo: (row: string) => string;
  film: {
    playScene: string;
    playVideo: string;
    before: string;
    next: string;
    record: string;
    bringIn: string;
    download: string;
  };
  file: { gallery: string; open: string; save: string; share: string };
  help: { shortcuts: string; report: string };
  board: { reset: string; settings: string; background: string; gridSize: string; dynamic: string };
  /** The keys for a film, in the list of shortcuts. */
  keys: {
    section: string;
    animate: string;
    playScene: string;
    pause: string;
    before: string;
    next: string;
  };
  /** Said when one of those keys is pressed on a board with no scene. */
  noScene: string;
  /** Said when M is pressed with nothing selected to animate. */
  selectForM: string;
  /** Said by the list, in place of a command that is not there (`paletteGhost.ts`). */
  nothing: { none: string; selectOne: string; selectSeveral: string; notForThis: string };
}

export const FIND_WORDS_EN: FindWords = {
  open: "Find a command…",
  groups: { film: "Video", animate: "Animate", goTo: "Go to", help: "Help" },
  goTo: (row) => `Go to ${row}`,
  film: {
    playScene: "Play this scene",
    playVideo: "Play the video",
    before: "Scene before",
    next: "Next scene",
    record: "Record my voice…",
    bringIn: "Bring in a sound…",
    download: "Download the video…",
  },
  file: {
    gallery: "My drawings",
    open: "Open…",
    save: "Save to disk",
    share: "Live collaboration…",
  },
  help: { shortcuts: "Keyboard shortcuts", report: "Report an issue" },
  board: {
    reset: "Reset the canvas…",
    settings: "Settings…",
    background: "Canvas background…",
    gridSize: "Grid size…",
    dynamic: "Toggle dynamic size",
  },
  keys: {
    section: "Video",
    animate: "How it appears, then how it moves",
    playScene: "Play this scene, or stop",
    pause: "Pause the video, and go on",
    before: "Scene before",
    next: "Next scene",
  },
  noScene: "There is no scene yet. A scene is a frame.",
  selectForM: "Select a drawing first, then press M.",
  nothing: {
    none: "No matching commands",
    selectOne: "Select a drawing first, then look for it again.",
    selectSeveral: "Select two drawings or more first.",
    notForThis: "There is one, but not for what is selected.",
  },
};

export const FIND_WORDS_FR: FindWords = {
  open: "Trouver une commande…",
  groups: { film: "Vidéo", animate: "Animer", goTo: "Aller à", help: "Aide" },
  goTo: (row) => `Aller à : ${row}`,
  film: {
    playScene: "Lire cette scène",
    playVideo: "Lire la vidéo",
    before: "Scène d'avant",
    next: "Scène suivante",
    record: "Enregistrer ma voix…",
    bringIn: "Importer un son…",
    download: "Télécharger la vidéo…",
  },
  file: {
    gallery: "Mes dessins",
    open: "Ouvrir…",
    save: "Enregistrer sur l'ordinateur",
    share: "Dessiner à plusieurs…",
  },
  help: { shortcuts: "Raccourcis clavier", report: "Signaler un problème" },
  board: {
    reset: "Tout effacer…",
    settings: "Réglages…",
    background: "Fond du tableau…",
    gridSize: "Taille de la grille…",
    dynamic: "Taille dynamique : oui ou non",
  },
  keys: {
    section: "Vidéo",
    animate: "Apparition, puis mouvement",
    playScene: "Lire cette scène, ou arrêter",
    pause: "Mettre la vidéo en pause, et reprendre",
    before: "Scène d'avant",
    next: "Scène suivante",
  },
  noScene: "Il n'y a pas encore de scène. Une scène, c'est un cadre.",
  selectForM: "Sélectionnez d'abord un dessin, puis appuyez sur M.",
  nothing: {
    none: "Aucune commande de ce nom",
    selectOne: "Sélectionnez d'abord un dessin, puis cherchez à nouveau.",
    selectSeveral: "Sélectionnez d'abord au moins deux dessins.",
    notForThis: "Elle existe, mais pas pour ce qui est sélectionné.",
  },
};

export const FIND_WORDS: FindWords = wordsFor(FIND_WORDS_EN, FIND_WORDS_FR);

/** What a person types who wants a colour. */
const COLOUR_NAMES = [
  ...["red", "blue", "green", "yellow", "orange", "purple", "pink", "brown", "black"],
  ...["white", "grey", "gray", "rouge", "bleu", "vert", "jaune", "violet", "rose", "marron"],
  ...["noir", "blanc", "gris"],
];

/**
 * What else finds each command, by its id.
 *
 * A word on its own is the command's: typed whole, it puts it first. Where another command
 * is the better answer to that word, the word is part of a phrase here, which finds it
 * after ("slides, play": "play" alone is the film's).
 */
export const ALSO: Readonly<Record<string, readonly string[]>> = {
  "tool:select": ["sélection", "sélectionner", "choisir", "pointer"],
  "tool:hand": ["main", "déplacer la vue", "move around"],
  "tool:rectangle": ["carré", "square", "box"],
  "tool:diamond": ["losange"],
  "tool:ellipse": ["rond", "cercle", "circle", "oval"],
  "tool:arrow": ["flèche"],
  "tool:line": ["ligne", "trait droit"],
  "tool:freedraw": ["pen", "pencil", "brush", "stylo", "crayon", "pinceau", "feutre", "dessiner"],
  "tool:text": ["texte", "écrire", "write", "words"],
  "tool:image": ["picture", "photo", "insérer une image"],
  "tool:frame": ["cadre", "new scene", "add scene", "nouvelle scène", "ajouter une scène"],
  "tool:embed": ["page web", "website"],
  "tool:bucketfill": ["pot de peinture", "remplir", "paint"],
  "tool:laser": ["pointeur laser"],
  "tool:stickynote": ["note", "post-it", "pense-bête"],
  "tool:figure": ["formes", "star", "étoile"],
  "tool:mermaid": ["diagramme"],
  "tool:ai": ["ia", "dessiner avec une ia"],
  "insert:rectangle": ["ajouter un rectangle"],
  "insert:diamond": ["ajouter un losange"],
  "insert:ellipse": ["ajouter un rond"],

  "editor:undo": ["annuler", "défaire", "go back"],
  "editor:redo": ["rétablir", "refaire"],
  "editor:selectAll": ["tout sélectionner", "everything"],
  "editor:unlockAll": ["tout déverrouiller"],

  "element:addToLibrary": ["bibliothèque", "réutiliser", "reuse", "keep for later"],
  "element:group": ["grouper", "groupe"],
  "element:ungroup": ["dégrouper"],
  "element:cut": ["couper"],
  "element:copy": ["copier"],
  "element:delete": ["supprimer", "remove"],
  "element:copyStyles": ["copier le style"],
  "element:pasteStyles": ["coller le style"],
  "element:bringToFront": ["premier plan", "devant"],
  "element:bringForward": ["avancer"],
  "element:sendBackward": ["reculer"],
  "element:sendToBack": ["arrière-plan", "derrière"],
  "element:alignTop": ["aligner en haut"],
  "element:alignBottom": ["aligner en bas"],
  "element:alignLeft": ["aligner à gauche"],
  "element:alignRight": ["aligner à droite"],
  "element:centerVertically": ["centrer en hauteur"],
  "element:centerHorizontally": ["centrer en largeur"],
  "element:duplicate": ["dupliquer"],
  "element:flipHorizontal": ["flip", "mirror", "miroir", "retourner"],
  "element:flipVertical": ["mirror vertical", "miroir vertical", "retourner de haut en bas"],
  "element:increaseFontSize": ["texte plus grand", "bigger text"],
  "element:decreaseFontSize": ["texte plus petit", "smaller text"],
  "element:shapeSwitch": ["changer de forme"],
  "element:changeStroke": ["colour", "couleur", "couleur du trait", ...COLOUR_NAMES],
  "element:changeBackground": ["fill colour", "couleur du fond", "remplissage", ...COLOUR_NAMES],
  "element:lock": ["verrouiller", "déverrouiller"],
  "element:vectorize": ["vectoriser"],

  "view:zoomIn": ["agrandir", "zoom avant", "bigger", "plus grand"],
  "view:zoomOut": ["réduire", "zoom arrière", "smaller", "plus petit"],
  "view:zoomReset": ["zoom 100 %"],
  "view:fit": ["tout voir", "see everything"],
  "view:zoomToFitViewport": ["voir la sélection"],
  "view:zoomToSelection": ["zoomer sur la sélection"],
  "view:grid": ["grid", "grille", "quadrillage"],
  "view:snap": ["aimanter", "accrocher aux objets"],
  "view:focusMode": ["concentration"],
  "view:zenMode": ["mode zen", "hide everything"],
  "view:present": [
    "présenter",
    "diaporama",
    "slideshow",
    "fullscreen",
    "plein écran",
    "slides play",
    "slides preview",
  ],
  "view:path": ["ordre", "scène", "chemin", "présentation"],
  "theme:light": ["thème clair"],
  "theme:dark": ["thème sombre", "dark mode", "mode sombre", "nuit"],
  "theme:system": ["thème du système"],

  "file:export": ["exporter", "png", "svg", "save as a picture", "exporter en image"],
  "file:templates": ["modèles", "examples", "exemples"],
  "file:video": ["nouvelle vidéo", "make a film", "make a movie", "faire un film"],

  "film:playScene": ["preview", "aperçu", "lire cette scène", "jouer la scène"],
  "film:playVideo": [
    "video",
    "vidéo",
    "film",
    "movie",
    "lire",
    "jouer",
    "regarder",
    "watch",
    "pause",
  ],
  "film:before": ["previous scene", "scène d'avant", "scène précédente"],
  "film:next": ["scène suivante"],
  "film:turnScene": [
    "flip this scene",
    "flip the card",
    "turn over",
    "what is said here",
    "retourner la scène",
    "carte",
    "verso",
  ],
  "film:turnScenes": [
    "flip all",
    "flip the cards",
    "turn all scenes over",
    "all the words",
    "retourner les cartes",
    "retourner toutes les scènes",
  ],
  "film:record": [
    "record",
    "voice",
    "microphone",
    "voix",
    "enregistrer",
    "enregistrer ma voix",
    "micro",
    "narration",
  ],
  "film:bringIn": ["sound", "son", "audio", "music", "musique", "mp3", "importer un son"],
  "film:download": ["download", "télécharger", "mp4", "gif", "webm", "exporter la vidéo"],
  "film:put": [
    "presentation",
    "présentation",
    "deck",
    "slides",
    "family",
    "famille",
    "diaporama",
    "group presentation",
    "regrouper présentation",
    "video presentation",
    "vidéo présentation",
    "film presentation",
  ],
  "film:out": [
    "presentation",
    "présentation",
    "deck",
    "slides",
    "family",
    "famille",
    "separate",
    "séparer",
    "diaporama",
    "video presentation",
    "vidéo présentation",
    "film presentation",
  ],
  "film:choose": [
    "presentation",
    "présentation",
    "deck",
    "slides",
    "family",
    "famille",
    "diaporama",
    "video presentation",
    "vidéo présentation",
    "film presentation",
  ],
  "film:select": [
    "presentation",
    "présentation",
    "deck",
    "slides",
    "family",
    "famille",
    "diaporama",
    "video presentation",
    "vidéo présentation",
    "film presentation",
  ],
  "film:split": [
    "presentation",
    "présentation",
    "deck",
    "slides",
    "split",
    "separate",
    "family",
    "famille",
    "diaporama",
    "regrouper",
    "séparer",
    "répartir",
    "video presentation",
    "vidéo présentation",
    "film presentation",
  ],

  "file:gallery": ["mes dessins", "galerie", "gallery"],
  "file:open": ["ouvrir", "load", "charger"],
  "file:save": ["enregistrer", "sauvegarder", "download the drawing", "télécharger le dessin"],
  "file:share": ["share", "partager", "invite", "inviter", "à plusieurs", "live"],
  "file:connectAi": ["connecter une ia"],
  "help:shortcuts": ["help", "aide", "shortcuts", "raccourcis", "keys", "touches"],
  "help:report": ["bug", "problem", "signaler", "problème"],
  "board:reset": ["clear", "reset", "tout effacer", "delete everything", "erase everything"],
  "board:settings": ["preferences", "options", "réglages", "paramètres", "préférences", "menu"],
  "board:background": ["paper colour", "colour of the canvas", "couleur du fond", "papier"],
  "board:gridSize": ["taille de la grille"],
  "board:dynamicSize": ["taille dynamique"],
};
