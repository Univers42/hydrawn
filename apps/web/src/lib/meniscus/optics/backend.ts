import type { Frame } from "../core/types.ts";

export interface OpticsBackend {
  mount(container: HTMLElement): void;
  render(frame: Frame): void;
  dispose(): void;
}
