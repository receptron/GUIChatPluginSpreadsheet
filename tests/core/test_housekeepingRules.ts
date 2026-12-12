// The rules behind the housekeeping edits, each in both directions: trimming (textTrim.ts), splitting (textSplit.ts),
// find and replace (findReplace.ts), whether the engine reads a formula (formulaReadable.ts), which rows a removal keeps
// (duplicateRemoval.ts), whole rows or columns as a range (axisRange.ts), and the requests read (housekeepingRequests.ts).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { trimOutcome, trimmedText } from "../../src/core/textTrim.ts";
import { DEFAULT_SPLIT_DELIMITER, splitOutcome } from "../../src/core/textSplit.ts";
import { cellReplace, replacerOf, searchedCellOf, type ReplaceOptions, type Replacer } from "../../src/core/findReplace.ts";
import { emptySheetsOf, formulaReadable } from "../../src/core/formulaReadable.ts";
import { firstOfEach, notesOutside, removalOrder } from "../../src/core/duplicateRemoval.ts";
import { wholeLinesBlock, wholeLinesOf } from "../../src/core/axisRange.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import { SpreadsheetError } from "../../src/engine/spreadsheet-errors.ts";

const OPTIONS: ReplaceOptions = { matchCase: false, matchEntireCell: false, searchByRegex: false, includeFormulas: false };

function replacer(find: string, replacement: string, options: Partial<ReplaceOptions> = {}): Replacer {
  const made = replacerOf(find, replacement, { ...OPTIONS, ...options });
  if (typeof made === "string") throw new Error(made);
  return made;
}

describe("trimmedText and trimOutcome", () => {
  it("drop whitespace at both ends and make each inner run one space, tabs and line breaks too", () => {
    assert.equal(trimmedText("  a  b "), "a b");
    assert.equal(trimmedText("\ta\n\nb\r\n"), "a b");
    assert.equal(trimmedText("a  b"), "a b");
    assert.deepEqual(trimOutcome("  Widget   A ", undefined), { kind: "trimmed", text: "Widget A" });
  });

  it("change nothing in text already trimmed, empty text or text of spaces only made empty", () => {
    assert.deepEqual(trimOutcome("a b", undefined), { kind: "unchanged" });
    assert.deepEqual(trimOutcome("", undefined), { kind: "unchanged" });
    assert.deepEqual(trimOutcome("   ", undefined), { kind: "trimmed", text: "" });
  });

  it("trim a number or date written with spaces, which is read the same either way", () => {
    assert.deepEqual(trimOutcome(" 12 ", undefined), { kind: "trimmed", text: "12" });
    assert.deepEqual(trimOutcome(" 2024-01-05 ", undefined), { kind: "trimmed", text: "2024-01-05" });
  });

  it("keep text that trimmed would be a formula, or would be read as a number", () => {
    assert.deepEqual(trimOutcome(" =A1", undefined), { kind: "kept" });
    assert.deepEqual(trimOutcome(" =", undefined), { kind: "kept" });
    assert.deepEqual(trimOutcome("1  000", "@"), { kind: "trimmed", text: "1 000" });
  });
});

describe("splitOutcome", () => {
  it("splits at every delimiter, two in a row giving an empty part, and leaves text without one", () => {
    assert.equal(DEFAULT_SPLIT_DELIMITER, ",");
    assert.deepEqual(splitOutcome("a,b,,c", ","), { kind: "split", parts: ["a", "b", "", "c"] });
    assert.deepEqual(splitOutcome(",", ","), { kind: "split", parts: ["", ""] });
    assert.deepEqual(splitOutcome("a; b", "; "), { kind: "split", parts: ["a", "b"] });
    assert.deepEqual(splitOutcome("abc", ","), { kind: "unsplit" });
    assert.deepEqual(splitOutcome("", ","), { kind: "unsplit" });
  });

  it("leaves whole a cell one of whose parts would be entered as a formula", () => {
    assert.deepEqual(splitOutcome("a,=1+1", ","), { kind: "formulaPart" });
    assert.deepEqual(splitOutcome("=x;y", ";"), { kind: "formulaPart" });
    assert.deepEqual(splitOutcome("a, =1", ","), { kind: "split", parts: ["a", " =1"] });
  });
});

describe("replacerOf", () => {
  it("matches plain text literally, any case unless matchCase, and counts the occurrences", () => {
    assert.deepEqual(replacer("a.b", "X")("a.b axb A.B"), { text: "X axb X", count: 2 });
    assert.deepEqual(replacer("a.b", "X", { matchCase: true })("a.b A.B"), { text: "X A.B", count: 1 });
    assert.deepEqual(replacer("$1", "[$&]")("cost $1"), { text: "cost [$&]", count: 1 });
    assert.equal(replacer("zzz", "y")("abc"), null);
  });

  it("with matchEntireCell matches only the whole text", () => {
    assert.deepEqual(replacer("widget", "W", { matchEntireCell: true })("Widget"), { text: "W", count: 1 });
    assert.equal(replacer("widget", "W", { matchEntireCell: true })("Widget A"), null);
    assert.deepEqual(replacer("w.*", "W", { matchEntireCell: true, searchByRegex: true })("widget a"), { text: "W", count: 1 });
  });

  it("reads a pattern as REGEXREPLACE does, $1 in the replacement", () => {
    assert.deepEqual(replacer("(\\w+)@(\\w+)", "$2:$1", { searchByRegex: true })("me@host"), { text: "host:me", count: 1 });
    assert.deepEqual(replacer("\\d", "#", { searchByRegex: true })("a1b22"), { text: "a#b##", count: 3 });
  });

  it("refuses empty text, a pattern it cannot read, and one that could run without end", () => {
    assert.match(String(replacerOf("", "x", OPTIONS)), /"find" is empty/);
    assert.match(String(replacerOf("(", "x", { ...OPTIONS, searchByRegex: true })), /not a regular expression/);
    assert.match(String(replacerOf("(a+)+$", "x", { ...OPTIONS, searchByRegex: true })), /without end/);
  });

  it("says when a replacement names a group the pattern lacks", () => {
    assert.deepEqual(replacer("(a)", "$2", { searchByRegex: true })("a"), { problem: '"replacement" names a group "find" does not have' });
  });
});

const always = (): boolean => true;
const never = (): boolean => false;
const unlessTrailingStar = (formula: string): boolean => !formula.endsWith("*");

describe("searchedCellOf and cellReplace", () => {
  it("searches text as written, a formula with its =, and a number as the formula bar shows it", () => {
    assert.deepEqual(searchedCellOf("abc"), { text: "abc", formula: false });
    assert.deepEqual(searchedCellOf("=A1"), { text: "=A1", formula: true });
    assert.deepEqual(searchedCellOf(0.1 + 0.2), { text: "0.3", formula: false });
    assert.deepEqual(searchedCellOf(1200), { text: "1200", formula: false });
    [true, null, undefined, Number.NaN, {}].forEach((value) => assert.equal(searchedCellOf(value), null));
  });

  it("replaces in a constant, and in a formula only with includeFormulas", () => {
    const find = replacer("B2", "B3");
    assert.deepEqual(cellReplace({ text: "see B2", formula: false }, find, OPTIONS, always), { kind: "replaced", text: "see B3", count: 1 });
    assert.deepEqual(cellReplace({ text: "=B2*2", formula: true }, find, OPTIONS, always), { kind: "none" });
    assert.deepEqual(cellReplace({ text: "=B2*2", formula: true }, find, { ...OPTIONS, includeFormulas: true }, always), {
      kind: "replaced",
      text: "=B3*2",
      count: 1,
    });
  });

  it("leaves a constant that would become a formula and a formula that would stop being one or be unreadable", () => {
    const formulas = { ...OPTIONS, includeFormulas: true };
    assert.deepEqual(cellReplace({ text: "#A1", formula: false }, replacer("#", "="), OPTIONS, always), {
      kind: "refused",
      reason: "it would become a formula",
    });
    assert.deepEqual(cellReplace({ text: "=A1", formula: true }, replacer("=", ""), formulas, always), {
      kind: "refused",
      reason: "it would no longer be a formula",
    });
    assert.deepEqual(cellReplace({ text: "=A1*2", formula: true }, replacer("2", ""), formulas, unlessTrailingStar), {
      kind: "refused",
      reason: "Excel could not read =A1*",
    });
  });

  it("writes a formula that was unreadable already, and changes nothing when the text stays the same", () => {
    const formulas = { ...OPTIONS, includeFormulas: true };
    assert.deepEqual(cellReplace({ text: "=A1+", formula: true }, replacer("A1", "B1"), formulas, never), { kind: "replaced", text: "=B1+", count: 1 });
    assert.deepEqual(cellReplace({ text: "aa", formula: false }, replacer("a", "a"), OPTIONS, always), { kind: "none" });
  });
});

describe("formulaReadable", () => {
  const workbook = emptySheetsOf([
    { name: "Data", data: [], names: [{ name: "Rate", refersTo: "=Data!$A$1" }] },
    { name: "Model", data: [] },
  ]);

  it("reads formulas that calculate, to errors too", () => {
    ["=1+1", "=B2*2", "=Model!A1*2", "=Rate*2", "=1/0", "=SUM(A:A)", "=A1", "=Nope(1)"].forEach((formula) =>
      assert.equal(formulaReadable(formula, workbook, "Data"), true, formula),
    );
  });

  it("does not read a formula with an operator out of place or an unclosed text or call, other sheets and names named", () => {
    ["=1+", "=B2*", "=Model!A1*", "=Rate*", "=SUM(B2", '="a', "=B2)", "=A1+"].forEach((formula) =>
      assert.equal(formulaReadable(formula, workbook, "Data"), false, formula),
    );
  });
});

describe("firstOfEach and removalOrder", () => {
  it("keeps the first row of each group, comparing case, type and blanks as DROPDUPLICATES does", () => {
    assert.deepEqual(
      firstOfEach([
        ["a", 1],
        ["A", 1],
        ["a", 1],
        ["a", "1"],
        [null, ""],
        ["", undefined],
      ]),
      [0, 1, 3, 4],
    );
    assert.deepEqual(firstOfEach([[new SpreadsheetError("#N/A")], [new SpreadsheetError("#N/A")], [new SpreadsheetError("#REF!")]]), [0, 2]);
    assert.deepEqual(firstOfEach([[true], [1], ["TRUE"]]), [0, 1, 2]);
    assert.deepEqual(firstOfEach([[-0], [0]]), [0]);
    assert.deepEqual(firstOfEach([]), []);
  });

  it("lands the kept rows first and the removed ones after, as sheet rows", () => {
    assert.deepEqual(removalOrder(4, [0, 2], 4), [4, 6, 5, 7]);
    assert.deepEqual(removalOrder(0, [0, 1, 2], 3), [0, 1, 2]);
    assert.deepEqual(removalOrder(0, [], 0), []);
  });

  it("drops the notes on the cleared rows and keeps any other entry", () => {
    const notes = [{ cell: "A5", text: "x" }, { cell: "C5", text: "y" }, { cell: "A4", text: "z" }, "odd", { cell: 9 }];
    assert.deepEqual(notesOutside(notes, { top: 4, bottom: 4, left: 0, right: 1 }), [{ cell: "C5", text: "y" }, { cell: "A4", text: "z" }, "odd", { cell: 9 }]);
    assert.equal(notesOutside(undefined, { top: 0, bottom: 0, left: 0, right: 0 }), undefined);
  });
});

describe("wholeLinesOf and wholeLinesBlock", () => {
  it("read whole columns and rows, cut to the data", () => {
    const columns = wholeLinesOf("Data!B:C");
    assert.deepEqual(columns, { sheet: "Data", at: 2, count: 2, axis: "column" });
    assert.deepEqual(wholeLinesOf("2:9"), { sheet: null, at: 2, count: 8, axis: "row" });
    if (columns === null) throw new Error("columns");
    assert.deepEqual(wholeLinesBlock(columns, 10, 4), { top: 0, bottom: 9, left: 1, right: 2 });
    assert.deepEqual(wholeLinesBlock({ sheet: null, at: 2, count: 8, axis: "row" }, 5, 3), { top: 1, bottom: 4, left: 0, right: 2 });
  });

  it("name nothing for a cell or range, and cover nothing past the data", () => {
    ["B2", "A1:B3", "Data!", ""].forEach((written) => assert.equal(wholeLinesOf(written), null, written));
    assert.deepEqual(wholeLinesBlock({ sheet: null, at: 1, count: 1, axis: "column" }, 0, 0), { top: 0, bottom: -1, left: 0, right: 0 });
  });
});

describe("reading the housekeeping edits", () => {
  it("reads each op with its optional fields", () => {
    const read = readEdits([
      { op: "replace", find: "a", replacement: "b", sheet: "Data", matchCase: true },
      { op: "duplicateSheet", sheet: "Model", name: "Model (High)" },
      { op: "moveSheet", sheet: "Model", index: 0 },
      { op: "removeDuplicates", range: "Data!A2:F9", columns: ["A", "$c"] },
      { op: "splitColumn", range: "Data!B:B" },
      { op: "trimWhitespace", range: "Data!A:F" },
    ]);
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.requests, [
      { op: "replace", find: "a", replacement: "b", range: null, sheet: "Data", options: { ...OPTIONS, matchCase: true } },
      { op: "duplicateSheet", sheet: "Model", name: "Model (High)" },
      { op: "moveSheet", sheet: "Model", index: 0 },
      { op: "removeDuplicates", range: "Data!A2:F9", columns: [0, 2] },
      { op: "splitColumn", range: "Data!B:B", delimiter: "," },
      { op: "trimWhitespace", range: "Data!A:F" },
    ]);
  });

  const problems: [string, unknown, RegExp][] = [
    ["replace with range and sheet", { op: "replace", find: "a", replacement: "b", range: "A1", sheet: "S" }, /not both/],
    ["replace with a non-boolean option", { op: "replace", find: "a", replacement: "b", matchCase: "yes" }, /"matchCase" is the text "yes"/],
    ["replace without replacement", { op: "replace", find: "a" }, /"replacement" is missing/],
    ["replace with a numeric range", { op: "replace", find: "a", replacement: "b", range: 5 }, /"range" is the number 5/],
    ["moveSheet with a fraction", { op: "moveSheet", sheet: "S", index: 1.5 }, /"index" is the number 1.5/],
    ["moveSheet below 0", { op: "moveSheet", sheet: "S", index: -1 }, /tab position counted from 0/],
    ["moveSheet without index", { op: "moveSheet", sheet: "S" }, /"index" is missing/],
    ["removeDuplicates with empty columns", { op: "removeDuplicates", range: "A1:B2", columns: [] }, /not a list of column letters/],
    ["removeDuplicates with a bad column", { op: "removeDuplicates", range: "A1:B2", columns: ["A", "A1"] }, /entry 2 of "columns"/],
    ["splitColumn with an empty delimiter", { op: "splitColumn", range: "B:B", delimiter: "" }, /"delimiter" is empty/],
    ["splitColumn with a numeric delimiter", { op: "splitColumn", range: "B:B", delimiter: 1 }, /"delimiter" is the number 1/],
    ["trimWhitespace with an unknown field", { op: "trimWhitespace", range: "A:A", all: true }, /all/],
    ["duplicateSheet without a name", { op: "duplicateSheet", sheet: "S" }, /"name" is missing/],
  ];
  problems.forEach(([label, entry, expected]) =>
    it(`refuses ${label}`, () => {
      const read = readEdits([entry]);
      assert.deepEqual(read.requests, []);
      assert.match(read.problems.join(" "), expected);
    }),
  );
});
