<script lang="ts">
  import type { Snippet } from "svelte";

  /** `keyHint`: the key that goes to this row, printed beside its name where there are keys. */
  let {
    label,
    keyHint,
    children,
  }: { label: string; keyHint?: string | undefined; children: Snippet } = $props();
</script>

<!-- `data-label`: how "Go to …" and M find it (`panelPlaces.ts`). -->
<div class="row" data-label={label}>
  <div class="head">
    <span>{label}</span>
    {#if keyHint}<kbd aria-hidden="true">{keyHint}</kbd>{/if}
  </div>
  {@render children()}
</div>

<style>
  .row {
    display: grid;
    gap: 6px;
    margin-bottom: 12px;
  }

  .head {
    display: flex;
    align-items: baseline;
    gap: 6px;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
  }

  kbd {
    padding: 0 4px;
    border: 1px solid var(--line);
    border-radius: 4px;
    font: inherit;
  }
</style>
