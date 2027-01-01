<script lang="ts">
  /**
   * How large a text is: S, M, L and XL, the oracle's (`actionProperties.tsx@1118751f:
   * 999-1141`), and any size typed, which is ours — there it is the Ctrl+Shift+< and >
   * steps alone.
   *
   * The number and the words after it are the engine's, as the Width row's are: in a scene
   * it counts pixels of the video. The four are names and not numbers: M is M wherever she
   * writes, and what it comes to there is the engine's to say (`StylePatch.fontSizeKey`).
   */
  import type { DrawEngine } from "@osionos/draw-engine/engine";
  import type { SelectionStyle } from "@osionos/draw-engine/types";
  import InspectorRow from "./InspectorRow.svelte";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import { DRAW_WORDS } from "./drawWords.ts";
  import { FONT_SIZES } from "./inspector.ts";
  import { readFontSize } from "./fonts.ts";
  import { numberField } from "./numberField.ts";
  import { FONT_SIZE_FIELD, sizeSays, widthShown } from "./penOptions.ts";

  let {
    summary,
    run,
  }: {
    summary: SelectionStyle;
    /** Runs an engine action and reads the panel back. */
    run: (action: (engine: DrawEngine) => void) => void;
  } = $props();

  const says = $derived(sizeSays(summary.fontSize, summary.fontSizeUnit));
  const shown = $derived(widthShown(summary.fontSize));

  function typed(event: Event & { currentTarget: HTMLInputElement }): void {
    const size = readFontSize(event.currentTarget.value);
    if (size !== null) run((e) => e.setFontSize(size));
  }
</script>

<InspectorRow label={`${DRAW_WORDS.fontSize.label} — ${says}`}>
  <div class="sizes">
    <InspectorSegmented
      ariaLabel={DRAW_WORDS.fontSize.sizes}
      options={FONT_SIZES}
      value={summary.fontSizeKey}
      onPick={(value) => run((e) => e.setFontSizeKey(Number(value)))}
    />
    <input
      type="text"
      use:numberField={{ ...FONT_SIZE_FIELD, shown }}
      aria-label={DRAW_WORDS.fontSize.typed}
      value={shown}
      onchange={typed}
    />
  </div>
</InspectorRow>

<style>
  .sizes {
    display: grid;
    gap: 4px;
  }

  input {
    width: 100%;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
  }
</style>
