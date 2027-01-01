<script lang="ts">
  import { onDestroy } from "svelte";
  import { choiceForKey, initials, pickedByMouse, Pointing } from "./choiceRow.ts";
  import { rootOf } from "./shadowRoot.ts";
  import { giveKeysBack } from "./textEditor.ts";

  /**
   * One row of choices that can be seen before one is taken (`choiceRow.ts` has the
   * rules): a radio group with one Tab stop, on the choice in force.
   *
   * Three marks, told apart without colour: the one in force is filled and bordered, the
   * one being tried has a dashed edge, and the focus is the ring.
   */
  type Option = string | number;

  let {
    options,
    value,
    ariaLabel,
    id,
    columns,
    trying = null,
    still = false,
    onTry,
    onLeave,
    onKeep,
  }: {
    options: ReadonlyArray<{ label: string; value: Option }>;
    /** The choice in force; `null` when what is selected does not agree. */
    value: Option | null;
    ariaLabel: string;
    /** The row's own name in the page: `Choice.row`. */
    id: string;
    /** How many choices to a line; left out, they share one. */
    columns?: number | undefined;
    /** The choice of this row being shown and not kept. */
    trying?: Option | null;
    /** What is shown is a still picture. */
    still?: boolean;
    onTry: (value: Option, by: "mouse" | "keys") => void;
    /** It is tried no longer: the mouse left the row, or the focus or Escape did. */
    onLeave: (by: "mouse" | "keys") => void;
    onKeep: (value: Option) => void;
  } = $props();

  let row: HTMLDivElement | undefined = $state();
  /** The choice the focus is on. */
  let focused = $state<number | null>(null);

  const letters = $derived(initials(options.map((option) => option.label)));
  const inForce = $derived(options.findIndex((option) => option.value === value));
  /** Where Tab comes in: the choice in force, or the first when none is. */
  const home = $derived(Math.max(0, inForce));

  const pointing = new Pointing({
    after: (run, ms) => window.setTimeout(run, ms),
    cancel: (timer) => window.clearTimeout(timer),
    show: (index) => {
      const option = options[index];
      if (option) tryOne(option.value, "mouse");
    },
    leave: () => leave("mouse"),
    still: () => still,
  });

  /**
   * A choice of this row was the last one tried. Kept here because a row goes when what it
   * is about does, and what it was given can no longer be asked by then.
   */
  let triedHere = false;

  function tryOne(option: Option, by: "mouse" | "keys"): void {
    triedHere = true;
    onTry(option, by);
  }

  function leave(by: "mouse" | "keys"): void {
    triedHere = false;
    onLeave(by);
  }

  onDestroy(() => {
    pointing.settle();
    if (triedHere) leave("keys");
  });

  const buttonAt = (index: number): HTMLElement | null =>
    row?.querySelectorAll<HTMLElement>('[role="radio"]')[index] ?? null;

  /** The panel's buttons never take the focus from a press: the keys stay the board's. */
  function hold(event: MouseEvent): void {
    event.preventDefault();
  }

  function keep(option: Option): void {
    pointing.settle();
    triedHere = false;
    onKeep(option);
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      const wasTrying = trying !== null;
      // In a popover the second Escape is the popover's, which shuts and gives the focus
      // back itself.
      if (!wasTrying && row?.closest("[popover]")) return;
      event.preventDefault();
      event.stopPropagation();
      if (wasTrying) {
        leave("keys");
        buttonAt(home)?.focus();
      } else giveKeysBack(rootOf(row));
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.stopPropagation();
      // The button's own click keeps the choice. Held down, Enter would click it on and on.
      if (event.repeat) event.preventDefault();
      return;
    }
    const at = focused ?? home;
    const next = choiceForKey(event, at, letters, columns);
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    if (next === at) return;
    pointing.settle();
    buttonAt(next)?.focus();
    const option = options[next];
    if (option) tryOne(option.value, "keys");
  }

  /** An arrow pressed on the board after a click here; a row that is gone has none. */
  function goOn(event: KeyboardEvent): void {
    if (row?.isConnected && row.getClientRects().length > 0) onkeydown(event);
  }

  function onfocusout(event: FocusEvent): void {
    const to = event.relatedTarget;
    if (to instanceof Element && row?.contains(to)) return;
    focused = null;
    // On its way to "Show it" or Undo, which speak of what is being tried.
    if (to instanceof Element && to.closest("[data-preview-line]")) return;
    if (triedHere) leave("keys");
  }
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div
  bind:this={row}
  class="choices"
  class:wrapped={columns !== undefined}
  style:--columns={columns}
  role="radiogroup"
  aria-label={ariaLabel}
  data-choices={letters}
  data-row={id}
  {onkeydown}
  {onfocusout}
  onpointerleave={(event) => {
    if (event.pointerType === "mouse") pointing.out();
  }}
>
  {#each options as option, index (String(option.value))}
    <button
      type="button"
      role="radio"
      class:on={index === inForce}
      class:tried={trying !== null && option.value === trying}
      aria-checked={index === inForce}
      tabindex={index === (focused ?? home) ? 0 : -1}
      onmousedown={hold}
      onfocus={() => (focused = index)}
      onpointerenter={(event) => {
        if (event.pointerType === "mouse") pointing.over(index);
      }}
      onclick={(event) => {
        keep(option.value);
        if (event.detail > 0) pickedByMouse(goOn);
      }}
    >
      {option.label}
    </button>
  {/each}
</div>

<style>
  .choices {
    display: flex;
    gap: 4px;
  }

  .choices.wrapped {
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
  }

  /* A word is never wider than its cell: the panel has no sideways scroll to give it. */
  .choices.wrapped button {
    min-width: 0;
  }

  button {
    flex: 1;
    height: 30px;
    border-radius: var(--r-sm);
    font-size: 12px;
    border: 1px solid transparent;
    background: var(--track);
  }

  button.on {
    color: var(--accent-text);
    background: var(--accent-subtle);
    border-color: var(--accent);
  }

  button.tried {
    border: 2px dashed var(--ink);
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
</style>
