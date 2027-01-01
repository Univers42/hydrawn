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
    margin-bottom: 14px;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 16px;
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
  }

  /* The key that goes to the row, as a key: at the row's trailing edge. */
  kbd {
    min-width: 16px;
    height: 16px;
    margin-left: auto;
    padding: 0 4px;
    box-sizing: border-box;
    display: inline-grid;
    place-items: center;
    border: 1px solid var(--keycap-edge);
    border-radius: 5px;
    background: var(--keycap);
    font-family: var(--font-mono);
    font-size: 10px;
    font-weight: 600;
    line-height: 1;
  }
</style>
