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
 */
import type { FormFactor } from "./formFactor.ts";
import { chordsHere } from "./layoutKeys.ts";
import { IS_MAC, shortcutLabel } from "./shortcuts.ts";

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

/**
 * What "Open" lets a person pick: the files the engine can read, which are its own
 * (`engine/…/export/json.rs` › `elements_from_json`). An `.excalidraw` file was offered
 * here and opened as nothing; it comes back when one can be opened.
 */
export const OPEN_FILE_TYPES = ".osidraw,.json";
