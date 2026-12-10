<script lang="ts">
  import { CURSOR_SHAPES, type CursorShape } from "../realtime/collabProfile.ts";

  /**
   * One cursor, drawn the one way everywhere it appears: on the board for a peer
   * (`PeerCursors.svelte`), in the picker (`ProfileFields.svelte`) and beside a name
   * (`CursorBadge.svelte`).
   *
   * The body is drawn twice — outlined in white, then filled — so the parts of a paw or a
   * rocket share one outline instead of each carrying its own across the others.
   */
  let {
    shape,
    color,
    size = 22,
    pinned = false,
  }: {
    shape: CursorShape;
    color: string;
    size?: number;
    /** Put the cursor's hotspot, not its box's corner, at the point it is placed at. */
    pinned?: boolean;
  } = $props();

  const art = $derived(CURSOR_SHAPES[shape]);
  const scale = $derived(size / 24);
</script>

<svg
  class="cursor-glyph"
  data-shape={shape}
  viewBox="0 0 24 24"
  width={size}
  height={size}
  aria-hidden="true"
  style:margin={pinned ? `${-art.hotspot[1] * scale}px 0 0 ${-art.hotspot[0] * scale}px` : null}
>
  <g transform={art.rotate ? `rotate(${art.rotate} 12 12)` : null}>
    <g fill="#ffffff" stroke="#ffffff" stroke-width="3.2" stroke-linejoin="round">
      {#each art.body as d, i (i)}<path {d} />{/each}
    </g>
    <g fill={color}>
      {#each art.body as d, i (i)}<path {d} />{/each}
    </g>
    {#each art.details ?? [] as detail, i (i)}
      <path
        d={detail.d}
        fill={detail.fill === "body" ? color : (detail.fill ?? "none")}
        stroke={detail.stroke ?? null}
        stroke-width={detail.width ?? null}
        stroke-linecap="round"
      />
    {/each}
  </g>
</svg>

<style>
  .cursor-glyph {
    flex: none;
    overflow: visible;
  }
</style>
