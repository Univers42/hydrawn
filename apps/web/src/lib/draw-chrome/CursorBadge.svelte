<script lang="ts">
  import { CURSOR_SHAPES, type CursorShape } from "../realtime/collabProfile.ts";

  /**
   * A cursor as the others see it: the shape in its colour, and the name beside it. The
   * same drawing as `PeerCursors.svelte`'s, for the places that show someone their own.
   */
  let {
    color,
    shape,
    name = "",
    size = 20,
  }: {
    color: string;
    shape: CursorShape;
    /** Empty draws the cursor alone. */
    name?: string;
    size?: number;
  } = $props();
</script>

<span class="cursor-badge" aria-hidden="true">
  <svg viewBox="0 0 16 16" width={size} height={size} fill={color}>
    <path d={CURSOR_SHAPES[shape].path} stroke="#ffffff" stroke-width="1.5" />
  </svg>
  {#if name}
    <span class="tag" style:background={color}>{name}</span>
  {/if}
</span>

<style>
  .cursor-badge {
    display: inline-flex;
    align-items: flex-start;
    min-width: 0;
  }

  svg {
    flex: none;
    overflow: visible;
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.28));
  }

  .tag {
    margin: 12px 0 0 4px;
    padding: 2px 8px;
    border-radius: 999px;
    color: #ffffff;
    font-size: 11px;
    font-weight: 600;
    line-height: 16px;
    letter-spacing: 0.01em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
  }
</style>
