import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { calculatedRange, readCalculatedRange } from "../../src/core/rangeValues.js";
import { axisRangeOf } from "../../src/core/axisRange.js";
import { withAxisChange } from "../../src/core/axisEdit.js";
import { xlsxImportNote } from "../../src/core/xlsxImportNote.js";
import { hostContext, memoryFiles } from "./memoryFiles.js";
import { executeSpreadsheetDispatch } from "../../src/core/dispatch.js";
import { pluginCore } from "../../src/core/plugin.js";
import type { SpreadsheetEditArgs } from "../../src/core/types.js";
import type { ToolContext } from "gui-chat-protocol";

// A reply quotes back what was written, so a long value written anywhere must not make it long.
const LONG_LENGTH = 5_000;
/** Longer than any reply below needs, far shorter than the value. */
const REPLY_BOUND = 4_000;
const LONG = "\u{1F600}".repeat(LONG_LENGTH);
const CUT_MARK = /… \[\d+ more characters?\]/;

const DATA = [
  [{ v: 1 }, { v: 2 }],
  [{ v: 3 }, { v: "=A1" }],
];
const sheetWith = (extra: Record<string, unknown>, data: unknown = DATA): Record<string, unknown>[] => [{ name: "S", data, ...extra }];
const rule = (extra: Record<string, unknown>): Record<string, unknown> => ({ range: "A1", ...extra });
const PIVOT = { source: "A1:B2", at: "D1", rows: ["1"], values: [{ field: "2", function: "sum" }] };

/** A workbook whose one sheet has a long name, with `extra` on that sheet. */
const longNamed = (extra: Record<string, unknown>, data: unknown = DATA): Record<string, unknown>[] => [{ name: LONG, data, ...extra }];
const LONG_CELL = (cell: string): string => `'${LONG}'!${cell}`;

const REPLIES: [string, Record<string, unknown>][] = [
  ["a data table that cannot be read on a long-named sheet", { sheets: longNamed({ dataTables: [5] }) }],
  ["a style problem on a long-named sheet", { sheets: longNamed({}, [[{ v: 1, s: { color: "teal-ish" } }]]) }],
  ["a conditional-format problem on a long-named sheet", { sheets: longNamed({ conditionalFormats: [rule({ type: "nope" })] }) }],
  ["a pivot problem on a long-named sheet", { sheets: longNamed({ pivots: [{ ...PIVOT, source: LONG_CELL("A1:B2"), rows: ["missing"] }] }) }],
  ["a pivot naming a missing long-named sheet", { sheets: sheetWith({ pivots: [{ ...PIVOT, source: LONG_CELL("A1:B2") }] }) }],
  ["a calculation error on a long-named sheet", { sheets: longNamed({}, [[{ v: "=1/0" }]]) }],
  ["a cell explained on a long-named sheet", { sheets: [{ name: "S", data: DATA }, ...longNamed({})], explain: [LONG_CELL("B2")] }],
  ["dependents on a long-named sheet", { sheets: longNamed({}), dependents: [LONG_CELL("A1")] }],
  ["a goal seek on a long-named sheet", { sheets: longNamed({}), goalSeek: [{ cell: LONG_CELL("B2"), value: 5, changing: LONG_CELL("A1") }] }],
  [
    "a data table on a long-named sheet",
    { sheets: longNamed({}), sensitivity: [{ cells: [LONG_CELL("B2")], inputs: [{ cell: LONG_CELL("A1"), values: [1, 2] }] }] },
  ],
  ["a style value", { sheets: sheetWith({}, [[{ v: 1, s: { color: LONG } }]]) }],
  ["a style key", { sheets: sheetWith({}, [[{ v: 1, s: { [LONG]: 1 } }]]) }],
  ["a border side", { sheets: sheetWith({}, [[{ v: 1, s: { border: { [LONG]: "thin" } } }]]) }],
  ["a border line", { sheets: sheetWith({}, [[{ v: 1, s: { border: { top: LONG } } }]]) }],
  ["a style that is not an object", { sheets: sheetWith({}, [[{ v: 1, s: LONG }]]) }],
  ["a conditional-format range", { sheets: sheetWith({ conditionalFormats: [{ range: LONG, type: "cellIs", operator: ">", value: 1 }] }) }],
  ["a conditional format that is not an object", { sheets: sheetWith({ conditionalFormats: [LONG] }) }],
  ["a conditional-format type", { sheets: sheetWith({ conditionalFormats: [rule({ type: LONG })] }) }],
  ["a data bar colour", { sheets: sheetWith({ conditionalFormats: [rule({ type: "dataBar", color: LONG })] }) }],
  ["a colour scale's colours", { sheets: sheetWith({ conditionalFormats: [rule({ type: "colorScale", colors: [LONG, "#000000"] })] }) }],
  ["a rank", { sheets: sheetWith({ conditionalFormats: [rule({ type: "top", rank: LONG })] }) }],
  ["a merge", { sheets: sheetWith({ merges: [LONG] }) }],
  ["a merge that is not text", { sheets: sheetWith({ merges: [{ range: LONG }] }) }],
  ["a note problem on a long-named sheet", { sheets: longNamed({ notes: [{ cell: "A1" }] }) }],
  ["a note's cell", { sheets: sheetWith({ notes: [{ cell: LONG, text: "t" }] }) }],
  ["a note's text that is not text", { sheets: sheetWith({ notes: [{ cell: "A1", text: [LONG] }] }) }],
  ["a note's author that is not text", { sheets: sheetWith({ notes: [{ cell: "A1", text: "t", author: [LONG] }] }) }],
  ["notes that are not a list", { sheets: sheetWith({ notes: LONG }) }],
  ["a note on a cell explained", { sheets: sheetWith({ notes: [{ cell: "A1", text: LONG, author: LONG }] }), explain: ["S!A1"] }],
  ["a validation problem on a long-named sheet", { sheets: longNamed({ validations: [rule({ type: "nope" })] }) }],
  ["a validation type", { sheets: sheetWith({ validations: [rule({ type: LONG })] }) }],
  ["a validation operator", { sheets: sheetWith({ validations: [rule({ type: "wholeNumber", operator: LONG, value: 1 })] }) }],
  ["a cell a validation refuses on a long-named sheet", { sheets: longNamed({ validations: [rule({ type: "wholeNumber", operator: ">", value: 5 })] }) }],
  ["a list validation's values", { sheets: sheetWith({ validations: [rule({ type: "list", values: [LONG] })] }) }],
  ["a custom validation's formula", { sheets: sheetWith({ validations: [rule({ type: "custom", formula: `=A1="${LONG}"` })] }) }],
  ["a pivot field", { sheets: sheetWith({ pivots: [{ ...PIVOT, rows: [LONG] }] }) }],
  ["a pivot filter field", { sheets: sheetWith({ pivots: [{ ...PIVOT, filters: [{ field: LONG, items: ["a"] }] }] }) }],
  ["a sheet name Excel does not allow", { sheets: [{ name: LONG, data: DATA }] }],
  ["a cell explained on a missing sheet", { sheets: sheetWith({}), explain: [`${LONG}!A1`] }],
  ["a sheet loaded from CSV text", { sheets: [{ name: LONG, csv: { text: "a,b\n1,2" } }] }],
  ["a solve on a long-named sheet", { sheets: longNamed({}), solve: [{ objective: LONG_CELL("B2"), goal: "max", changing: [LONG_CELL("A1")] }] }],
  ["a solve constraint", { sheets: sheetWith({}), solve: [{ objective: "S!B2", goal: "max", changing: ["S!A1"], constraints: [LONG] }] }],
  ["a solve naming a missing long-named sheet", { sheets: sheetWith({}), solve: [{ objective: "S!B2", goal: "max", changing: [LONG_CELL("A1")] }] }],
  ["a data-table input given no values", { sheets: sheetWith({}), sensitivity: [{ cells: ["S!B2"], inputs: [{ cell: `S!${LONG}`, values: [] }] }] }],
  ["a CSV field that looks like a decimal-comma number", { sheets: [{ name: "S", csv: { text: `a;b\n1,${"5".repeat(LONG_LENGTH)};2`, delimiter: ";" } }] }],
  ["a function that does not compile", { sheets: sheetWith({ functions: [{ name: "F".repeat(LONG_LENGTH), params: [], body: "return 1 +" }] }) }],
];

const THROWS: [string, Record<string, unknown>][] = [
  ["a sheet with bad rows", { sheets: [{ name: LONG, data: [LONG] }] }],
  ["a csv file", { sheets: [{ name: "S", csv: { file: LONG } }] }],
  ["a csv file under artifacts", { sheets: [{ name: "S", csv: { file: `artifacts/${LONG}.csv` } }] }],
  ["a csv sheet's name", { sheets: [{ name: LONG, csv: { text: "a", file: "artifacts/a.csv" } }] }],
  ["an xlsx file", { xlsx: { file: LONG } }],
  ["an xlsx file under artifacts", { xlsx: { file: `artifacts/${LONG}.xlsx` } }],
];

const CONTEXTS: [string, () => ToolContext][] = [
  ["inline", () => ({})],
  ["with files.artifacts", () => hostContext(memoryFiles())],
];

const assertBounded = (text: string): void => {
  assert.ok(text.length < REPLY_BOUND, `${text.length} characters: ${text.slice(0, REPLY_BOUND)}`);
  assert.match(text, CUT_MARK);
};

const errorText = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return assert.fail("expected a throw");
};

describe("a long value written is quoted back cut short", () => {
  CONTEXTS.forEach(([context, makeContext]) => {
    REPLIES.forEach(([label, args]) =>
      it(`in the reply, ${context}: ${label}`, async () => {
        const result = await executeSpreadsheet(makeContext(), { title: "T", ...args });
        assertBounded(result.message ?? "");
      }),
    );
    THROWS.forEach(([label, args]) =>
      it(`in the error, ${context}: ${label}`, async () => assertBounded(await errorText(() => executeSpreadsheet(makeContext(), { title: "T", ...args })))),
    );
  });

  it("calculatedRange's errors", async () => {
    assertBounded(await errorText(async () => calculatedRange([{ name: "S", data: DATA }], LONG)));
    assertBounded(await errorText(async () => calculatedRange([{ name: "S", data: DATA }], `'${LONG}'!A1`)));
  });

  it("the note about an opened .xlsx file", () => {
    const sheet = { name: LONG, rows: 1, totalRows: 2, columns: 1, formulas: 0, hidden: true, legacyArrays: 0 };
    const report = {
      sheets: [sheet],
      leftOut: [LONG],
      keptAsValues: { external: 0, table: 0, name: 1 },
      definedNames: [{ name: LONG, reason: `it reads the name ${LONG}` }],
      namesRead: [LONG],
      date1904: false,
    };
    assertBounded(xlsxImportNote(`artifacts/${LONG}.xlsx`, report, []));
  });

  it("a row or column edit's problems", () => {
    const span = axisRangeOf(LONG, "row");
    assert.ok(typeof span === "string");
    assertBounded(span);
    const change = withAxisChange([{ name: "S", data: DATA }], { sheet: LONG, axis: "row", kind: "insert", at: 0, count: 1 });
    assert.ok(typeof change === "string");
    assertBounded(change);
  });

  it("a spreadsheet file's path when saved, loaded, refused or unreadable", async () => {
    const path = `artifacts/spreadsheets/${LONG}.json`;
    const files = memoryFiles();
    const saved = await executeSpreadsheetDispatch(files, { kind: "saveSpreadsheet", path, sheets: [{ name: "S", data: DATA }] });
    assertBounded(saved.message ?? "");
    assertBounded((await executeSpreadsheetDispatch(files, { kind: "loadSpreadsheet", path })).message ?? "");
    const stale = await executeSpreadsheetDispatch(files, { kind: "saveSpreadsheet", path, sheets: [], baseVersion: "stale" });
    assertBounded(stale.message ?? "");
    files.store.set(`spreadsheets/${LONG}.json`, "{}");
    await assert.rejects(executeSpreadsheetDispatch(files, { kind: "loadSpreadsheet", path }), (error: Error) => {
      assertBounded(error.message);
      return true;
    });
    await assert.rejects(readCalculatedRange(files, path, "S!A1"), (error: Error) => {
      assertBounded(error.message);
      return true;
    });
  });
});

const SAVED = "artifacts/spreadsheets/2026/12/00112233445566aa.json";
/** An edit of a saved one-sheet workbook, its sheet named `sheet`, at `path`, with `extra` arguments. */
const editCall = async (edits: unknown[], extra: Partial<SpreadsheetEditArgs> = {}, path: string = SAVED, sheet: string = "S"): Promise<string> => {
  const files = memoryFiles({ [SAVED.slice("artifacts/".length)]: JSON.stringify([{ name: sheet, data: DATA }]) });
  const args: SpreadsheetEditArgs = { title: "T", path, edits: [], ...extra };
  Object.assign(args, { edits });
  try {
    return (await pluginCore.execute(hostContext(files), args)).message;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};
const EDITS: [string, () => Promise<string>][] = [
  ["a sheet added with a long name", () => editCall([{ op: "addSheet", name: LONG, rows: [[{ v: 1 }]] }])],
  ["a sheet renamed to a long name", () => editCall([{ op: "renameSheet", sheet: "S", name: LONG }])],
  ["a cell that is no cell", () => editCall([{ op: "set", cell: LONG, v: 1 }])],
  ["a cell on a missing long-named sheet", () => editCall([{ op: "set", cell: LONG_CELL("A1"), v: 1 }])],
  ["rows written from a range", () => editCall([{ op: "setRows", cell: `A1:${LONG}`, rows: [[{ v: 1 }]] }])],
  ["rows appended to a missing long-named sheet", () => editCall([{ op: "appendRows", sheet: LONG, rows: [[{ v: 1 }]] }])],
  ["a missing long-named sheet deleted", () => editCall([{ op: "deleteSheet", sheet: LONG }])],
  ["rows inserted on a long-named sheet", () => editCall([{ op: "insertRows", range: LONG_CELL("1:1") }], {}, SAVED, LONG)],
  ["a stale long baseVersion", () => editCall([{ op: "set", cell: "S!A1", v: 1 }], { baseVersion: LONG })],
  ["a long path with no saved workbook", () => editCall([{ op: "set", cell: "S!A1", v: 1 }], {}, `artifacts/spreadsheets/${LONG}.json`)],
];

describe("an edit of a saved workbook quotes a long value back cut short", () => {
  EDITS.forEach(([label, run]) => it(label, async () => assertBounded(await run())));
});
