import type { Page } from "@playwright/test";

/**
 * A stand-in for WebMCP's `window.toolManager`, as its explainer has it: no browser these
 * specs run in ships one. A tool is registered once by name, and gone when its signal
 * aborts. To be called before the page is opened.
 */
export interface WebAgent {
  /** The names of the tools the page has registered. */
  registered: () => Promise<string[]>;
  /** The agent calls one, and reads its answer. */
  call: (name: string, input?: Record<string, unknown>) => Promise<string>;
}

interface Tools {
  __webTools: Map<string, { execute(input: unknown): Promise<{ text: string }> }>;
}

export async function webAgent(page: Page): Promise<WebAgent> {
  await page.addInitScript(() => {
    const tools: Tools["__webTools"] = new Map();
    Object.assign(window, {
      __webTools: tools,
      toolManager: {
        registerTool(
          tool: { name: string; execute(input: unknown): Promise<{ text: string }> },
          options?: { signal?: AbortSignal },
        ) {
          if (tools.has(tool.name)) return Promise.reject(new Error("duplicate"));
          tools.set(tool.name, tool);
          options?.signal?.addEventListener("abort", () => tools.delete(tool.name));
          return Promise.resolve();
        },
      },
    });
  });
  return {
    registered: () => page.evaluate(() => [...(window as unknown as Tools).__webTools.keys()]),
    call: (name, input = {}) =>
      page.evaluate(
        async ([tool, given]) =>
          (await (window as unknown as Tools).__webTools.get(tool)!.execute(given)).text,
        [name, input] as const,
      ),
  };
}
