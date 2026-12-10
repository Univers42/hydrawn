/**
 * The main menu's "Report an issue": the project's bug form (`.github/ISSUE_TEMPLATE/1-bug.yml`)
 * with what a person would otherwise have to look up already filled in — which build they
 * are on, and their browser. GitHub fills a form's fields from query parameters named by
 * the fields' ids.
 *
 * It is given nothing about the page on purpose: a live board's address carries its key
 * after `#room=`, and an issue is public.
 */
import { describeBuild, type BuildStamp } from "../build.ts";

const NEW_ISSUE = "https://github.com/Univers42/hydrawn/issues/new";

export interface ReportContext {
  build: BuildStamp;
  userAgent: string;
  screen: { width: number; height: number; pixelRatio: number };
}

export function reportIssueUrl({ build, userAgent, screen }: ReportContext): string {
  const params = new URLSearchParams({
    template: "1-bug.yml",
    version: describeBuild(build),
    environment: [
      userAgent,
      `Window ${Math.round(screen.width)}×${Math.round(screen.height)} @${screen.pixelRatio}x`,
    ].join("\n"),
  });
  return `${NEW_ISSUE}?${params.toString()}`;
}
