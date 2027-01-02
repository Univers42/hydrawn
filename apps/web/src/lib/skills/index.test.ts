import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { INSTALLS, LIBRARY_URL, SKILLS, skillFile, skillPage, skillPrompt } from "./index.ts";

const pictures = fileURLToPath(new URL("../../../static/skills/", import.meta.url));

describe("skills from Hydrawn", () => {
  it("each is listed once, with a picture light enough for a page of cards", () => {
    expect(new Set(SKILLS.map((skill) => skill.id)).size).toBe(SKILLS.length);
    for (const { id } of SKILLS) {
      const path = `${pictures}${id}.webp`;
      expect(existsSync(path), path).toBe(true);
      expect(statSync(path).size, path).toBeLessThan(40_000);
    }
  });

  it("the prompt points at the skill, and ends with what the person asked for", () => {
    for (const skill of SKILLS) {
      const prompt = skillPrompt(skill, "  a cat who is afraid of the sea \n");
      expect(prompt).toContain(skillFile(skill));
      expect(prompt).toContain(`${LIBRARY_URL}.git`);
      expect(prompt.trimEnd().endsWith("What I want:\na cat who is afraid of the sea")).toBe(true);
    }
  });

  it("with nothing asked, the example is what is asked for", () => {
    const [skill] = SKILLS;
    expect(skillPrompt(skill!, "   ").trimEnd().endsWith(skill!.example)).toBe(true);
  });

  it("every address is the library's, over https", () => {
    for (const skill of SKILLS) {
      expect(skillPage(skill)).toBe(`${LIBRARY_URL}/tree/main/skills/${skill.id}`);
      expect(new URL(skillFile(skill)).origin).toBe("https://raw.githubusercontent.com");
    }
    for (const { lines } of INSTALLS) expect(lines).toContain("univers42/skills-hydrawn");
  });
});
