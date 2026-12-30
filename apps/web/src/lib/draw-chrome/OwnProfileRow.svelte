<script lang="ts">
  import { readableOn } from "../board/contrast.ts";
  import { cleanName, type ChosenProfile, type CursorShape } from "../realtime/collabProfile.ts";
  import ProfileFields from "./ProfileFields.svelte";

  /**
   * Your own row in a Share dialog: who the others see, and where to change it.
   *
   * Whoever shares a board is never asked who they are — the invitation asks the people
   * they send the link to (`CollabInvite.svelte`) — so the place they come to share from is
   * where they say it. Until they have (`named` false), the row opens already editing, with
   * an empty name: the made-up one is what the others would otherwise see.
   *
   * Used by both builds' dialogs (`DrawShareModal.svelte`, `DrawPublicShareModal.svelte`).
   */
  let {
    profile,
    named = true,
    onProfile,
  }: {
    profile: ChosenProfile;
    /** Whether they have ever chosen a name, here or in the invitation. */
    named?: boolean;
    onProfile?: ((chosen: ChosenProfile) => void) | undefined;
  } = $props();

  let editing = $state(false);
  /** The row opened itself to ask, rather than being asked to: see the Escape below. */
  let unasked = false;
  let draftName = $state("");
  let draftColor = $state("");
  let draftShape = $state<CursorShape>("arrow");
  let draftInput = $state<HTMLInputElement | null>(null);

  function edit(blank: boolean): void {
    unasked = blank;
    draftName = blank ? "" : profile.name;
    draftColor = profile.color;
    draftShape = profile.shape;
    editing = true;
    queueMicrotask(() => (blank ? draftInput?.focus() : draftInput?.select()));
  }

  // Asked once, as the dialog opens, and only of someone who has never said.
  let asked = false;
  $effect(() => {
    if (asked || named || !onProfile) return;
    asked = true;
    edit(true);
  });

  function save(): void {
    onProfile?.({
      name: cleanName(draftName) || profile.name,
      color: draftColor,
      shape: draftShape,
    });
    editing = false;
  }
</script>

<div class="peer-item me">
  <div class="avatar" style:background={profile.color} style:color={readableOn(profile.color)}>
    You
  </div>
  <span class="name">{profile.name} <span class="you">(you)</span></span>
  {#if onProfile && !editing}
    <button type="button" class="text-btn edit" onclick={() => edit(false)}
      >Change name and cursor</button
    >
  {/if}
</div>
{#if editing}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <form
    class="me-edit"
    aria-label="Your name and cursor"
    onkeydown={(event) => {
      // Escape leaves an editing someone opened, not the whole dialog. The question the
      // row put by itself is not theirs to back out of: there, Escape closes the dialog as
      // it would anywhere else in it.
      if (event.key === "Escape" && !unasked) {
        event.preventDefault();
        event.stopPropagation();
        editing = false;
      }
    }}
    onsubmit={(event) => {
      event.preventDefault();
      save();
    }}
  >
    {#if !named}
      <p class="ask">Choose how the others see you.</p>
    {/if}
    <ProfileFields
      bind:name={draftName}
      bind:color={draftColor}
      bind:shape={draftShape}
      bind:nameInput={draftInput}
      placeholder={named ? profile.name : "Your name"}
      idPrefix="share-profile"
    />
    <div class="me-actions">
      <button type="button" class="text-btn" onclick={() => (editing = false)}>Cancel</button>
      <button type="submit" class="save-btn">Save</button>
    </div>
  </form>
{/if}

<style>
  .peer-item {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    padding: 4px 6px;
    border-radius: 8px;
  }

  .avatar {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    color: #ffffff;
    font-size: 11px;
    font-weight: 700;
    display: grid;
    place-items: center;
    flex-shrink: 0;
  }

  .name {
    color: var(--ink);
    font-weight: 500;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .you {
    color: var(--muted);
    font-weight: 400;
  }

  .text-btn {
    border: none;
    background: none;
    padding: 0;
    color: var(--accent-text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    text-decoration: underline;
  }

  .peer-item .edit {
    margin-left: auto;
    flex: none;
    font-size: 12px;
  }

  .me-edit {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin: 2px 0 6px;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
  }

  .ask {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }

  .me-actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 12px;
  }

  .me-actions .text-btn {
    font-size: 12px;
  }

  .save-btn {
    padding: 6px 14px;
    border: none;
    border-radius: 8px;
    background: var(--fill);
    color: #ffffff;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
</style>
