import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { diffScenes } from "../../../tools/editor-inspector/src/canonical.ts";

/**
 * The order the editor inspector lists differences in (`tools/editor-inspector`, which is
 * no workspace package and has no tests of its own).
 *
 * Two people compare the two editors on two machines, and compare what they were told. So
 * the order of the keys is by code unit, and may not follow the machine's language: a
 * Swedish one puts "ä" after "z", and a German one before it.
 */

const CANONICAL = join(import.meta.dirname, "../../../tools/editor-inspector/src/canonical.ts");

/** Capitals, digits, letters outside ASCII, and a pair of surrogates beside a later unit. */
const KEYS = ["é", "z", "😀", "alpha", "9", "ä", "Zeta", "～", "10", "_x", "Å", "a"];
const BY_CODE_UNIT = ["10", "9", "Zeta", "_x", "a", "alpha", "z", "Å", "ä", "é", "😀", "～"];

const element = (value: number) => ({
  type: "t",
  ...Object.fromEntries(KEYS.map((key) => [key, value])),
});

const keysOf = (differences: readonly string[]) =>
  differences.map((line) => /^\[0\] t\.(.+): ours/u.exec(line)?.[1]);

/** What a machine of that language answers: the keys' order, and its own of two letters. */
function onAMachineIn(locale: string): { keys: unknown; letters: string[] } {
  const script = `
    import { diffScenes } from ${JSON.stringify(CANONICAL)};
    const { differences } = diffScenes([${JSON.stringify(element(1))}], [${JSON.stringify(element(2))}]);
    const letters = ["z", "ä"].sort((a, b) => a.localeCompare(b));
    console.log(JSON.stringify({ differences, letters }));
  `;
  const said = execFileSync(
    process.execPath,
    ["--no-warnings", "--experimental-strip-types", "--input-type=module", "-e", script],
    { encoding: "utf8", env: { ...process.env, LANG: locale, LC_ALL: locale } },
  );
  const { differences, letters } = JSON.parse(said) as { differences: string[]; letters: string[] };
  return { keys: keysOf(differences), letters };
}

describe("the order differences are listed in", () => {
  it("is the keys' code units: digits, capitals, small letters, then the rest", () => {
    const { differences } = diffScenes([element(1)], [element(2)]);
    expect(keysOf(differences)).toEqual(BY_CODE_UNIT);
  });

  it("is the same on a German machine and on a Swedish one", () => {
    const german = onAMachineIn("de_DE.UTF-8");
    const swedish = onAMachineIn("sv_SE.UTF-8");
    // The two do order letters differently, or this would prove nothing.
    expect(german.letters).toEqual(["ä", "z"]);
    expect(swedish.letters).toEqual(["z", "ä"]);
    expect(german.keys).toEqual(BY_CODE_UNIT);
    expect(swedish.keys).toEqual(BY_CODE_UNIT);
  });
});
