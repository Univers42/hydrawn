import type { Page } from "@playwright/test";

export function refusedFile(error: Pick<Error, "name" | "message">, site: string): string | null;
export function watchLeaving(page: Page): () => boolean;
