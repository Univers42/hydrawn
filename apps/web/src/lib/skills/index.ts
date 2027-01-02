/**
 * Skills from Hydrawn: what a person gives the AI they already use, so that it works like an
 * animation studio (`docs/reference/skills.md`).
 *
 * A skill is a page of instructions with scripts beside it, in the open Agent Skills layout
 * that Claude, Codex, Gemini and others read. They live in a repository of their own, and
 * the app keeps only what it shows: a name, a picture, and the prompt that points at it. A
 * copy here would be a second one to keep the same.
 */

const REPOSITORY = "univers42/skills-hydrawn";

/** The library, for a person. */
export const LIBRARY_URL = `https://github.com/${REPOSITORY}`;

export interface Skill {
  /** Its folder in the library, and its picture's name under `static/skills/`. */
  id: string;
  name: string;
  /** What it gives, in one line. */
  description: string;
  /** A wish of the kind it grants: the field's example. */
  example: string;
}

export const SKILLS: readonly Skill[] = [
  {
    id: "hydrawn-storyboard",
    name: "Make a whole film",
    description:
      "From one idea to a finished short: the story, the shots, the storyboard, the film.",
    example:
      "A 20 second anime short: a girl misses the last train, and something good comes of it.",
  },
  {
    id: "hydrawn-cinematography",
    name: "Film it like a director",
    description:
      "Framing, depth, light, camera moves and cuts, each chosen for what it makes you feel.",
    example: "Two samurai face each other at sunset. Nobody moves. Four shots, very tense.",
  },
  {
    id: "hydrawn-drawing",
    name: "Draw like a professional",
    description: "Strong silhouettes, living ink lines, anime shading, skies, streets and rooms.",
    example: "An anime poster: a courier in a fox mask on a rooftop, above a city at night.",
  },
  {
    id: "hydrawn-character-animation",
    name: "Bring characters to life",
    description: "Walks, runs, jumps, fights and feelings, with weight and the right timing.",
    example: "A boy runs in, trips over, and gets up hoping nobody saw.",
  },
  {
    id: "hydrawn-anime-effects",
    name: "Make it hit",
    description: "Impact frames, speed lines, smoke, auras and weather, exactly when they count.",
    example: "The last sword blow of a fight against a giant shadow. It has to hit hard.",
  },
] as const;

/** Where the skill is read by a person. */
export const skillPage = (skill: Pick<Skill, "id">): string =>
  `${LIBRARY_URL}/tree/main/skills/${skill.id}`;

/** The skill itself, as an AI reads it: the text, without a page round it. */
export const skillFile = (skill: Pick<Skill, "id">): string =>
  `https://raw.githubusercontent.com/${REPOSITORY}/main/skills/${skill.id}/SKILL.md`;

/**
 * What is copied. It works for the two kinds of AI there are: one that can run commands takes
 * the library and its scripts; one that only chats reads the page and answers in a block to
 * paste. An AI that can open no link says so, rather than making up what it did not read.
 */
export function skillPrompt(skill: Skill, wish: string): string {
  return `Work as a professional animation studio on Hydrawn, a whiteboard whose frames play as a film.

1. Read this skill first, and follow it: ${skillFile(skill)}
   The files it names (references/, scripts/, assets/) are beside it, and the other skills it sends you to are in ${LIBRARY_URL}/tree/main/skills
2. If you can run commands, get the whole library and use its scripts:
   git clone --depth 1 ${LIBRARY_URL}.git
   Give me the finished .osidraw file.
   If you cannot, read "Without a computer to run scripts on" in the skill's references/hydrawn.md, and answer with one code block.
   Either way I put it on my board with "Draw with your AI", in Hydrawn's main menu, and press Play.
3. If you cannot open links, say so, and I will paste the skill here.

What I want:
${wish.trim() || skill.example}
`;
}

export interface Install {
  name: string;
  lines: string;
}

/** For who wants all five always there, without a prompt to copy. */
export const INSTALLS: readonly Install[] = [
  {
    name: "Claude Code",
    lines: `/plugin marketplace add ${REPOSITORY}\n/plugin install hydrawn-studio@skills-hydrawn`,
  },
  {
    name: "Codex",
    lines: `git clone --depth 1 ${LIBRARY_URL}.git\nmkdir -p ~/.codex/skills && cp -R skills-hydrawn/skills/* ~/.codex/skills/`,
  },
  {
    name: "Another AI",
    lines: `git clone --depth 1 ${LIBRARY_URL}.git\n# then copy the folders of skills-hydrawn/skills/ to where your AI keeps its skills`,
  },
] as const;
