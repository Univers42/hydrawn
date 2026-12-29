/**
 * The strip of steps at the top of the board tab: Script, Look, Pictures, Voice,
 * Download. A step is not a page — it **opens one section of the panel and folds the
 * others**, so the one panel reads as the order a video is made in
 * (`draw-chrome/panelTabs.ts`).
 *
 * A step is offered only when the section it opens is drawn. Two of the five have no
 * section yet (`look`, `voice`): the strip shows three until they do, and whoever builds
 * one adds its id to `PANEL_SECTIONS`, draws its `PanelSection` in the board tab and names
 * it in the list the strip is given — nothing here changes.
 *
 * Pure: the folded sections in, the folded sections out.
 */

export type VideoStepId = "script" | "look" | "pictures" | "voice" | "download";

export interface VideoStep {
  id: VideoStepId;
  /** The panel section it opens (`PanelSectionId`, once that section exists). */
  section: string;
}

/** The five steps, in the order a video is made. */
export const VIDEO_STEPS: readonly VideoStep[] = [
  { id: "script", section: "script" },
  { id: "look", section: "look" },
  { id: "pictures", section: "scenes" },
  { id: "voice", section: "voice" },
  { id: "download", section: "video" },
];

/** The steps whose section the board tab draws, in order. */
export function stepsOnOffer(drawn: readonly string[]): VideoStep[] {
  return VIDEO_STEPS.filter((step) => drawn.includes(step.section));
}

/**
 * The sections folded once `step` is opened: its own is not, and every other step's is.
 * A section that is no step's — the chat — is left as she had it.
 */
export function openStep<Section extends string>(
  collapsed: readonly Section[],
  step: VideoStepId,
  drawn: readonly Section[],
): Section[] {
  const steps = stepsOnOffer(drawn);
  const mine = steps.find((each) => each.id === step)?.section;
  if (mine === undefined) return [...collapsed];
  const others = steps.filter((each) => each.id !== step).map((each) => each.section);
  const kept = collapsed.filter((section) => section !== mine && !others.includes(section));
  return [...kept, ...drawn.filter((section) => others.includes(section))];
}

/**
 * The step she is on: the one whose section is open while every other step's is folded.
 * `null` when she has opened or folded sections by hand into anything else.
 */
export function currentStep(
  collapsed: readonly string[],
  drawn: readonly string[],
): VideoStepId | null {
  const open = stepsOnOffer(drawn).filter((step) => !collapsed.includes(step.section));
  return open.length === 1 ? open[0]!.id : null;
}
