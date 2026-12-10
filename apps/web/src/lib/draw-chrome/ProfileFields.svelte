<script lang="ts">
  import {
    CURSOR_SHAPES,
    NAME_MAX_LENGTH,
    PROFILE_COLORS,
    SHAPE_ORDER,
    type CursorShape,
  } from "../realtime/collabProfile.ts";

  /**
   * The three things a person chooses about themselves on a shared drawing — a name, a
   * cursor colour and a cursor shape — as fields. It edits what it is bound to and decides
   * nothing: the invitation (`CollabInvite.svelte`) and the card behind the name chip
   * (`CollabProfile.svelte`) each say what a choice means.
   */
  let {
    name = $bindable(""),
    color = $bindable(""),
    shape = $bindable<CursorShape>("arrow"),
    nameInput = $bindable<HTMLInputElement | null>(null),
    placeholder = "Your name",
    /** Distinguishes the labels' ids where two sets of fields are on one page. */
    idPrefix = "profile",
  }: {
    name?: string;
    color?: string;
    shape?: CursorShape;
    nameInput?: HTMLInputElement | null;
    placeholder?: string;
    idPrefix?: string;
  } = $props();

  /** Arrow keys move through a radio group, as they do through native radios. */
  function onRadioKey<T>(event: KeyboardEvent, options: readonly T[], current: T): T | null {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return null;
    event.preventDefault();
    const at = options.indexOf(current);
    const next = options[(at + step + options.length) % options.length] ?? current;
    const group = (event.currentTarget as HTMLElement).parentElement;
    queueMicrotask(() =>
      group?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus(),
    );
    return next;
  }
</script>

<div class="fields">
  <label class="field">
    <span class="legend">Name</span>
    <input
      bind:this={nameInput}
      bind:value={name}
      type="text"
      maxlength={NAME_MAX_LENGTH}
      autocomplete="nickname"
      autocapitalize="words"
      spellcheck="false"
      enterkeyhint="done"
      {placeholder}
    />
  </label>

  <div class="field">
    <span class="legend" id="{idPrefix}-color">Colour</span>
    <div class="swatches" role="radiogroup" aria-labelledby="{idPrefix}-color">
      {#each PROFILE_COLORS as option, index (option)}
        <button
          type="button"
          class="swatch"
          class:selected={option === color}
          style:--swatch={option}
          role="radio"
          aria-checked={option === color}
          aria-label="Colour {index + 1}"
          tabindex={option === color || (!PROFILE_COLORS.includes(color) && index === 0) ? 0 : -1}
          onclick={() => (color = option)}
          onkeydown={(event) => {
            const next = onRadioKey(event, PROFILE_COLORS, color);
            if (next) color = next;
          }}
        ></button>
      {/each}
    </div>
  </div>

  <div class="field">
    <span class="legend" id="{idPrefix}-shape">Cursor</span>
    <div class="shapes" role="radiogroup" aria-labelledby="{idPrefix}-shape">
      {#each SHAPE_ORDER as option (option)}
        <button
          type="button"
          class="shape"
          class:selected={option === shape}
          role="radio"
          aria-checked={option === shape}
          aria-label={CURSOR_SHAPES[option].label}
          title={CURSOR_SHAPES[option].label}
          tabindex={option === shape ? 0 : -1}
          onclick={() => (shape = option)}
          onkeydown={(event) => {
            const next = onRadioKey(event, SHAPE_ORDER, shape);
            if (next) shape = next;
          }}
        >
          <svg viewBox="0 0 16 16" width="18" height="18" fill={color} aria-hidden="true">
            <path d={CURSOR_SHAPES[option].path} stroke="#ffffff" stroke-width="1.5" />
          </svg>
        </button>
      {/each}
    </div>
  </div>
</div>

<style>
  .fields {
    display: flex;
    flex-direction: column;
    gap: 14px;
    text-align: left;
    container-type: inline-size;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .legend {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--muted);
  }

  input {
    width: 100%;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
  }

  input::placeholder {
    color: var(--muted);
  }

  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
    background: var(--surface);
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .swatches {
    display: grid;
    grid-template-columns: repeat(12, 22px);
    justify-content: space-between;
    gap: 8px 0;
  }

  /* Twelve across does not fit the card behind the chip, or a small phone: two rows. */
  @container (max-width: 325px) {
    .swatches {
      grid-template-columns: repeat(6, 22px);
    }
  }

  .swatch {
    width: 22px;
    height: 22px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--swatch);
    transition: transform var(--transition);
  }

  .swatch:hover:not(.selected) {
    transform: scale(1.12);
  }

  .swatch.selected {
    box-shadow:
      0 0 0 2px var(--surface),
      0 0 0 4px var(--swatch);
  }

  .shapes {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 2px;
    padding: 2px;
    border-radius: 9px;
    background: var(--bg);
  }

  .shape {
    display: grid;
    place-items: center;
    height: 32px;
    padding: 0;
    border: none;
    border-radius: 7px;
    background: transparent;
  }

  .shape svg {
    overflow: visible;
  }

  .shape:hover:not(.selected) {
    background: var(--bg-hover);
  }

  /* A ring as well as the lighter ground: in the dark theme the two greys are close. */
  .shape.selected {
    background: var(--surface);
    box-shadow:
      var(--shadow-sm),
      inset 0 0 0 1.5px var(--accent);
  }

  @media (prefers-reduced-motion: reduce) {
    .swatch {
      transition: none;
    }
  }
</style>
