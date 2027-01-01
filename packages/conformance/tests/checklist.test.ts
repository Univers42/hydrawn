import { describe, expect, it } from "vitest";
import { parseChecklist } from "../src/checklist.ts";

/** What each kind of line of `prompt/*.md` is read as, edges included. */

/** The item a line makes, and the section the line after it is in. */
function read(line: string): { item: string | null; section: string } {
  const items = parseChecklist("a.md", `${line}\n\n- [ ] the next one`);
  const next = items.pop()!;
  return { item: items[0]?.text ?? null, section: next.section };
}

describe("one line of a checklist", () => {
  it.each([
    ["- [ ] Foo bar", "Foo bar"],
    ["- [x] Foo", "Foo"],
    ["\t -  [X]   Foo  bar \t ", "Foo  bar"],
    ["-[ ]Foo", "Foo"],
    ["- [ ] Foo\r", "Foo"],
    ["- [ ] `V` — Selection tool", "`V` — Selection tool"],
    ["- [ ] ab", null],
    ["- [ ]", null],
    ["- [ ]    ", null],
    ["- [] Foo", null],
    // A carriage return inside the line: not one line, and not one item.
    ["- [ ] Foo\rbar", null],
    [" Foo bar  ", "Foo bar"],
    ["   Foo", "Foo"],
    ["    Foo", null],
    ["Foo", null],
    [" Foo\rbar", null],
    [" - [ ]", "- [ ]"],
    [" - [ ] ", null],
  ])("%j is the item %j", (line, item) => {
    expect(read(line)).toEqual({ item, section: "(preamble)" });
  });

  it.each([
    ["## Foo", "Foo"],
    ["####\tFoo  bar  ", "Foo  bar"],
    ["## Foo\r", "Foo"],
    ["18. Binding system  ", "18. Binding system"],
    ["1.  A", "1.  A"],
    ["#### # Foo", "# Foo"],
  ])("%j is the section %j", (line, section) => {
    expect(read(line)).toEqual({ item: null, section });
  });

  it.each(["# Foo", "##### Foo", "##Foo", "## ", "1.Foo", "1. ", "## Foo\rbar", "1. Foo\rbar"])(
    "%j is neither",
    (line) => {
      expect(read(line)).toEqual({ item: null, section: "(preamble)" });
    },
  );
});

describe("a line with a great many spaces in it", () => {
  const spaces = " ".repeat(50_000);

  it.each([
    ["a checkbox", "- [ ] a"],
    ["a heading", "## a"],
    ["a numbered section", "1. a"],
    ["a bare bullet", " a"],
  ])("is read at once: %s", (_kind, start) => {
    const line = `${start}${spaces}b`;
    const began = performance.now();
    parseChecklist("a.md", line);
    expect(performance.now() - began, "milliseconds").toBeLessThan(250);
  });
});
