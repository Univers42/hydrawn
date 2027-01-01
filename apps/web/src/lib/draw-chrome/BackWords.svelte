<script lang="ts">
  import { appShortcut, historyKey } from "./shortcuts.ts";
  import { rootOf } from "./shadowRoot.ts";
  import { giveKeysBack } from "./textEditor.ts";

  /**
   * Words on the back of a scene, read and written in the same field: what is said over it,
   * which is the Script section's sentence (`PanelScript.svelte`), or what it shows.
   *
   * The Script section's rules, but for two. Enter keeps the sentence and stays in it. Ctrl+Z is the
   * typing's until there is none left to take back, then the board's. Escape **keeps the
   * words** and leaves, as it does in a text on the board; the next one turns the card back.
   * And a card that is turned, or gone from the screen, keeps what was typed on it.
   */
  let {
    id,
    note,
    label,
    placeholder,
    describedBy,
    lines = false,
    writing,
    onWriting,
    onTyped,
    onNote,
    onTurn,
    onHistory,
  }: {
    /** The scene's. */
    id: string;
    note: string;
    label: string;
    placeholder: string;
    describedBy: string | undefined;
    /** On as many lines as she likes: Enter is one more. */
    lines?: boolean;
    /** The field has the pointer: until then a press on it is the board's to place. */
    writing: boolean;
    onWriting: (on: boolean) => void;
    /** A letter went in: it has to be in sight. */
    onTyped: () => void;
    onNote: (id: string, note: string) => void;
    onTurn: () => void;
    onHistory: (step: "undo" | "redo") => void;
  } = $props();

  /** The engine cuts a sentence there (`MAX_NOTE_UNITS`). */
  const LONGEST = 10_000;

  /**
   * Nothing in the field. The question that asks for words is there only then: Chromium sets
   * a field that has one from the left, `dir="auto"` or not, whatever is written in it.
   */
  let blank = $state(true);

  /** Something typed since the sentence was last kept. */
  let typed = false;
  let focused = false;

  /**
   * The scene, its words and where they are kept, as they last were. Of the field's own: a
   * card that is turned takes the field away, which loses the focus as it goes, and there is
   * no asking then what the card was given.
   */
  let last = { id: "", note: "", onNote: (_id: string, _note: string): void => {} };

  function keep(field: HTMLTextAreaElement): void {
    const changed = typed && field.value !== last.note;
    // First: what is written comes back as the scene's words, and the field takes those.
    typed = false;
    if (changed) last.onNote(last.id, field.value);
  }

  /** The field says what the scene says, except while something is being typed in it. */
  function says(field: HTMLTextAreaElement, shown: string) {
    field.value = shown;
    blank = shown === "";
    last = { id, note: shown, onNote };
    return {
      update(next: string) {
        last = { id, note: next, onNote };
        if (!typed && field.value !== next) field.value = next;
        blank = field.value === "";
      },
      // Turned, zoomed away or panned out of sight with words in it: they are kept.
      // Not every browser says `blur` of a field that is taken off the page.
      destroy() {
        keep(field);
        if (focused) onWriting(false);
      },
    };
  }

  function onKeydown(event: KeyboardEvent & { currentTarget: HTMLTextAreaElement }): void {
    const field = event.currentTarget;
    // Enter and Escape are an accent's or a character's own while one is being composed.
    if (event.isComposing) return;
    const step = field.value === note ? historyKey(event) : null;
    if (step !== null && !(step === "redo" && typed)) {
      typed = false;
      onHistory(step);
    } else if (event.key === "Enter" && lines) {
      return;
    } else if (event.key === "Enter") {
      keep(field);
    } else if (event.key === "Escape") {
      keep(field);
      giveKeysBack(rootOf(field));
    } else if (appShortcut(event, false) === "turnScene") {
      keep(field);
      giveKeysBack(rootOf(field));
      onTurn();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  /** What the field has no use for zooms and pans the board, as over the rest of the card. */
  function onWheel(event: WheelEvent & { currentTarget: HTMLTextAreaElement }): void {
    const field = event.currentTarget;
    if (!event.ctrlKey && !event.metaKey && field.scrollHeight > field.clientHeight) return;
    event.preventDefault();
    rootOf(field)
      .querySelector(".canvas-host canvas")
      ?.dispatchEvent(new WheelEvent(event.type, event));
  }
</script>

<textarea
  dir="auto"
  class:writing
  maxlength={LONGEST}
  aria-label={label}
  aria-describedby={describedBy}
  placeholder={blank ? placeholder : undefined}
  use:says={note}
  onfocus={() => {
    focused = true;
    onWriting(true);
  }}
  onblur={(event) => {
    focused = false;
    keep(event.currentTarget);
    // Read again from its beginning, wherever in it she was.
    event.currentTarget.scrollTop = 0;
    onWriting(false);
  }}
  oninput={(event) => {
    typed = true;
    blank = event.currentTarget.value === "";
    onTyped();
  }}
  onkeydown={onKeydown}
  onwheel={onWheel}
></textarea>

<style>
  textarea {
    flex: 3 1 0;
    min-height: 0;
    width: 100%;
    margin: 0;
    padding: 0;
    border: none;
    outline: none;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--words, 20px);
    line-height: 1.4;
    resize: none;
    overflow: hidden;
    pointer-events: none;
    touch-action: pan-y;
  }

  textarea.writing {
    overflow-y: auto;
    pointer-events: auto;
  }

  /* Longer than its card (`SceneBacks.svelte` › `settle`): the last line goes out of sight. */
  textarea:global([data-more]):not(.writing) {
    mask-image: linear-gradient(to bottom, #000 calc(100% - 2.6em), transparent);
  }

  textarea::placeholder {
    color: var(--paper-muted);
    opacity: 1;
  }
</style>
