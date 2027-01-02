/**
 * Every word of the library — its section of the board tab, and what is said when something
 * is added or inserted — in one place, in English and in French, as the other sections have
 * theirs. The English is the oracle's where it has a sentence (`locales/en.json@1118751f`).
 *
 * `LibraryWords` is the shape; a language that lacks a word does not compile.
 */
import { wordsFor } from "../draw-chrome/wordsFor.ts";

export interface LibraryWords {
  title: string;
  /** The menu row, and the command (`:172`). */
  add: string;
  /** The tile with a plus. */
  addTile: string;
  added: string;
  reading: string;
  empty: string;
  emptyHint: string;
  /** The checkbox on a tile. */
  choose: (number: number, of: number) => string;
  chosen: (count: number) => string;
  letGo: string;
  remove: string;
  /** With none chosen (`:251`). */
  reset: string;
  /** Asked first (`:523-524`, `:289-290`). */
  removeTitle: string;
  removeAsk: (count: number) => string;
  resetTitle: string;
  resetAsk: string;
  /** Said by a button of its own for each tile, so that no two have one name. */
  insert: (number: number, of: number) => string;
  insertUnreadable: (number: number, of: number) => string;
  unreadable: string;
  retry: string;
  /** What is selected holds an embed (`:314`). */
  embed: string;
  nothing: string;
  cannotInsert: string;
  /** Several were asked for at once. */
  cannotInsertAll: string;
  gone: string;
  full: string;
  unavailable: string;
  notKept: string;
  notRead: string;
  notRemoved: string;
  /** The boards that come with the app, under her own: the group's name, and its way to all. */
  templates: string;
  allTemplates: (count: number) => string;
}

export const LIBRARY_WORDS_EN: LibraryWords = {
  title: "Library",
  add: "Add to library",
  addTile: "Add the selection to the library",
  added: "Added to library",
  reading: "Reading the library…",
  empty: "No items added yet...",
  emptyHint: "Select an item on canvas to add it here.",
  choose: (number, of) => `Choose library item ${number} of ${of}`,
  chosen: (count) => `${count} chosen`,
  letGo: "Let go",
  remove: "Remove",
  reset: "Reset library",
  removeTitle: "Remove selected items from library",
  removeAsk: (count) => `Delete ${count} ${count === 1 ? "item" : "items"} from library?`,
  resetTitle: "Reset library",
  resetAsk: "This will clear your library. Are you sure?",
  insert: (number, of) => `Insert library item ${number} of ${of}`,
  insertUnreadable: (number, of) => `Library item ${number} of ${of} cannot be read`,
  unreadable: "Cannot be read",
  retry: "Try again",
  embed: "Embeddable elements cannot be added to the library.",
  nothing: "Nothing selected can be added to the library.",
  cannotInsert: "This library item cannot be read, so nothing was inserted.",
  cannotInsertAll: "One of these library items cannot be read, so nothing was inserted.",
  gone: "This item is not in the library any more.",
  full: "Not added to the library: this browser has no room left.",
  unavailable: "This browser cannot keep a library. A private window often cannot.",
  notKept: "Not added to the library: this browser could not keep it.",
  notRead: "The library could not be read.",
  notRemoved: "Couldn't remove item from the library",
  templates: "Templates",
  allTemplates: (count) => `See all ${count}`,
};

export const LIBRARY_WORDS_FR: LibraryWords = {
  title: "Bibliothèque",
  add: "Ajouter à la bibliothèque",
  addTile: "Ajouter la sélection à la bibliothèque",
  added: "Ajouté à la bibliothèque",
  reading: "Lecture de la bibliothèque…",
  empty: "Aucun élément pour l'instant...",
  emptyHint: "Sélectionnez un élément du dessin pour l'ajouter ici.",
  choose: (number, of) => `Choisir l'élément ${number} sur ${of} de la bibliothèque`,
  chosen: (count) => (count === 1 ? "1 choisi" : `${count} choisis`),
  letGo: "Ne plus choisir",
  remove: "Retirer",
  reset: "Vider la bibliothèque",
  removeTitle: "Retirer les éléments choisis de la bibliothèque",
  removeAsk: (count) =>
    count === 1
      ? "Supprimer 1 élément de la bibliothèque ?"
      : `Supprimer ${count} éléments de la bibliothèque ?`,
  resetTitle: "Vider la bibliothèque",
  resetAsk: "Votre bibliothèque sera vidée. Continuer ?",
  insert: (number, of) => `Insérer l'élément ${number} sur ${of} de la bibliothèque`,
  insertUnreadable: (number, of) =>
    `L'élément ${number} sur ${of} de la bibliothèque est illisible`,
  unreadable: "Illisible",
  retry: "Réessayer",
  embed: "Les éléments intégrés ne peuvent pas être ajoutés à la bibliothèque.",
  nothing: "Rien de ce qui est sélectionné ne peut être ajouté à la bibliothèque.",
  cannotInsert: "Cet élément de la bibliothèque est illisible : rien n'a été inséré.",
  cannotInsertAll: "Un de ces éléments de la bibliothèque est illisible : rien n'a été inséré.",
  gone: "Cet élément n'est plus dans la bibliothèque.",
  full: "Pas ajouté à la bibliothèque : ce navigateur n'a plus de place.",
  unavailable:
    "Ce navigateur ne peut pas garder de bibliothèque, comme souvent une fenêtre privée.",
  notKept: "Pas ajouté à la bibliothèque : ce navigateur n'a pas pu le garder.",
  notRead: "La bibliothèque n'a pas pu être lue.",
  notRemoved: "L'élément n'a pas pu être retiré de la bibliothèque.",
  templates: "Modèles",
  allTemplates: (count) => `Voir les ${count}`,
};

export const LIBRARY_WORDS = wordsFor(LIBRARY_WORDS_EN, LIBRARY_WORDS_FR);
