<script lang="ts">
  import Icon from "./Icon.svelte";
  import type { IconName } from "./icons.ts";

  let {
    buttons,
  }: {
    buttons: Array<{ label: string; icon: IconName; onPick: () => void }>;
  } = $props();

  function holdFocus(event: MouseEvent): void {
    event.preventDefault();
  }
</script>

<div class="icons">
  {#each buttons as button (button.label)}
    <button
      type="button"
      aria-label={button.label}
      title={button.label}
      onmousedown={holdFocus}
      onclick={button.onPick}
    >
      <Icon name={button.icon} size={14} />
    </button>
  {/each}
</div>

<style>
  /* The same sunk track as a choice of words (`InspectorSegmented.svelte`). */
  .icons {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: 10px;
    background: var(--track);
  }

  button {
    flex: 1;
    height: 26px;
    display: grid;
    place-items: center;
    border: 1px solid transparent;
    border-radius: 8px;
    color: var(--ink);
  }

  button:hover:not(.on) {
    background: var(--raised);
  }

  /* A finger's: 26px is a pointer's size, and these stand edge to edge in their track. */
  @media (pointer: coarse) {
    button {
      height: 34px;
    }
  }
</style>
