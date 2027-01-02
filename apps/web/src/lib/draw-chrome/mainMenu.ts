/**
 * The main menu's plan.
 *
 * What a row shows, and who sees it.
 *
 * The oracle's rule about the shortcuts is one line
 * (`packages/excalidraw/components/dropdownMenu/DropdownMenuItemContent.tsx@1118751f:28-29`):
 * the shortcut renders only when the form factor is not `"phone"`. A phone has no
 * keyboard, so a chord on a phone's screen is noise where the row's name should be.
 *
 * The rule about where the menu sits is the oracle's too
 * (`packages/excalidraw/components/MobileMenu.tsx@1118751f:150-153`): "welcome screen,
 * bottom bar, and top bar all have the same z-index; ordered in this reverse order so
 * that top bar is on top". The menu opens from the top bar, so it paints over the
 * bottom bar rather than under it — which is `draw-chrome.css`'s rule, and the reason
 * every row of the menu can be reached on a phone.
 *
 * The groups the rows stand in are ours: the oracle's menu is one list. Seventeen rows are
 * read one by one; five groups with a name each are looked over. The names are here, in
 * English and in French, and so is how a chord is cut into the keys it is drawn as
 * (`chordCaps`), which the board's own menu draws the same way.
 */
import type { FormFactor } from "./formFactor.ts";
import { KEY_WORDS } from "./keyWords.ts";
import { chordsHere } from "./layoutKeys.ts";
import { IS_MAC, shortcutLabel } from "./shortcuts.ts";
import { wordsFor } from "./wordsFor.ts";

/** The words the menu has that no other part of the chrome has: the names of its groups. */
export interface MenuWords {
  /** Written small over each group of rows, and said of it. Never the name of a row. */
  groups: {
    file: string;
    create: string;
    together: string;
    help: string;
    preferences: string;
  };
}

export const MENU_WORDS_EN: MenuWords = {
  groups: {
    file: "File",
    create: "Create",
    together: "Share and present",
    help: "Help",
    preferences: "Preferences",
  },
};

export const MENU_WORDS_FR: MenuWords = {
  groups: {
    file: "Fichier",
    create: "Créer",
    together: "Partager et présenter",
    help: "Aide",
    preferences: "Préférences",
  },
};

export const MENU_WORDS: MenuWords = wordsFor(MENU_WORDS_EN, MENU_WORDS_FR);

/** The chord each of the menu's rows carries, in `shortcutLabel`'s syntax. */
const MENU_CHORDS = {
  open: "CtrlOrCmd+O",
  save: "CtrlOrCmd+S",
  export: "CtrlOrCmd+Shift+E",
  present: "CtrlOrCmd+Alt+P",
  help: "?",
  find: "CtrlOrCmd+/",
  snap: "Alt+S",
} as const;

/** Which row a shortcut belongs to. */
export type MenuShortcut = keyof typeof MENU_CHORDS;

function labels(mac: boolean): Record<MenuShortcut, string> {
  const out = {} as Record<MenuShortcut, string>;
  for (const row of Object.keys(MENU_CHORDS) as MenuShortcut[]) {
    // The chord a French keyboard writes otherwise (`layoutKeys.ts`).
    const [chord = MENU_CHORDS[row]] = chordsHere([MENU_CHORDS[row]]);
    out[row] = shortcutLabel(chord, mac);
  }
  return out;
}

/** The shortcut each of the menu's rows carries, as it is written off a Mac. */
export const MENU_SHORTCUTS: Readonly<Record<MenuShortcut, string>> = labels(false);

/**
 * The shortcuts the menu shows, for this form factor and platform.
 *
 * A phone gets none of them. A tablet and a desktop get all of them: the chords are
 * real there, and the menu is where a person looks for them. On a Mac they are written
 * as a Mac writes them — `⌘O`, as the toolbar and the shortcuts dialog already did,
 * where this menu said `Ctrl+O` beside them.
 */
export function menuShortcuts(
  formFactor: FormFactor,
  mac: boolean = IS_MAC,
): Partial<Record<MenuShortcut, string>> {
  if (formFactor === "phone") return {};
  // Asked again as the menu opens: the keyboard is known by then, and not at load.
  return labels(mac);
}

/** One way to press something, as a menu draws it. */
export interface ChordCaps {
  /** Its keys, one to a cap, as they are written: `Ctrl`, `⌘`, `]`, `Page Down`. */
  keys: string[];
  /** A `+` is written between two caps: off a Mac, where a chord is words joined by one. */
  plus: boolean;
}

/** The glyphs a Mac writes its modifiers with, run together ahead of the key (`shortcuts.ts`). */
const MAC_MODIFIERS = "⌘⌥⇧⌃";

/**
 * A chord a menu prints, cut into the keys it is drawn as — from the line itself
 * (`shortcutLabel`, `zOrderShortcut`, `shortcutFor`), and not from the chord again: the
 * caps then read, one after the other, as exactly the line that was printed before there
 * were caps, which is what a test reads off a row and presses.
 *
 * Off a Mac a chord is words joined by `+`, and a `+` that nothing follows is the key
 * (`Ctrl++`). On a Mac it is glyphs run together, and each modifier's glyph is a key.
 * Two ways to press the same thing are parted at the word between them (`keyWords.ts`).
 */
export function chordCaps(line: string, or: string = KEY_WORDS.or): ChordCaps[] {
  return line.split(` ${or} `).map((chord) => {
    if (/.\+./.test(chord)) return { keys: chord.split(/\+(?=.)/), plus: true };
    let modifiers = 0;
    while (modifiers < chord.length - 1 && MAC_MODIFIERS.includes(chord.charAt(modifiers))) {
      modifiers += 1;
    }
    return { keys: [...chord.slice(0, modifiers), chord.slice(modifiers)], plus: false };
  });
}

/**
 * What "Open" lets a person pick: the files the engine can read, which are its own
 * (`engine/…/export/json.rs` › `elements_from_json`). An `.excalidraw` file was offered
 * here and opened as nothing; it comes back when one can be opened.
 */
export const OPEN_FILE_TYPES = ".osidraw,.json";
