import { defineConfig } from "@playwright/test";
import gate from "./playwright.config.ts";

/**
 * Measures, not gates: `e2e/measure/*.measure.ts`, which the gate's config does not match.
 * Same fixture, same browser. Run after `vite build`: `pnpm measure:browser`.
 */
export default defineConfig({
  ...gate,
  testDir: "e2e/measure",
  testMatch: "*.measure.ts",
  timeout: 300_000,
});
