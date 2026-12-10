import { describe, expect, it } from "vitest";
import { reportIssueUrl } from "./reportIssue.ts";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

describe("reportIssueUrl", () => {
  const url = new URL(
    reportIssueUrl({
      build: { app: "3f2a9c1", engine: "8d0e4b2" },
      userAgent: UA,
      screen: { width: 1440, height: 900, pixelRatio: 2 },
    }),
  );

  it("opens the bug form of the project's issues", () => {
    expect(url.origin + url.pathname).toBe("https://github.com/Univers42/hydrawn/issues/new");
    expect(url.searchParams.get("template")).toBe("1-bug.yml");
  });

  it("fills in the version and the browser, so nobody has to look for them", () => {
    expect(url.searchParams.get("version")).toBe("app 3f2a9c1 · engine 8d0e4b2");
    const environment = url.searchParams.get("environment") ?? "";
    expect(environment).toContain(UA);
    expect(environment).toContain("1440×900");
    expect(environment).toContain("@2x");
  });

  it("never carries the board's address: a live link's #room= is the board's key", () => {
    // Nothing about the page is an input, so nothing about it can leak.
    expect(url.href).not.toMatch(/room|boards|#/);
  });
});
