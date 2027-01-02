<script lang="ts">
  import { liquid } from "../glass/liquid.ts";
  import { cleanName, type ChosenProfile, type CursorShape } from "../realtime/collabProfile.ts";
  import CursorBadge from "./CursorBadge.svelte";
  import { takeFocus } from "./focusHandback.ts";
  import ProfileFields from "./ProfileFields.svelte";

  /**
   * Who this person is to the others on a shared drawing, once they are on it: a chip with
   * their cursor and name, and behind it a small card to change the name, the colour and
   * the cursor's shape. Whoever arrives by a link chose all three in the invitation
   * (`CollabInvite.svelte`); this is where they, and whoever shared the drawing, change
   * their mind. Not a dialog: the board stays usable around it.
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
  let chip = $state<HTMLButtonElement | null>(null);
  let wasOpen = false;

  $effect(() => {
    if (open && !wasOpen) {
      name = profile.name;
      color = profile.color;
      shape = profile.shape;
      queueMicrotask(() => nameInput?.select());
    }
    wasOpen = open;
  });

  function close(chosen: ChosenProfile | null): void {
    open = false;
    onDone(chosen);
    // Back to where it was opened from, so the next key is not lost on `<body>`.
    queueMicrotask(() => {
      if (handBack) handBack();
      else chip?.focus();
      handBack = null;
    });
  }

  let handBack: (() => void) | null = null;

  /** The chip has the focus of its own press, and goes while the card is open. */
  function openCard(): void {
    handBack = takeFocus(chip);
    open = true;
  }

  function done(): void {
    close({ name: cleanName(name) || profile.name, color, shape });
  }

  function onKeydown(event: KeyboardEvent): void {
    // The board's own shortcuts are single letters: nothing typed here may reach them.
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      close(null);
    }
  }
</script>

<div class="collab-profile" class:phone>
  {#if open}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <form
      class="card"
      data-over-board
      aria-label="Your name and cursor"
      onkeydown={onKeydown}
      onsubmit={(event) => {
        event.preventDefault();
        done();
      }}
    >
      <div class="card-head">
        <span class="card-title">How others see you</span>
        <CursorBadge {color} {shape} size={16} />
      </div>

      <ProfileFields
        bind:name
        bind:color
        bind:shape
        bind:nameInput
        placeholder={profile.name}
        idPrefix="collab-profile"
      />

      <div class="actions">
        <button type="button" class="quiet" onclick={() => close(null)}>Cancel</button>
        <button type="submit" class="primary">Done</button>
      </div>
    </form>
  {/if}
  <button
    bind:this={chip}
    type="button"
    class="chip"
    use:liquid={{ field: "me", id: "me", interactive: true }}
    hidden={open}
    aria-label="Your name and cursor: {profile.name}"
    title="Change your name and cursor"
    onclick={openCard}
  >
    <CursorBadge color={profile.color} shape={profile.shape} size={14} />
    <span class="chip-name">{profile.name}</span>
  </button>
</div>

<style>
  .collab-profile {
    position: absolute;
    right: 16px;
    bottom: calc(16px + var(--chrome-bottom, 0px));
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

  /* Who she is here: a capsule of glass, level with the zoom bar across the board. */
  .chip {
    display: flex;
    align-items: center;
    gap: 7px;
    max-width: 200px;
    height: 40px;
    padding: 0 14px 0 12px;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-full);
    background: var(--glass-sheen), var(--glass-clear);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--glass-shadow);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    color: inherit;
    font-size: 12px;
    font-weight: 600;
  }

  .chip[hidden] {
    display: none;
  }

  .chip:hover {
    background: var(--chrome);
  }

  /* Her card is a sheet: there are words to read on it. */
  .card {
    background: var(--chrome);
    border: 1px solid var(--glass-ring);
  }

  .chip-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: min(280px, calc(100vw - 32px));
    padding: 16px;
    border-radius: var(--r-lg);
    box-shadow: var(--glass-shadow-float);
  }

  .card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .card-title {
    font-size: 13px;
    font-weight: 700;
    color: var(--fg-strong);
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .actions button {
    padding: 6px 14px;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 600;
    color: inherit;
  }

  .actions .quiet {
    border-color: transparent;
    background: transparent;
  }

  .actions .quiet:hover {
    background: var(--bg-hover);
  }

  .actions .primary {
    border-color: transparent;
    background: var(--fill);
    color: #ffffff;
  }

  .actions .primary:hover {
    filter: brightness(0.92);
  }
</style>
