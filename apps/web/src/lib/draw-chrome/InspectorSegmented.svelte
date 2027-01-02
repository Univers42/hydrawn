<script lang="ts">
  type Option = string | number;

  let {
    options,
    value,
    ariaLabel,
    columns,
    onPick,
  }: {
    /** `title` is what a choice says under a resting pointer, where its label is short. */
    options: Array<{ label: string; value: Option; title?: string }>;
    /** `null` for a mixed selection: nothing is pressed, as nothing is true of all of it. */
    value: Option | null;
    ariaLabel: string;
    /**
     * How many choices to a line, for a row with more than one line holds: they wrap on a
     * grid, each line under the one above. Left out, the choices share one line.
     */
    columns?: number;
    onPick: (value: Option) => void;
  } = $props();

  function holdFocus(event: MouseEvent): void {
    event.preventDefault();
  }
</script>

<div
  class="seg"
  class:wrapped={columns !== undefined}
  style:--columns={columns}
  role="group"
  aria-label={ariaLabel}
>
  {#each options as option (String(option.value))}
    <button
      type="button"
      class:on={option.value === value}
      aria-pressed={option.value === value}
      title={option.title}
      onmousedown={holdFocus}
      onclick={() => onPick(option.value)}
    >
      {option.label}
    </button>
  {/each}
</div>

<style>
  /* A choice of a few: a sunk track, and the chosen one tinted and edged in it. */
  .seg {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: 10px;
    background: var(--track);
  }

  .seg.wrapped {
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
  }

  /* A word is never wider than its cell: the panel has no sideways scroll to give it. */
  .seg.wrapped button {
    min-width: 0;
  }

  button {
    flex: 1;
    height: 26px;
    border: 1px solid transparent;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 500;
    color: var(--ink);
  }

  button:hover:not(.on) {
    background: var(--raised);
  }

  button.on {
    color: var(--accent-text);
    font-weight: 600;
    background: var(--accent-subtle);
    border-color: var(--accent);
  }

  /* A finger's: 26px is a pointer's size, and these stand edge to edge in their track. */
  @media (pointer: coarse) {
    button {
      height: 34px;
    }
  }
</style>
