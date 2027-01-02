<script lang="ts">
  /**
   * The drop of glass under the tool in hand, where the chrome's glass is liquid
   * (`glass/liquid.ts`): one drop for the whole bar, a shape of a field of its own, which
   * the field tints and lights and which flows from a tool to the next. The button it lies
   * under gives up its own fill to it (the bar's style says so). Where the glass is not
   * liquid it is not drawn, and each button keeps its fill.
   *
   * It is a child of the bar, which has to be positioned.
   */
  import { tick } from "svelte";
  import { capsule, liquid } from "../glass/liquid.ts";
  import { dropAt, heldBox, type DropBox } from "../glass/drop.ts";

  let {
    bar,
    held,
    field,
  }: {
    /** The bar the drop lies in. */
    bar: HTMLElement | undefined;
    /** Anything that is another value whenever the tool in hand may be somewhere else. */
    held: unknown;
    /** The name of the drop's own field: one a bar. */
    field: string;
  } = $props();

  let box: DropBox | null = $state(null);

  $effect(() => {
    void held;
    const from = bar;
    if (!from) return;
    const place = (): void => {
      box = heldBox(from);
    };
    // After the bar has drawn the change: the class that says which tool is in hand.
    void tick().then(place);
    const watch = new ResizeObserver(place);
    watch.observe(from);
    return () => watch.disconnect();
  });
</script>

{#if box}
  <span
    class="drop"
    aria-hidden="true"
    style:left="{box.left}px"
    style:top="{box.top}px"
    style:width="{box.width}px"
    style:height="{box.height}px"
    use:liquid={{
      field,
      id: "held",
      shape: capsule,
      flow: true,
      tint: "--fill",
      density: 0.9,
      at: dropAt(box),
    }}
  ></span>
{/if}

<style>
  .drop {
    display: none;
    position: absolute;
    pointer-events: none;
  }

  :global(.draw-chrome.liquid) .drop {
    display: block;
  }
</style>
