/**
 * Every word of the templates' gallery and its window that is not a template's own, in
 * English and in French, side by side. The templates' names and boards are in English.
 */
import type { Group } from "../templates/index.ts";
import { wordsFor } from "./wordsFor.ts";

export interface TemplateWords {
  /** The button on an empty board. */
  start: string;
  title: string;
  close: string;
  search: string;
  /** The categories, and the button for all of them. */
  categories: string;
  all: string;
  groups: Record<Group, string>;
  /** How many are shown, for who cannot see them change. */
  found: (count: number) => string;
  nothing: (asked: string) => string;
  clear: string;
  instead: string;
  /** The large view. */
  back: string;
  previous: string;
  next: string;
  step: (at: number, of: number) => string;
  fullSize: string;
  fitted: string;
  onIt: string;
  shows: string;
  openNew: string;
  add: string;
  busy: string;
  /** After a 403: it went into the open drawing. */
  addedInstead: string;
  notAdded: string;
  /** Over the board, under the dark theme, and the button beside it (`darkSheet.ts`). */
  hardToRead: string;
  lightTheme: string;
}

const EN: TemplateWords = {
  start: "Start from a template",
  title: "Templates",
  close: "Close dialog",
  search: "Search templates",
  categories: "Categories",
  all: "All",
  groups: {
    Software: "Software",
    "Flowcharts and maps": "Flowcharts and maps",
    Wireframes: "Wireframes",
    "Slides and film": "Slides and film",
    "Planning and meetings": "Planning and meetings",
    "Ideas and strategy": "Ideas and strategy",
    "Teaching and study": "Teaching and study",
    Games: "Games",
  },
  found: (count) => (count === 1 ? "1 template" : `${count} templates`),
  nothing: (asked) => `Nothing called '${asked}'`,
  clear: "Clear the search",
  instead: "Have a look at these",
  back: "All templates",
  previous: "Previous",
  next: "Next",
  step: (at, of) => `${at} of ${of}`,
  fullSize: "Show the picture at full size",
  fitted: "Fit the picture to the window",
  onIt: "What is on it",
  shows: "What it shows of the app",
  openNew: "Open as a new drawing",
  add: "Add to this drawing",
  busy: "One moment…",
  addedInstead: "Added to this drawing: you cannot create one here",
  notAdded: "This template could not be added",
  hardToRead: "Parts of this template are drawn in black, which is hard to read on a dark sheet.",
  lightTheme: "Switch to the light theme",
};

const FR: TemplateWords = {
  start: "Partir d'un modèle",
  title: "Modèles",
  close: "Fermer",
  search: "Chercher un modèle",
  categories: "Catégories",
  all: "Tous",
  groups: {
    Software: "Logiciel",
    "Flowcharts and maps": "Organigrammes et cartes",
    Wireframes: "Maquettes",
    "Slides and film": "Diapositives et film",
    "Planning and meetings": "Planning et réunions",
    "Ideas and strategy": "Idées et stratégie",
    "Teaching and study": "Cours et révisions",
    Games: "Jeux",
  },
  found: (count) => (count === 1 ? "1 modèle" : `${count} modèles`),
  nothing: (asked) => `Rien qui s'appelle « ${asked} »`,
  clear: "Effacer la recherche",
  instead: "Regardez plutôt ceux-ci",
  back: "Tous les modèles",
  previous: "Précédent",
  next: "Suivant",
  step: (at, of) => `${at} sur ${of}`,
  fullSize: "Voir l'image en taille réelle",
  fitted: "Ajuster l'image à la fenêtre",
  onIt: "Ce qu'il y a dessus",
  shows: "Ce que cela montre de l'application",
  openNew: "Ouvrir dans un nouveau dessin",
  add: "Ajouter à ce dessin",
  busy: "Un instant…",
  addedInstead: "Ajouté à ce dessin : vous ne pouvez pas en créer un ici",
  notAdded: "Ce modèle n'a pas pu être ajouté",
  hardToRead:
    "Des parties de ce modèle sont dessinées en noir, difficile à lire sur une feuille sombre.",
  lightTheme: "Passer au thème clair",
};

export const TEMPLATE_WORDS = wordsFor(EN, FR);
