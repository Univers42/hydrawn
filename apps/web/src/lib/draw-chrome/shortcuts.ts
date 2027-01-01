/**
 * Shortcut labels and the chrome's own style shortcuts.
 *
 * The labels follow the oracle's `getShortcutKey` (`packages/excalidraw/shortcut.ts@1118751f:5-22`)
 * in what they name — `CtrlOrCmd` is Cmd on a Mac and Ctrl elsewhere — written the way
 * this chrome already writes them: glyphs run together on a Mac (`⌘⌥]`), words joined
 * by `+` elsewhere (`Ctrl+Alt+]`).
 */

import { eyeDropKey } from "./eyeDropper.ts";
import { KEY_WORDS } from "./keyWords.ts";

/** Excalidraw's `isDarwin` (`packages/common/src/editorInterface.ts@1118751f:37`). */
export const IS_MAC =
  typeof navigator !== "undefined" && /Mac|iPod|iPhone|iPad/.test(navigator.platform);

const MAC_GLYPHS: Record<string, string> = { CtrlOrCmd: "⌘", Alt: "⌥", Shift: "⇧" };

/**
 * `"CtrlOrCmd+Alt+C"` as this platform writes it: `⌘⌥C`, or `Ctrl+Alt+C`. Keys with a name
 * and no glyph are in the interface's language (`keyWords.ts`).
 */
export function shortcutLabel(chord: string, mac: boolean = IS_MAC): string {
  // At a `+` that something follows: the `+` of `CtrlOrCmd++` is a key.
  const keys = chord.split(/\+(?=.)/);
  const name = (key: string): string => KEY_WORDS.names[key] ?? key;
  return mac
    ? keys.map((key) => MAC_GLYPHS[key] ?? name(key)).join("")
    : keys.map((key) => (key === "CtrlOrCmd" ? "Ctrl" : name(key))).join("+");
}

/**
 * The z-order chords as Excalidraw writes them: to the front and back is Cmd+Alt on a
 * Mac and Ctrl+Shift elsewhere, where Ctrl+Alt is AltGr on many keyboards
 * (`actions/actionZindex.tsx@1118751f:109-112`, `:147-150`). The engine's keymap takes
 * both chords on every platform (`engine/src/host/keys.ts`), so either label names one
 * that works.
 */
export function zOrderShortcut(
  mode: "front" | "forward" | "backward" | "back",
  mac: boolean = IS_MAC,
): string {
  const bracket = mode === "front" || mode === "forward" ? "]" : "[";
  if (mode === "forward" || mode === "backward") return shortcutLabel(`CtrlOrCmd+${bracket}`, mac);
  return shortcutLabel(`CtrlOrCmd+${mac ? "Alt" : "Shift"}+${bracket}`, mac);
}

/** Inputs nobody types into: their keys are the arrows and Space, and a chord is no typing. */
const PRESSED_INPUT = /^(range|checkbox|radio|button|submit|reset|color|file)$/;

/**
 * Whether a key pressed on `target` is typing: a text, a number, a sentence. Narrower than
 * {@link isTextField}, which says yes to a slider and a tick box too — there Ctrl+Z was
 * taken for typing, and did nothing at all.
 */
export function isTyping(target: EventTarget | null): boolean {
  const element = target as {
    isContentEditable?: boolean;
    tagName?: string;
    type?: string;
  } | null;
  if (!element) return false;
  if (element.isContentEditable === true || element.tagName === "TEXTAREA") return true;
  return element.tagName === "INPUT" && !PRESSED_INPUT.test(element.type ?? "text");
}

/**
 * Undo and redo, as the engine's own keymap reads them (`engine/src/host/keys.ts`). Whose
 * they are where the key was pressed is {@link historyShortcut}'s to say.
 */
export function historyKey(event: StyleShortcutKey): "undo" | "redo" | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  return key === "y" && !event.shiftKey ? "redo" : null;
}

/** Whether a key pressed on `target` is for a field: a text, or a control with keys of its own. */
export function isTextField(target: EventTarget | null): boolean {
  const element = target as { isContentEditable?: boolean; tagName?: string } | null;
  return (
    !!element &&
    (element.isContentEditable === true || /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName ?? ""))
  );
}

/** The `role` an overlay carries, as `closest` wants to be given it. */
const DIALOG = '[role="dialog"]';
const DIALOG_OR_MENU = `${DIALOG}, [role="menu"]`;

function inside(target: EventTarget | null, selector: string): boolean {
  const element = target as { closest?: (selector: string) => unknown } | null;
  return element?.closest?.(selector) != null;
}

/**
 * Whether a key pressed on `target` belongs to an open overlay — a dialog or a menu.
 *
 * An overlay takes the focus when it opens (`Dialog.tsx@1118751f:63-68`,
 * `Popover.tsx@1118751f:44-50`), and that focus is what keeps a key off the board: both
 * the engine's listener and the chrome's ride on a focused element, so a key only reaches
 * them while nothing inside an overlay holds it. The walk is over the ancestors because
 * the target is a control inside the overlay far more often than the overlay itself — a
 * dialog focuses a card with no role of its own.
 *
 * What it answers is "is this key inside an overlay", not "is one open". A key pressed
 * while the focus sits on a toolbar button still gets through, and closing that gap wants
 * the state `DrawModals.svelte` already keeps for Escape, plus a focus trap to go with it.
 */
export function insideOverlay(target: EventTarget | null): boolean {
  return inside(target, DIALOG_OR_MENU);
}

/**
 * Whether a key pressed on `target` belongs to an open dialog — the narrower question the
 * app chords ask, and the reason is `DrawMainMenu.svelte`: it is a `role="menu"` that takes
 * the focus on open and prints `Ctrl+O` (`:193`), `Ctrl+S` (`:204`), `Ctrl+Shift+E`
 * (`:215`), `Ctrl+Alt+P` (`:256`), `?` (`:277`) and `Alt+S` (`:314`) beside its own items.
 * A guard that named menus here made the menu advertise chords it then ignored, which its
 * own docstring calls worse than printing nothing.
 *
 * Naming menus is still the wrong move in a second place, and got there twice: `appShortcut`
 * took a `KeyTarget` for zen mode and answered `"overlay"` with `null`, which silenced
 * `Ctrl+Alt+P` and `Alt+S` — the two chords that route through it — while the menu went on
 * printing all six. `insideOverlay` still *reports* a menu, because the style chords need
 * that; what `appShortcut` does with the answer is a separate decision, and it is "carry on".
 *
 * The panel's board tab is a dialog that lies beside the board and not over it, and says so
 * (`aria-modal="false"`): the app's chords work in it as they do anywhere in the panel.
 */
export function insideDialog(target: EventTarget | null): boolean {
  return inside(target, `${DIALOG}:not([aria-modal="false"])`);
}

/**
 * Whether a key pressed on `target` belongs to a surface that says it has keys of its own
 * (`data-own-keys`): the timeline, which is no dialog — the board is still worked beside
 * it — and whose arrows, S and G must not be the board's while the focus is in it.
 */
export function insideOwnKeys(target: EventTarget | null): boolean {
  return inside(target, "[data-own-keys]");
}

export type StyleShortcut =
  | "copyStyles"
  | "pasteStyles"
  | "strokePicker"
  | "backgroundPicker"
  | "fontPicker"
  | "fontSizeUp"
  | "fontSizeDown"
  | "pickStroke"
  | "pickBackground"
  | "toggleTracing";

export interface StyleShortcutKey {
  key: string;
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/**
 * Where a key was pressed: on the board, in the text being edited on it, in any other
 * field, or inside an open overlay. A field takes every key as typing; the text editor
 * takes every key but the font size chords; an overlay takes its own, because an open
 * dialog or menu is holding the focus and a menu's keys are the menu's. The timeline
 * answers as an overlay does ({@link insideOwnKeys}).
 */
export type KeyTarget = "board" | "textEditor" | "field" | "overlay";

/**
 * Ctrl/Cmd+Shift+> and <: `actionIncreaseFontSize` / `actionDecreaseFontSize`, whose
 * `keyTest` takes the comma and full stop too — what the keys print on a Mac with Cmd
 * held (`actions/actionProperties.tsx@1118751f:1110-1117`, `:1133-1140`). The oracle's
 * text editor runs them as well (`wysiwyg/textWysiwyg.tsx@1118751f:675-678`).
 */
function fontSizeShortcut(event: StyleShortcutKey): "fontSizeUp" | "fontSizeDown" | null {
  if (!(event.ctrlKey || event.metaKey) || !event.shiftKey) return null;
  if (event.key === ">" || event.key === ".") return "fontSizeUp";
  if (event.key === "<" || event.key === ",") return "fontSizeDown";
  return null;
}

/**
 * What a key does to styles, before the engine sees it — or `null` to let it through.
 *
 * - Ctrl/Cmd+Alt+C and +V copy and paste styles, on `code` as the oracle's are
 *   (`actions/actionStyles.ts@1118751f:78-79`, `:227-228`): with Alt held a Mac types
 *   "ç" and "√". Claimed here because the engine's own Ctrl+C would take the chord for an
 *   element copy.
 * - Ctrl/Cmd+Shift+> and < step the font size, on the board and in the text editor alike
 *   — the one style chord typing reaches.
 * - S opens the stroke picker and G the background picker (`App.tsx@1118751f:5894-5917`).
 *   Divergence: S opens it only for a selection. Our S is also the lasso's key, which
 *   Excalidraw folds into the selection tool, and with nothing selected the key keeps
 *   that meaning.
 * - Shift+F opens the font picker where the font row shows (`App.tsx@1118751f:5921-5950`).
 * - Shift+S picks the line colour off the board, I and Shift+G the fill (`:5959-5971`,
 *   `eyeDropper.ts`): with any tool, and with nothing selected, as the oracle's.
 * - Alt+T shows or hides the tracing pictures, while the board has any. Ours; on `code`, as
 *   the other Alt chords are, because a Mac types "†" with it.
 */
export function styleShortcut(
  event: StyleShortcutKey,
  context: {
    selected: number;
    tool: string;
    strokeRow: boolean;
    backgroundRow: boolean;
    fontRow?: boolean;
    /** Whether the board holds a tracing picture to show or hide. */
    tracing?: boolean;
    target?: KeyTarget;
  },
): StyleShortcut | null {
  const target = context.target ?? "board";
  // An overlay gets nothing: the colour picker's own S and G pick blue and pink, and the
  // guard on the style chords named only dialogs, so with a menu open they reached the
  // board. The canvas menu and the main menu are `role="menu"` (`DrawContextMenu.svelte`,
  // `DrawMainMenu.svelte`) and are named in `insideOverlay`.
  if (target === "field" || target === "overlay") return null;
  const fontSize = fontSizeShortcut(event);
  if (target === "textEditor" || fontSize) return fontSize;
  const mod = event.ctrlKey || event.metaKey;
  if (mod && event.altKey && event.code === "KeyC") return "copyStyles";
  if (mod && event.altKey && event.code === "KeyV") return "pasteStyles";
  if (!mod && event.altKey && !event.shiftKey && event.code === "KeyT" && context.tracing) {
    return "toggleTracing";
  }
  if (mod || event.altKey) return null;
  const picked = eyeDropKey(event);
  if (picked) return picked === "stroke" ? "pickStroke" : "pickBackground";
  if (context.tool === "select" && context.selected === 0) return null;
  if (event.shiftKey) {
    return event.key.toLowerCase() === "f" && context.fontRow ? "fontPicker" : null;
  }
  if (event.key === "s" && context.selected > 0 && context.strokeRow) return "strokePicker";
  if (event.key === "g" && context.backgroundRow) return "backgroundPicker";
  return null;
}

export type EraserKey = "take" | "nextKind" | "bigger" | "smaller" | "nothing";

/**
 * What a key does to the eraser, ahead of the engine — or `null` to let it through.
 *
 * - **Shift+E** takes the eraser; with it in hand, its next kind. The engine reads Shift+E
 *   as E, which with the eraser in hand goes back to the tool before (`toolForChord`), so
 *   this is asked first. Held down it does nothing more: `"nothing"` is a key taken.
 * - **↑ ↓** are its size, with the eraser in hand and nothing selected — the engine moves a
 *   selection with them.
 *
 * On the board only: in a menu, a list, a field or the panel the arrows are that thing's.
 * No oracle: Excalidraw's eraser has neither a kind nor a size. The brackets other drawing
 * programs use need AltGr on a French keyboard, which arrives as Ctrl+Alt.
 */
export function eraserKey(
  event: Pick<StyleShortcutKey, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey"> & {
    repeat: boolean;
  },
  context: { tool: string; selected: number; onBoard: boolean },
): EraserKey | null {
  if (!context.onBoard || event.ctrlKey || event.metaKey || event.altKey) return null;
  const inHand = context.tool === "eraser";
  if (event.shiftKey) {
    if (event.key.toLowerCase() !== "e") return null;
    if (event.repeat) return "nothing";
    return inHand ? "nextKind" : "take";
  }
  if (!inHand || context.selected > 0) return null;
  if (event.key === "ArrowUp") return "bigger";
  if (event.key === "ArrowDown") return "smaller";
  return null;
}

/**
 * Ctrl/Cmd+Z, and Ctrl/Cmd+Shift+Z or Y, pressed where the board does not hear them: on the
 * panel, on a toolbar's button, or with the focus on nothing at all.
 *
 * The engine takes both when the board holds the focus (`engine/src/host/keys.ts`), and
 * this answers the very same keys. Of all the canvas's keys these two alone: what they take
 * back is as often a thing the panel did — the scenes of a script, a voice removed, a
 * sentence reworded — and that leaves the focus in the panel, where the key did nothing;
 * or worse than nothing with the focus nowhere, where the browser takes it to undo the text
 * box she has just left, and the board and the box disagree.
 *
 * Never where text is typed, whose undo is its own ({@link isTyping}); nor in a menu.
 * Whether a modal dialog is open is the caller's to ask: what is under one is not hers to
 * change from it.
 */
export function historyShortcut(
  event: AppShortcutKey,
  target: EventTarget | null,
): "undo" | "redo" | null {
  if (isTyping(target) || inside(target, '[role="menu"]')) return null;
  return historyKey(event);
}

export type AppShortcut =
  | "snap"
  | "grid"
  | "present"
  | "palette"
  | "zen"
  | "copyAsPng"
  | "playScene"
  | "playVideo"
  | "sceneBefore"
  | "sceneNext"
  | "turnScene"
  | "band"
  | "chat";

export interface AppShortcutKey {
  key: string;
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/**
 * The chrome's own global chords that pick a shortcut this app advertises but are neither
 * a canvas edit (the engine's `keys.ts`) nor a style pick (`styleShortcut` above) — see
 * `DrawSurface.svelte`'s `onAppShortcut`, which still owns Escape, Ctrl/Cmd+O, Ctrl/Cmd+S,
 * Ctrl/Cmd+Shift+E and `?` directly: those touch the filesystem or a dialog this registry
 * does not describe. `presenting` suppresses Present's own chord while already showing, so
 * the key does not try to re-enter what it is already in.
 *
 * Snap, grid and Present match `code`, the physical key, as the oracle's grid does, not
 * `key`, the character it types: on AZERTY, QWERTZ or Dvorak the apostrophe is elsewhere
 * or nowhere, and on a Mac Option+S types "ß" and Option+P "π". Zen mode takes the letter
 * as well as the place: on a French keyboard the key that says Z is not where the oracle
 * looks (`layoutKeys.test.ts` has every one of these on three keyboards).
 *
 * `target` is the same question `styleShortcut` asks, and the guard is the oracle's:
 * `App.tsx@1118751f:5516` wraps its whole key dispatch in `if (!isInputLike(event.target))`,
 * so no chord of its own fires while a **field** holds the focus. A key typed into a text
 * box or a title is not a shortcut, and Alt+Z least of all — toggling zen mode while a
 * sentence is being typed would take the chrome away mid-word, and the guard on `target`
 * is what stops it.
 *
 * **`overlay` is deliberately NOT guarded here, and naming it is a bug this function once
 * committed.** Two of the chords below are printed beside the main menu's own items
 * (`Alt+S` at `DrawMainMenu.svelte:314`, `Ctrl+Alt+P` at `:256`), the menu is a
 * `role="menu"` rather than a `role="dialog"`, and so `insideOverlay` — which sees
 * `[role="menu"]` — reported those presses as `"overlay"` and this guard returned `null`
 * for them. Both chords were left printing on a key that did nothing, which is the exact
 * failure this module's own `insideDialog` docstring calls worse than printing nothing.
 * Dialogs are still stopped, one level down, by `insideDialog` in `onAppShortcut`; menus
 * are not, on purpose. The guard belongs to fields, and only to fields.
 */
export function appShortcut(
  event: AppShortcutKey,
  presenting: boolean,
  target: KeyTarget = "board",
): AppShortcut | null {
  if (target === "field" || target === "textEditor") return null;
  const mod = event.ctrlKey || event.metaKey;
  // `!presenting` for the same reason as the present chord below: every way out of zen
  // mode is chrome, and presenting hides the chrome — the exit button, the palette, the
  // main menu. A mode that latched on behind a hidden exit button and could only be
  // cleared by the very key that could no longer reach it is a trap, and the house answer
  // is the same as it is for entering presentation twice.
  const isZ = event.code === "KeyZ" || event.key.toLowerCase() === "z";
  if (!mod && event.altKey && isZ && !presenting) return "zen";
  if (!mod && event.altKey && event.code === "KeyS") return "snap";
  // Ours: the timeline (`DrawBand.svelte`). The engine passes every Alt+letter on
  // (`engine/src/host/keys.ts`). Not while presenting, where there is none to show.
  if (!mod && event.altKey && !event.shiftKey && event.code === "KeyB" && !presenting) {
    return "band";
  }
  // Ours: the room's chat. With Shift it is the oracle's Copy as PNG, and with Ctrl/Cmd copy
  // styles, both below or elsewhere: neither is this one's.
  if (!mod && event.altKey && !event.shiftKey && event.code === "KeyC" && !presenting) {
    return "chat";
  }
  // `actionCopyAsPng`'s own `keyTest` (`actionClipboard.tsx@1118751f:250`): C with Alt and
  // Shift. **`!mod` is ours and not the oracle's** — its test has no Ctrl/Cmd condition,
  // and neither does copy styles' (`actionStyles.ts@1118751f:78-79`), so on
  // Ctrl+Alt+Shift+C both match and the oracle's `handleKeyDown` refuses to choose
  // (`actions/manager.tsx@1118751f:114-119`, "Canceling as multiple actions match this
  // shortcut"). Our chain picks the first match instead of filtering, so `!mod` is what
  // keeps Ctrl/Cmd+Alt+C with copy styles. The oracle's answer to the four-key chord is a
  // no-op, and a chord that is printed and does nothing is worse than one that works.
  if (!mod && event.altKey && event.shiftKey && event.code === "KeyC") return "copyAsPng";
  // The keys for a film, ours. While one is presented every key is the presentation's.
  if (!mod && event.altKey && !presenting) {
    if (event.code === "KeyP") return event.shiftKey ? "playVideo" : "playScene";
    if (event.code === "PageUp") return "sceneBefore";
    if (event.code === "PageDown") return "sceneNext";
    if (event.code === "KeyR" && !event.shiftKey) return "turnScene";
  }
  if (mod && event.code === "Quote") return "grid";
  if (mod && event.altKey && event.code === "KeyP" && !presenting) return "present";
  if (mod && (event.key === "/" || (event.shiftKey && event.key.toLowerCase() === "p"))) {
    return "palette";
  }
  return null;
}
