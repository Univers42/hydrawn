import type { OpticsBackend } from "../backend.ts";
import { FieldPass } from "../pass.ts";

// Keep the field silhouette while the future WebGL snapshot path is absent.
export const frost = (): OpticsBackend => new FieldPass();
