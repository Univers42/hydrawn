import { wordsFor } from "./wordsFor.ts";
export const FILMS_WORDS_EN = (() => {
  const count = (n: number): string => (n === 1 ? "1 scene" : n + " scenes");
  return {
    rest: "Other scenes",
    restSaid: "Other scenes, in no presentation",
    none: "None",
    several: "Several",
    count: (n: number): string => (n === 1 ? `1 scene` : `${n} scenes`),
    chip: (name: string, n: number): string =>
      `Presentation: ${name}, ${count(n)}. Choose another.`,
    list: "The presentations of this drawing",
    row: (name: string, n: number): string => `${name}, ${count(n)}`,
    rename: "Rename…",
    renameField: (name: string): string => `New name for “${name}”`,
    renameGo: "Rename",
    needsName: "A presentation needs a name.",
    joins: (name: string): string => `“${name}” exists already. The two become one presentation.`,
    joinGo: "Join them",
    select: "Select its scenes",
    selectRest: "Select these scenes",
    apart: "Take all its scenes out",
    nameRest: "Name these scenes…",
    in: {
      label: "In the presentation",
      aria: (n: number): string =>
        n === 1 ? `The presentation this scene is in` : `The presentation these scenes are in`,
      place: "The presentation a scene is in",
    },
    put: {
      title: (n: number): string =>
        n === 1 ? `Put 1 scene in a presentation` : `Put ${n} scenes in a presentation`,
      field: "Name a presentation…",
      fieldAria: "Name of the presentation to put them in",
      create: (name: string): string => `New presentation “${name}”`,
      out: (name: string): string => `Take out of “${name}”`,
      outSeveral: "Take out of their presentations",
      first:
        "Scenes that carry the same name are one presentation: it plays, presents and downloads apart from the rest.",
      split: "Several to make? Split the scenes into presentations…",
    },
    menu: {
      put: "Put in a presentation…",
      putIts: "Put its scene in a presentation…",
      putTheirs: "Put their scenes in a presentation…",
    },
    addSelected: (n: number, name: string): string =>
      n === 1 ? `Add the selected scene to “${name}”` : `Add the ${n} selected scenes to “${name}”`,
    dialog: {
      name: "Name",
      nameAria: "Name of the presentation",
      own: "A presentation of its own.",
      into: (name: string, n: number): string => `Added to “${name}”, after its ${count(n)}.`,
      here: (n: number): string =>
        n === 1 ? `The scene already here` : `The ${n} scenes already here`,
      after: (n: number): string => `Added after the ${count(n)} already here.`,
      intoRest: "Added to the other scenes.",
      more: (name: string): string => `More scenes for “${name}”`,
    },
    split: {
      title: "Split into presentations",
      how: "Your scenes, in the order they play. Press the scene each presentation starts with, then name each one.",
      list: "Scenes, in the order they play",
      start: (n: number, scene: string): string => `Start a presentation at scene ${n}: ${scene}`,
      name: (k: number): string => `Name of presentation ${k}`,
      join: "Join with the one above",
      noName: "No name: these scenes stay out.",
      same: "Two presentations cannot have the same name.",
      taken: (name: string): string => `There is already a presentation called “${name}”.`,
      sum: (p: number, n: number): string =>
        p === 1 ? `1 presentation, ${count(n)}` : `${p} presentations, ${count(n)}`,
      out: (m: number): string => (m === 1 ? `1 scene stays out.` : `${m} scenes stay out.`),
      go: (p: number): string => (p === 1 ? `Make 1 presentation` : `Make ${p} presentations`),
    },
    cancel: "Cancel",
    undo: "Undo",
    said: {
      now: (name: string, n: number): string => `Now showing “${name}”, ${count(n)}`,
      presenting: (name: string, n: number): string => `Presenting “${name}”, ${count(n)}`,
      put: (n: number, name: string): string =>
        n === 1 ? `1 scene is now in “${name}”` : `${n} scenes are now in “${name}”`,
      part: (done: number, n: number, name: string): string =>
        `${done} of ${n} scenes are now in “${name}”.`,
      out: (n: number): string =>
        n === 1
          ? `1 scene taken out. It is with the other scenes.`
          : `${n} scenes taken out. They are with the other scenes.`,
      made: (p: number): string => (p === 1 ? `1 presentation made` : `${p} presentations made`),
      renamed: (was: string, name: string): string => `“${was}” is now called “${name}”`,
      joined: (name: string, n: number): string => `Now one presentation: “${name}”, ${count(n)}`,
      apart: (name: string, n: number): string =>
        `“${name}” is no more. Its ${count(n)} are still on the drawing.`,
      gone: (name: string): string => `“${name}” has no scene left.`,
      meanwhile: (name: string): string =>
        `“${name}” was renamed or emptied meanwhile. Nothing was changed.`,
      selected: (n: number, name: string): string => `${count(n)} of “${name}” selected`,
      template: (name: string): string => `Added as a presentation of its own: “${name}”.`,
    },
    slide: (name: string, at: number, of: number): string => `${name}, slide ${at} of ${of}`,
    present: (name: string): string => `Present “${name}”`,
    play: (name: string): string => `Play “${name}”`,
    download: (name: string): string => `Download “${name}”…`,
    shared:
      "Paper, pictures a second and the pen are the same for every presentation of this drawing.",
    penShared:
      "The same for every presentation of this drawing, and it changes how long each of their scenes lasts.",
    voices: (voiced: number, scenes: number, size: string): string =>
      `${voiced} of ${scenes} scenes have a voice. All the voices of this drawing: ${size}.`,
    find: {
      put: "Put the selected scenes in a presentation…",
      out: "Take the selected scenes out of their presentation",
      choose: "Choose the presentation…",
      select: "Select the scenes of this presentation",
      split: "Split the scenes into presentations…",
    },
  };
})();
export const FILMS_WORDS_FR = (() => {
  const count = (n: number): string => (n === 1 ? "1 scène" : n + " scènes");
  return {
    rest: "Autres scènes",
    restSaid: "Autres scènes, dans aucune présentation",
    none: "Aucune",
    several: "Plusieurs",
    count: (n: number): string => (n === 1 ? `1 scène` : `${n} scènes`),
    chip: (name: string, n: number): string =>
      `Présentation : ${name}, ${count(n)}. En choisir une autre.`,
    list: "Les présentations de ce dessin",
    row: (name: string, n: number): string => `${name}, ${count(n)}`,
    rename: "Renommer…",
    renameField: (name: string): string => `Nouveau nom de «\u00a0${name}\u00a0»`,
    renameGo: "Renommer",
    needsName: "Une présentation a besoin d'un nom.",
    joins: (name: string): string =>
      `«\u00a0${name}\u00a0» existe déjà. Les deux n'en feront plus qu'une.`,
    joinGo: "Les réunir",
    select: "Sélectionner ses scènes",
    selectRest: "Sélectionner ces scènes",
    apart: "Sortir toutes ses scènes",
    nameRest: "Nommer ces scènes…",
    in: {
      label: "Dans la présentation",
      aria: (n: number): string =>
        n === 1 ? `La présentation de cette scène` : `La présentation de ces scènes`,
      place: "La présentation d'une scène",
    },
    put: {
      title: (n: number): string =>
        n === 1
          ? `Mettre 1 scène dans une présentation`
          : `Mettre ${n} scènes dans une présentation`,
      field: "Nommer une présentation…",
      fieldAria: "Nom de la présentation où les mettre",
      create: (name: string): string => `Nouvelle présentation «\u00a0${name}\u00a0»`,
      out: (name: string): string => `Retirer de «\u00a0${name}\u00a0»`,
      outSeveral: "Retirer de leurs présentations",
      first:
        "Les scènes qui portent le même nom forment une présentation : elle se lit, se présente et se télécharge à part.",
      split: "Plusieurs à créer ? Répartir les scènes en présentations…",
    },
    menu: {
      put: "Mettre dans une présentation…",
      putIts: "Mettre sa scène dans une présentation…",
      putTheirs: "Mettre leurs scènes dans une présentation…",
    },
    addSelected: (n: number, name: string): string =>
      n === 1
        ? `Ajouter la scène sélectionnée à «\u00a0${name}\u00a0»`
        : `Ajouter les ${n} scènes sélectionnées à «\u00a0${name}\u00a0»`,
    dialog: {
      name: "Nom",
      nameAria: "Nom de la présentation",
      own: "Une présentation à part.",
      into: (name: string, n: number): string =>
        `Ajoutées à «\u00a0${name}\u00a0», après ses ${count(n)}.`,
      here: (n: number): string => (n === 1 ? `La scène déjà là` : `Les ${n} scènes déjà là`),
      after: (n: number): string => `Ajoutées après les ${count(n)} déjà là.`,
      intoRest: "Ajoutées aux autres scènes.",
      more: (name: string): string => `D'autres scènes pour «\u00a0${name}\u00a0»`,
    },
    split: {
      title: "Répartir en présentations",
      how: "Vos scènes, dans l'ordre où elles sont jouées. Appuyez sur la scène par laquelle commence chaque présentation, puis nommez chacune.",
      list: "Scènes, dans l'ordre où elles sont jouées",
      start: (n: number, scene: string): string =>
        `Commencer une présentation à la scène ${n} : ${scene}`,
      name: (k: number): string => `Nom de la présentation ${k}`,
      join: "Réunir avec celle du dessus",
      noName: "Sans nom : ces scènes restent en dehors.",
      same: "Deux présentations ne peuvent pas porter le même nom.",
      taken: (name: string): string =>
        `Il existe déjà une présentation nommée «\u00a0${name}\u00a0».`,
      sum: (p: number, n: number): string =>
        p === 1 ? `1 présentation, ${count(n)}` : `${p} présentations, ${count(n)}`,
      out: (m: number): string =>
        m === 1 ? `1 scène reste en dehors.` : `${m} scènes restent en dehors.`,
      go: (p: number): string => (p === 1 ? `Créer 1 présentation` : `Créer ${p} présentations`),
    },
    cancel: "Annuler",
    undo: "Annuler",
    said: {
      now: (name: string, n: number): string =>
        `Affiche maintenant «\u00a0${name}\u00a0», ${count(n)}`,
      presenting: (name: string, n: number): string =>
        `Vous présentez «\u00a0${name}\u00a0», ${count(n)}`,
      put: (n: number, name: string): string =>
        n === 1
          ? `1 scène est maintenant dans «\u00a0${name}\u00a0»`
          : `${n} scènes sont maintenant dans «\u00a0${name}\u00a0»`,
      part: (done: number, n: number, name: string): string =>
        `${done} scènes sur ${n} sont maintenant dans «\u00a0${name}\u00a0».`,
      out: (n: number): string =>
        n === 1
          ? `1 scène retirée. Elle est avec les autres scènes.`
          : `${n} scènes retirées. Elles sont avec les autres scènes.`,
      made: (p: number): string => (p === 1 ? `1 présentation créée` : `${p} présentations créées`),
      renamed: (was: string, name: string): string =>
        `«\u00a0${was}\u00a0» s'appelle maintenant «\u00a0${name}\u00a0»`,
      joined: (name: string, n: number): string =>
        `Plus qu'une seule présentation : «\u00a0${name}\u00a0», ${count(n)}`,
      apart: (name: string, n: number): string =>
        `«\u00a0${name}\u00a0» n'existe plus. Ses ${count(n)} sont toujours sur le dessin.`,
      gone: (name: string): string => `«\u00a0${name}\u00a0» n'a plus de scène.`,
      meanwhile: (name: string): string =>
        `«\u00a0${name}\u00a0» a été renommée ou vidée entre-temps. Rien n'a changé.`,
      selected: (n: number, name: string): string =>
        `${count(n)} de «\u00a0${name}\u00a0» sélectionnées`,
      template: (name: string): string =>
        `Ajouté comme une présentation à part : «\u00a0${name}\u00a0».`,
    },
    slide: (name: string, at: number, of: number): string => `${name}, diapositive ${at} sur ${of}`,
    present: (name: string): string => `Présenter «\u00a0${name}\u00a0»`,
    play: (name: string): string => `Lire «\u00a0${name}\u00a0»`,
    download: (name: string): string => `Télécharger «\u00a0${name}\u00a0»…`,
    shared:
      "Le papier, les images par seconde et le feutre sont les mêmes pour toutes les présentations de ce dessin.",
    penShared:
      "La même chose pour toutes les présentations de ce dessin, et cela change la durée de chacune de leurs scènes.",
    voices: (voiced: number, scenes: number, size: string): string =>
      `${voiced} sur ${scenes} scènes ont une voix. Toutes les voix de ce dessin : ${size}.`,
    find: {
      put: "Mettre les scènes sélectionnées dans une présentation…",
      out: "Retirer les scènes sélectionnées de leur présentation",
      choose: "Choisir la présentation…",
      select: "Sélectionner les scènes de cette présentation",
      split: "Répartir les scènes en présentations…",
    },
  };
})();
export type FilmsWords = typeof FILMS_WORDS_EN;
export const FILMS_WORDS = wordsFor<FilmsWords>(FILMS_WORDS_EN, FILMS_WORDS_FR);
