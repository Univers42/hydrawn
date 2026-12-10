<script lang="ts">
  import { onMount } from "svelte";
  import { cleanName, type ChosenProfile, type CursorShape } from "../realtime/collabProfile.ts";
  import CursorBadge from "./CursorBadge.svelte";
  import ProfileFields from "./ProfileFields.svelte";
  import { takeFocus } from "./focusHandback.ts";

  /**
   * The greeting someone gets when they open a shared link: that they were invited, to
   * what, and who they want to be to the others — a name, a cursor colour and a cursor
   * shape — before they join.
   *
   * It is a dialog, and the board is not joined until it is answered: nobody in the room
   * sees a stranger with a made-up name arrive and rename themselves a moment later. The
   * drawing is already behind it, so there is something to look at while choosing.
   *
   * There is one way out, and it is in. Escape does nothing here: a dialog that closed
   * onto a board they are not on would be a board that looks live and is not.
   */
  let {
    title,
    profile,
    onJoin,
  }: {
    /** The drawing's name. */
    title: string;
    /** What they chose last time in this browser; an empty name if they never did. */
    profile: ChosenProfile;
    onJoin: (chosen: ChosenProfile) => void;
  } = $props();

  // The starting values only: from here on it is what they choose.
  // svelte-ignore state_referenced_locally
  let name = $state(profile.name);
  // svelte-ignore state_referenced_locally
  let color = $state(profile.color);
  // svelte-ignore state_referenced_locally
  let shape = $state<CursorShape>(profile.shape);

  let card = $state<HTMLFormElement | null>(null);
  let nameInput = $state<HTMLInputElement | null>(null);
  let handBack: (() => void) | null = null;

  const named = $derived(cleanName(name));

  onMount(() => {
    handBack = takeFocus(nameInput);
    nameInput?.select();
  });

  function join(): void {
    if (!named) {
      nameInput?.focus();
      return;
    }
    onJoin({ name: named, color, shape });
    handBack?.();
  }

  function onKeydown(event: KeyboardEvent): void {
    // The board's own shortcuts are single letters: nothing typed here may reach them.
    event.stopPropagation();
    // Enter joins from anywhere in the dialog. On a colour or a cursor it would otherwise
    // press that button again, and the one key everybody tries would do nothing.
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      join();
      return;
    }
    if (event.key !== "Tab" || !card) return;
    // The focus stays in the dialog: behind it is a board they have not joined.
    const stops = Array.from(
      card.querySelectorAll<HTMLElement>('input, button:not([disabled]):not([tabindex="-1"])'),
    );
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (!first || !last) return;
    const at = card.getRootNode() as Document | ShadowRoot;
    if (event.shiftKey && at.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && at.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
</script>

<div
  class="invite-backdrop"
  role="dialog"
  aria-modal="true"
  aria-labelledby="invite-title"
  aria-describedby="invite-lead"
>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <form
    class="invite-card"
    bind:this={card}
    onkeydown={onKeydown}
    onsubmit={(event) => {
      event.preventDefault();
      join();
    }}
  >
    <div class="stage" style:--you={color}>
      <CursorBadge {color} {shape} name={named || "You"} size={26} />
    </div>

    <h2 id="invite-title">You’re invited</h2>
    <p id="invite-lead" class="lead">
      Join <strong>{title}</strong> and draw together, live. Choose how the others see you.
    </p>

    <ProfileFields bind:name bind:color bind:shape bind:nameInput idPrefix="invite" />

    <button type="submit" class="join" aria-disabled={!named}>Join the board</button>
    <p class="note">
      {#if named}
        No account needed. You can change this later from your name, in the corner.
      {:else}
        Enter a name to join. No account needed.
      {/if}
    </p>
  </form>
</div>

<style>
  .invite-backdrop {
    position: fixed;
    inset: 0;
    z-index: 120;
    display: grid;
    place-items: center;
    padding: 16px;
    overflow-y: auto;
    /* Light enough to see there is a drawing behind, and that it is the one they were sent. */
    background: color-mix(in srgb, var(--canvas) 45%, transparent);
    backdrop-filter: blur(5px);
    animation: invite-fade 0.18s ease-out;
  }

  .invite-card {
    width: min(380px, 100%);
    padding: 24px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 18px;
    box-shadow: var(--shadow-lg);
    text-align: center;
    animation: invite-rise 0.22s cubic-bezier(0.2, 0.9, 0.3, 1);
  }

  /* Where their cursor is shown as the others will see it, on a wash of its colour. */
  .stage {
    display: grid;
    place-items: center;
    height: 84px;
    padding: 0 16px 10px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--you) 12%, var(--surface));
    transition: background var(--transition);
    overflow: hidden;
  }

  h2 {
    margin: 4px 0 0;
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--fg-strong);
  }

  .lead {
    margin: -8px 0 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--muted);
    overflow-wrap: anywhere;
  }

  .lead strong {
    color: var(--ink);
    font-weight: 600;
  }

  .join {
    margin-top: 4px;
    padding: 10px 16px;
    border: none;
    border-radius: 10px;
    background: var(--accent);
    color: #ffffff;
    font-size: 14px;
    font-weight: 600;
  }

  .join:hover {
    filter: brightness(1.06);
  }

  .join:active {
    filter: brightness(0.96);
  }

  .join[aria-disabled="true"] {
    opacity: 0.5;
    cursor: default;
    filter: none;
  }

  .join:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .note {
    margin: -6px 0 0;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  @keyframes invite-fade {
    from {
      opacity: 0;
    }
  }

  @keyframes invite-rise {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.98);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .invite-backdrop,
    .invite-card {
      animation: none;
    }

    .stage {
      transition: none;
    }
  }
</style>
