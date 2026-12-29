/**
 * Whether the board is being shown, recorded or exported: the moments nothing else may
 * take a frame from. The gallery's small picture is not made while this is true
 * (`thumbnail/idleThumbnail.ts`) — painting it used to stop a show for seconds.
 */
export interface ShowState {
  /** Presenting, a played show included. */
  presenting: boolean;
  /** One scene played where it stands, from the panel. */
  playingHere: boolean;
  /** An export stepping the board through its pictures. */
  exporting: boolean;
  /** The recorder's status; anything but idle films the board. */
  recording: string | null;
}

export function showBusy(state: ShowState): boolean {
  return (
    state.presenting ||
    state.playingHere ||
    state.exporting ||
    (state.recording !== null && state.recording !== "idle")
  );
}
