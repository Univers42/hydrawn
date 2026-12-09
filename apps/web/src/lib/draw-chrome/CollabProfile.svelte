<script lang="ts">
  import {
    CURSOR_SHAPES,
    NAME_MAX_LENGTH,
    PROFILE_COLORS,
    SHAPE_ORDER,
    cleanName,
    type ChosenProfile,
    type CursorShape,
  } from "../realtime/collabProfile.ts";

  /**
   * Who this person is to the others on a shared drawing: a chip with their name and
   * cursor, and behind it a small card to change the name, the colour and the cursor's
   * shape. The card opens by itself the first time someone joins a shared drawing, and
   * is not a dialog: the board stays usable around it, so a room of a hundred people is
   * not a hundred people stuck behind a form.
   *
   * What is chosen is the page's to keep and announce (`onDone`); this only edits a draft.
   */
  let {
    profile,
    open = $bindable(false),
    phone = false,
    onDone,
  }: {
    profile: ChosenProfile;
    open?: boolean;
    phone?: boolean;
    /** The card closed: with what was chosen, or null if it was dismissed unchanged. */
    onDone: (chosen: ChosenProfile | null) => void;
  } = $props();

  let name = $state("");
  let color = $state("");
  let shape = $state<CursorShape>("arrow");
  let nameInput = $state<HTMLInputElement | null>(null);
  let wasOpen = false;
  /**
   * Whether the person asked for the card. Opened by itself it takes no focus: someone
   * who has just arrived may already be reaching for a shortcut, and a key meant for the
   * board must not land in a name field they have not looked at yet.
   */
  let asked = false;

  $effect(() => {
    if (open && !wasOpen) {
      name = profile.name;
      color = profile.color;
      shape = profile.shape;
      if (asked) queueMicrotask(() => nameInput?.select());
      asked = false;
    }
    wasOpen = open;
  });

  function done(): void {
    open = false;
    onDone({ name: cleanName(name) || profile.name, color, shape });
  }

  function dismiss(): void {
    open = false;
    onDone(null);
  }

  function onKeydown(event: KeyboardEvent): void {
    // The board's own shortcuts are single letters: nothing typed here may reach them.
    event.stopPropagation();
    if (event.key === "Enter") {
      event.preventDefault();
      done();
    } else if (event.key === "Escape") {
      event.preventDefault();
      dismiss();
    }
  }
</script>

<div class="collab-profile" class:phone>
  {#if open}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <form
      class="card"
      aria-label="Your name and cursor"
      onkeydown={onKeydown}
      onsubmit={(event) => {
        event.preventDefault();
        done();
      }}
    >
      <label class="field">
        <span class="legend">Your name</span>
        <input
          bind:this={nameInput}
          bind:value={name}
          type="text"
          maxlength={NAME_MAX_LENGTH}
          autocomplete="nickname"
          spellcheck="false"
          placeholder={profile.name}
        />
      </label>

      <div class="field">
        <span class="legend" id="collab-profile-color">Cursor colour</span>
        <div class="swatches" role="radiogroup" aria-labelledby="collab-profile-color">
          {#each PROFILE_COLORS as option (option)}
            <button
              type="button"
              class="swatch"
              class:selected={option === color}
              style:background={option}
              role="radio"
              aria-checked={option === color}
              aria-label={option}
              onclick={() => (color = option)}
            ></button>
          {/each}
        </div>
      </div>

      <div class="field">
        <span class="legend" id="collab-profile-shape">Cursor shape</span>
        <div class="shapes" role="radiogroup" aria-labelledby="collab-profile-shape">
          {#each SHAPE_ORDER as option (option)}
            <button
              type="button"
              class="shape"
              class:selected={option === shape}
              role="radio"
              aria-checked={option === shape}
              aria-label={CURSOR_SHAPES[option].label}
              title={CURSOR_SHAPES[option].label}
              onclick={() => (shape = option)}
            >
              <svg viewBox="0 0 16 16" width="20" height="20" fill={color} aria-hidden="true">
                <path d={CURSOR_SHAPES[option].path} stroke="#ffffff" stroke-width="1.5" />
              </svg>
            </button>
          {/each}
        </div>
      </div>

      <div class="actions">
        <button type="button" class="quiet" onclick={dismiss}>Not now</button>
        <button type="submit" class="primary">Done</button>
      </div>
    </form>
  {:else}
    <button
      type="button"
      class="chip"
      aria-label="Your name and cursor: {profile.name}"
      title="Change your name and cursor"
      onclick={() => {
        asked = true;
        open = true;
      }}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" fill={profile.color} aria-hidden="true">
        <path d={CURSOR_SHAPES[profile.shape].path} stroke="#ffffff" stroke-width="1.5" />
      </svg>
      <span class="chip-name">{profile.name}</span>
    </button>
  {/if}
</div>

<style>
  .collab-profile {
    position: absolute;
    right: 16px;
    bottom: 16px;
    z-index: 90;
    font-size: 13px;
    color: var(--ink);
  }

  /* A phone's bottom edge is its tool dock: the chip sits under the header instead. */
  .collab-profile.phone {
    top: 60px;
    right: 10px;
    bottom: auto;
  }

  svg {
    flex: none;
    overflow: visible;
  }

  .chip,
  .card {
    background: var(--surface);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-md);
    border-radius: var(--radius);
    backdrop-filter: blur(12px);
  }

  .chip {
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 200px;
    padding: 6px 10px;
    color: inherit;
    font-size: 12px;
    font-weight: 600;
  }

  .chip-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(264px, calc(100vw - 32px));
    padding: 14px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .legend {
    font-size: 11px;
    font-weight: 600;
    opacity: 0.7;
  }

  input {
    padding: 7px 9px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
  }

  input:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .swatches {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 6px;
  }

  .swatch {
    aspect-ratio: 1;
    border-radius: 50%;
    border: 2px solid transparent;
  }

  .swatch.selected {
    border-color: var(--surface);
    box-shadow: 0 0 0 2px var(--ink);
  }

  .shapes {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 6px;
  }

  .shape {
    display: grid;
    place-items: center;
    aspect-ratio: 1;
    border: 1px solid var(--line);
    border-radius: 6px;
  }

  .shape.selected {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .actions button {
    padding: 6px 12px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 600;
    color: inherit;
  }

  .actions .primary {
    background: var(--accent);
    color: #ffffff;
  }

  .actions .primary:hover {
    filter: brightness(1.08);
  }
</style>
