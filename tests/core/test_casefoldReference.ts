// The spelling check's strip and case fold against Python's str.strip and str.casefold over every code
// point, from what tests/tools/generate_casefold_reference.py recorded: a character is stripped exactly
// when Python strips it, and two characters share a folded spelling exactly when casefold makes them
// equal. Case pairs Unicode assigned after the recorded version are left out.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripped } from "../../src/core/pythonSpace.ts";
import { foldedSpelling } from "../../src/core/spellingVariants.ts";
import { straySpaces } from "../../src/core/textSpaces.ts";
import { pandasReference } from "../engine/pandasReference.ts";

type Fold = [number, string];
const isFold = (value: unknown): value is Fold => Array.isArray(value) && typeof value[0] === "number" && typeof value[1] === "string";
const reference = pandasReference("casefold-reference.json", isFold);

const LAST_CODE_POINT = 0x10ffff;
const SURROGATE_START = 0xd800;
const SURROGATE_END = 0xdfff;
// Case pairs Unicode 17 added (Latin letters, and Beria Erfe), which the recorded Unicode 16 casefold does not know.
const NEWER_THAN_REFERENCE: readonly [number, number][] = [
  [0xa7ce, 0xa7d5],
  [0x16ea0, 0x16ed3],
];
const isNumberList = (value: unknown): value is number[] => Array.isArray(value) && value.every((each) => typeof each === "number");
const recorded: unknown = JSON.parse(readFileSync(new URL("../engine/fixtures/casefold-reference.json", import.meta.url), "utf8"));
const pythonSpaces = new Set(typeof recorded === "object" && recorded !== null && "spaces" in recorded && isNumberList(recorded.spaces) ? recorded.spaces : []);
const codePoints = (): number[] =>
  Array.from({ length: LAST_CODE_POINT + 1 }, (_, code) => code).filter((code) => code < SURROGATE_START || code > SURROGATE_END);

const isNewer = (code: number): boolean => NEWER_THAN_REFERENCE.some(([first, last]) => code >= first && code <= last);

/** Each key's set of the other side's keys, over every code point. */
function classes(): { splitting: string[]; merging: string[] } {
  const casefold = new Map(reference.cases.map(([code, folded]) => [code, folded]));
  const [jsOfPython, pythonOfJs] = [new Map<string, Set<string>>(), new Map<string, Set<string>>()];
  const add = (map: Map<string, Set<string>>, key: string, value: string): void => void map.set(key, (map.get(key) ?? new Set()).add(value));
  codePoints()
    .filter((code) => !isNewer(code))
    .forEach((code) => {
      const char = String.fromCodePoint(code);
      // Between two letters, so the strip around the fold leaves a space character in place.
      const [python, js] = [casefold.get(code) ?? char, foldedSpelling(`a${char}a`)];
      add(jsOfPython, python, js);
      add(pythonOfJs, js, python);
    });
  const several = (map: Map<string, Set<string>>): string[] => [...map.entries()].filter(([, values]) => values.size > 1).map(([key]) => key);
  return { splitting: several(jsOfPython), merging: several(pythonOfJs) };
}

describe(`the spelling fold against Python's casefold (${reference.cases.length} folds recorded)`, () => {
  it("has the fixture's folds", () => assert.ok(reference.cases.length > 0));

  it("strips exactly the characters Python's str.strip strips", () => {
    assert.ok(pythonSpaces.size > 0);
    const wrong = codePoints().filter((code) => {
      const char = String.fromCodePoint(code);
      return (stripped(`${char}a${char}`) === "a") !== pythonSpaces.has(code);
    });
    assert.deepEqual(wrong, []);
  });

  it("names a leading and a trailing space for exactly the characters Python's str.strip strips", () => {
    const wrong = codePoints().filter((code) => {
      const kinds = straySpaces(`${String.fromCodePoint(code)}a${String.fromCodePoint(code)}`);
      return (kinds.includes("leading") && kinds.includes("trailing")) !== pythonSpaces.has(code);
    });
    assert.deepEqual(wrong, []);
  });

  it("neither keeps apart two characters casefold makes equal, nor makes equal two it keeps apart", () => {
    assert.deepEqual(classes(), { splitting: [], merging: [] });
  });
});
