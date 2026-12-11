// Opening a workbook keeps its defined names (#1525). Ground truth: the plugin's own Download opened again (the same
// names, formulas and answers), a file openpyxl writes with LibreOffice's answers for it (fixtures/xlsx-names, from
// tests/tools/generate_xlsx_names_fixture.py), and Excel's own defined_names.xlsx in test_xlsxExcelSaved.ts.
// Rerun the generated cases with XLSX_NAMES_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  importedNames,
  MAX_BLOCKED_ENTRIES,
  MAX_NAME_DEFINITION_LENGTH,
  MAX_XLSX_NAMES,
  MAX_XLSX_NAMES_READ,
  type NameSheets,
  type StoredName,
} from "../../src/core/xlsxNameImport.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { importedFormula, type ImportedFormula } from "../../src/core/xlsxFormulaImport.js";
import { isRegisteredFunction } from "../../src/core/functionList.js";
import { engineSheetsOf } from "../../src/core/engineSheets.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { calculateSheet } from "../../src/engine/index.js";
import { parseSingleCellRef } from "../../src/engine/formulaRefs.js";
import { isSpreadsheetErrorValue } from "../../src/engine/spreadsheet-errors.js";
import type { DefinedNameSpec } from "../../src/engine/definedNames.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles } from "./xlsxBooks.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";
import { indexToColumn } from "../../src/engine/parser.js";

// A run of names visited once each takes well under this; one rescanned per name takes far longer.
const LONG_RUN_MS = 5_000;
const SHEETS: NameSheets = { workbook: ["Model", "Chart1", "Other Sheet"], opened: ["Model", "Other Sheet"] };
const imported = (names: StoredName[], sheets = SHEETS) => importedNames(names, sheets, isRegisteredFunction);
const notKept = (names: StoredName[]): Record<string, string> => Object.fromEntries(imported(names).notKept.map(({ name, reason }) => [name, reason]));

describe("importedNames: one name", () => {
  it("puts a workbook name on the sheet its definition reads, else the first, and a sheet's own name on its sheet", () => {
    const result = imported([
      { Name: "Rate", Ref: "'Other Sheet'!$B$2", Comment: "from the report" },
      { Name: "Half", Ref: "0.5" },
      { Name: "Local", Ref: "'Other Sheet'!$A$1", Sheet: 2 },
    ]);
    assert.deepEqual(result.names, [
      [{ name: "Half", refersTo: "=0.5" }],
      [
        { name: "Rate", refersTo: "='Other Sheet'!$B$2", comment: "from the report" },
        { name: "Local", refersTo: "='Other Sheet'!$A$1", scope: "sheet" },
      ],
    ]);
    assert.deepEqual(result.notKept, []);
  });

  it("reads a definition as a cell's formula: stored prefixes dropped, ANCHORARRAY as #", () => {
    const result = imported([
      { Name: "Twice", Ref: "_xlfn.LAMBDA(_xlpm.x,_xlpm.x*2)" },
      { Name: "Spill", Ref: "_xlfn.ANCHORARRAY(Model!$A$1)" },
    ]);
    assert.deepEqual(result.names[0], [
      { name: "Twice", refersTo: "=LAMBDA(x,x*2)" },
      { name: "Spill", refersTo: "=Model!$A$1#" },
    ]);
  });

  it("does not keep a name Excel reads otherwise than a name here, saying why", () => {
    assert.deepEqual(
      notKept([
        { Name: "Ext", Ref: "[1]Sheet1!$A$1" },
        { Name: "Col", Ref: "Sales[Amount]" },
        { Name: "Rel", Ref: "Model!B1" },
        { Name: "Gone", Ref: "#REF!" },
        { Name: "Handle", Ref: " #N/A " },
        { Name: "Empty", Ref: "" },
        { Name: "Equals", Ref: "=1" },
        { Name: "SpacedEquals", Ref: " =Model!$A$1" },
        { Name: "NoRef" },
        { Name: "OnChart", Ref: "1", Sheet: 1 },
        { Name: "Past", Ref: "1", Sheet: 9 },
      ]),
      {
        Ext: "it reads another workbook",
        Col: "it uses an Excel table's structured reference",
        Rel: "Excel reads its relative references from the cell using it",
        Gone: "it holds only #REF!",
        Handle: "it holds only #N/A",
        Empty: "its definition could not be read",
        Equals: 'its definition begins with "=", which is no formula Excel reads',
        SpacedEquals: 'its definition begins with "=", which is no formula Excel reads',
        NoRef: "its definition could not be read",
        OnChart: "its sheet was not opened",
        Past: "its sheet was not opened",
      },
    );
  });

  it("does not keep a name the engine refuses, with the engine's own reason", () => {
    const reasons = notKept([
      { Name: "R", Ref: "1" },
      { Name: "A1", Ref: "1" },
      { Name: "\\Back", Ref: "1" },
      { Name: "SUM", Ref: "_xlfn.LAMBDA(_xlpm.x,_xlpm.x)" },
    ]);
    assert.deepEqual(Object.keys(reasons), ["R", "A1", "\\Back", "SUM"]);
    assert.match(reasons["SUM"] ?? "", /built-in function/);
    assert.deepEqual(imported([{ Name: "SUM", Ref: "Model!$A$1" }]).notKept, []);
  });

  it("leaves Excel's built-in names and newer-function placeholders out, and skips entries that are no name", () => {
    const stored: unknown = [
      { Name: "_xlnm.Print_Area", Ref: "Model!$A$1:$B$2", Sheet: 0 },
      { Name: "_xlfn.CONCAT", Ref: "#NAME?" },
      { Name: "" },
      { Name: 7 },
      null,
      "Rate",
    ];
    assert.deepEqual(importedNames(stored, SHEETS, isRegisteredFunction), {
      names: [[], []],
      notKept: [],
      blocked: [new Set(), new Set()],
      qualified: { fileNames: new Set(), ownKept: new Set() },
    });
    assert.deepEqual(importedNames(undefined, SHEETS, isRegisteredFunction).names, [[], []]);
    assert.deepEqual(importedNames({ Name: "Rate" }, SHEETS, isRegisteredFunction).notKept, []);
  });
});

/** `formula`, on opened sheet `sheet` of a workbook holding `names`, as the import reads it. */
function formulaOn(names: StoredName[], sheet: number, formula: string): ImportedFormula {
  const result = imported(names);
  return importedFormula(formula, result.blocked[sheet] ?? new Set(), {
    tables: new Map(),
    refused: new Set(),
    qualified: result.qualified,
    cell: { sheet: "Model", row: 0, col: 0 },
  });
}

describe("importedNames: names reading names", () => {
  it("drops a name reading a name not kept, followed through a chain", () => {
    assert.deepEqual(
      notKept([
        { Name: "Ext", Ref: "[1]S!$A$1" },
        { Name: "Bb", Ref: "Ext*2" },
        { Name: "Cc", Ref: "Bb+1" },
        { Name: "Dd", Ref: "Model!$A$1" },
      ]),
      {
        Ext: "it reads another workbook",
        Bb: 'it reads the name "Ext", not kept',
        Cc: 'it reads the name "Bb", not kept',
      },
    );
  });

  it("follows the definition a name sees: a sheet's own name over the workbook's, a workbook name only the workbook's", () => {
    const names: StoredName[] = [
      { Name: "Qty", Ref: "[1]S!$A$1" },
      { Name: "Qty", Ref: "'Other Sheet'!$A$1", Sheet: 2 },
      { Name: "Local", Ref: "Qty*2", Sheet: 2 },
      { Name: "Global", Ref: "Qty*2" },
    ];
    const result = imported(names);
    assert.deepEqual(
      result.notKept.map(({ name }) => name),
      ["Qty", "Global"],
    );
    assert.deepEqual(
      result.blocked.map((keys) => [...keys].toSorted()),
      [["GLOBAL", "QTY"], ["GLOBAL"]],
    );
  });

  it("blocks a sheet's own name not kept where a plain read sees it, and keeps the first of two in one scope", () => {
    const result = imported([
      { Name: "Own", Ref: "[1]S!$A$1", Sheet: 0 },
      { Name: "Twin", Ref: "Model!$A$1" },
      { Name: "TWIN", Ref: "Model!$A$2" },
    ]);
    assert.deepEqual(result.notKept, [
      { name: "Own", reason: "it reads another workbook" },
      { name: "TWIN", reason: "it is defined twice" },
    ]);
    assert.deepEqual(
      result.blocked.map((keys) => Array.from(keys)),
      [["OWN"], []],
    );
  });

  it("answers a Sheet!Name read only where the sheet keeps its own name, as the engine reads no other", () => {
    const workbookRate: StoredName[] = [{ Name: "Rate", Ref: "1" }];
    assert.deepEqual(formulaOn(workbookRate, 0, "'Other Sheet'!Rate*2"), { blocker: "name", names: ["Rate"] });
    assert.deepEqual(formulaOn(workbookRate, 0, "Rate*2"), { formula: "=Rate*2" });
    const ownRate: StoredName[] = [
      { Name: "Rate", Ref: "[1]S!$A$1" },
      { Name: "Rate", Ref: "2", Sheet: 2 },
    ];
    assert.deepEqual(formulaOn(ownRate, 0, "'Other Sheet'!Rate*2"), { formula: "='Other Sheet'!Rate*2" });
    assert.deepEqual(formulaOn(ownRate, 0, "Rate*2"), { blocker: "name", names: ["Rate"] });
    assert.deepEqual(formulaOn([{ Name: "Own", Ref: "[1]S!$A$1", Sheet: 0 }], 1, "Model!Own"), { blocker: "name", names: ["Own"] });
    assert.deepEqual(formulaOn([{ Name: "Local", Ref: "1", Sheet: 1 }], 0, "Chart1!Local"), { blocker: "name", names: ["Local"] });
    assert.deepEqual(formulaOn([{ Name: "Rate", Ref: "1" }], 0, "INDIRECT(\"'Other Sheet'!Rate\")"), { blocker: "name", names: ["Rate"] });
    assert.deepEqual(formulaOn([], 0, "Other!Nothing"), { formula: "=Other!Nothing" });
  });

  it("drops a name reading a chart sheet or a sheet the file does not hold, and keeps one reading an opened sheet", () => {
    assert.deepEqual(
      notKept([
        { Name: "Missing", Ref: "Missing!$A$1" },
        { Name: "OnChart", Ref: "Chart1!$A$1" },
        { Name: "Quoted", Ref: "SUM('Other Sheet'!$A$1,'Gone Sheet'!$B$2)" },
        { Name: "Fine", Ref: "'Other Sheet'!$A$1+model!$B$1" },
        { Name: "Span", Ref: "SUM(Missing:Model!$A$1)" },
        { Name: "QuotedSpan", Ref: "SUM('Gone:Model'!$A$1)" },
        { Name: "Range", Ref: "SUM(Model!$A$1:Model!$B$2)" },
      ]),
      {
        Missing: "it reads a sheet that was not opened",
        OnChart: "it reads a sheet that was not opened",
        Quoted: "it reads a sheet that was not opened",
        Span: "it reads a sheet that was not opened",
        QuotedSpan: "it reads a sheet that was not opened",
      },
    );
    const spanned = notKept([{ Name: "Both", Ref: "SUM(Model:'Other Sheet'!$A$1)" }]);
    assert.notEqual(spanned["Both"], "it reads a sheet that was not opened");
  });

  it("drops a name calling a name not kept as a function, but not one calling a built-in of the same spelling", () => {
    assert.deepEqual(notKept([{ Name: "Gone" }, { Name: "Uses", Ref: "Gone(1)" }, { Name: "Sum", Ref: "Model!A1" }, { Name: "Total", Ref: "SUM(1,2)" }]), {
      Gone: "its definition could not be read",
      Uses: 'it reads the name "Gone", not kept',
      Sum: "Excel reads its relative references from the cell using it",
    });
  });

  it("drops a name handing INDIRECT a name not kept", () => {
    assert.deepEqual(
      notKept([
        { Name: "Gone", Ref: "Model!A1" },
        { Name: "Uses", Ref: 'INDIRECT("Gone")' },
      ]),
      {
        Gone: "Excel reads its relative references from the cell using it",
        Uses: 'it reads the name "Gone", not kept',
      },
    );
  });

  it("names a name of a sheet not opened as not kept, a plain read of it blocked nowhere", () => {
    const result = imported([{ Name: "Local", Ref: "1", Sheet: 1 }]);
    assert.deepEqual(result.notKept, [{ name: "Local", reason: "its sheet was not opened" }]);
    assert.deepEqual(
      result.blocked.map((keys) => Array.from(keys)),
      [[], []],
    );
  });

  it(`keeps at most ${MAX_XLSX_NAMES} names, counting only names it could keep, and visits a long chain once each`, () => {
    const chain: StoredName[] = Array.from({ length: MAX_XLSX_NAMES + 1 }, (_, index) => ({
      Name: `Link_${index}`,
      Ref: index === 0 ? "[1]S!$A$1" : `Link_${index - 1}+1`,
    }));
    assert.equal(imported(chain.toReversed()).notKept.length, MAX_XLSX_NAMES + 1);
    const unreadable: StoredName[] = Array.from({ length: MAX_XLSX_NAMES }, (_, index) => ({ Name: `Bad_${index}` }));
    assert.deepEqual(imported([...unreadable, { Name: "Rate", Ref: "1" }]).names[0], [{ name: "Rate", refersTo: "=1" }]);
    const constants: StoredName[] = Array.from({ length: MAX_XLSX_NAMES + 1 }, (_, index) => ({ Name: `Const_${index}`, Ref: String(index) }));
    const capped = imported(constants);
    assert.equal(capped.names[0]?.length, MAX_XLSX_NAMES);
    assert.deepEqual(capped.notKept, [{ name: `Const_${MAX_XLSX_NAMES}`, reason: `an opened workbook keeps at most ${MAX_XLSX_NAMES} names` }]);
  });

  it("counts the cap after dropping names that read names not kept, and drops the readers of a name the cap cut", () => {
    const fill = (count: number): StoredName[] => Array.from({ length: count }, (_, index) => ({ Name: `Good_${index}`, Ref: "1" }));
    const dropped = imported([{ Name: "Ext", Ref: "[1]S!$A$1" }, { Name: "Gone", Ref: "Ext" }, ...fill(MAX_XLSX_NAMES - 1), { Name: "Last", Ref: "1" }]);
    assert.equal(dropped.names[0]?.length, MAX_XLSX_NAMES);
    assert.deepEqual(
      dropped.notKept.map(({ name }) => name),
      ["Ext", "Gone"],
    );
    const cut = imported([{ Name: "ReadsOver", Ref: "Over*2" }, ...fill(MAX_XLSX_NAMES - 1), { Name: "Over", Ref: "1" }]);
    assert.deepEqual(cut.notKept, [
      { name: "ReadsOver", reason: 'it reads the name "Over", not kept' },
      { name: "Over", reason: `an opened workbook keeps at most ${MAX_XLSX_NAMES} names` },
    ]);
  });

  it(`keeps no name of a file holding more than ${MAX_XLSX_NAMES_READ}, blocking every one on every sheet`, () => {
    const many: StoredName[] = Array.from({ length: MAX_XLSX_NAMES_READ }, (_, index) => ({ Name: `Many_${index}`, Ref: "1" }));
    const result = imported([...many, { Name: "Later", Ref: "1" }]);
    assert.deepEqual(result.names, [[], []]);
    assert.equal(result.notKept.length, MAX_XLSX_NAMES_READ + 1);
    assert.deepEqual(result.notKept.at(-1), { name: "Later", reason: `the file holds more than ${MAX_XLSX_NAMES_READ} names` });
    assert.equal(result.blocked[0], result.blocked[1]);
    assert.ok(result.blocked[0]?.has("LATER"));
  });

  it("shares one blocked set among the sheets without names of their own", () => {
    const sheets: NameSheets = { workbook: ["A", "B", "C"], opened: ["A", "B", "C"] };
    const result = imported(
      [
        { Name: "Gone", Ref: "[1]S!$A$1" },
        { Name: "Gone", Ref: "1", Sheet: 1 },
      ],
      sheets,
    );
    assert.equal(result.blocked[0], result.blocked[2]);
    assert.deepEqual(
      result.blocked.map((keys) => Array.from(keys)),
      [["GONE"], [], ["GONE"]],
    );
  });

  it(`keeps no name when the sheets with names of their own would copy more than ${MAX_BLOCKED_ENTRIES} blocked entries`, () => {
    const opened = Array.from({ length: 300 }, (_, index) => `S${index}`);
    const dropped: StoredName[] = Array.from({ length: Math.ceil(MAX_BLOCKED_ENTRIES / opened.length) + 1 }, (_, index) => ({
      Name: `Gone_${index}`,
      Ref: "[1]S!$A$1",
    }));
    const local: StoredName[] = opened.map((_, index) => ({ Name: "Local", Ref: "1", Sheet: index }));
    const result = imported([...dropped, ...local], { workbook: opened, opened });
    assert.equal(result.names.flat().length, 0);
    assert.deepEqual(result.notKept.at(-1), { name: "Local", reason: "its sheets hold too many names of their own to follow" });
  });

  it("follows a long run of one spelling defined again and again once each", () => {
    const twins: StoredName[] = Array.from({ length: MAX_XLSX_NAMES_READ }, (_, index) => ({ Name: "Twin", Ref: index === 0 ? "[1]S!$A$1" : "Twin" }));
    const started = performance.now();
    // The first kept one takes the spelling's place from the one reading another workbook; every later one is a twin.
    assert.equal(imported(twins).notKept.length, MAX_XLSX_NAMES_READ - 1);
    assert.ok(performance.now() - started < LONG_RUN_MS, "the run took too long");
  });

  it("reads a name a definition writes with a stored prefix, a LAMBDA parameter of the same spelling aside, and refuses an overlong definition", () => {
    assert.deepEqual(
      notKept([
        { Name: "Rate", Ref: "[1]Sheet1!$A$1" },
        { Name: "Uses", Ref: "_xlfn.Rate+1" },
      ]),
      {
        Rate: "it reads another workbook",
        Uses: 'it reads the name "Rate", not kept',
      },
    );
    assert.deepEqual(
      notKept([
        { Name: "Rate", Ref: "[1]Sheet1!$A$1" },
        { Name: "Fn", Ref: "_xlfn.LAMBDA(_xlpm.Rate,_xlpm.Rate*2)" },
      ]),
      {
        Rate: "it reads another workbook",
      },
    );
    assert.deepEqual(notKept([{ Name: "Long", Ref: "1+".repeat(MAX_NAME_DEFINITION_LENGTH) + "1" }]), {
      Long: `its definition is longer than Excel's ${MAX_NAME_DEFINITION_LENGTH} characters`,
    });
  });

  it("lets a kept definition take its spelling's place from an earlier one not kept, and refuses a sheet given otherwise than by index", () => {
    const result = imported([
      { Name: "Rate", Ref: "" },
      { Name: "RATE", Ref: "1" },
      { Name: "Uses", Ref: "Rate*2" },
      { Name: "Local", Ref: "1", Sheet: "0" },
      { Name: "Half", Ref: "1", Sheet: 0.5 },
    ]);
    assert.deepEqual(result.names[0], [
      { name: "RATE", refersTo: "=1" },
      { name: "Uses", refersTo: "=Rate*2" },
    ]);
    assert.deepEqual(result.notKept, [
      { name: "Rate", reason: "its definition could not be read" },
      { name: "Local", reason: "its sheet could not be read" },
      { name: "Half", reason: "its sheet could not be read" },
    ]);
  });

  it("reads Sheet!Name as that sheet's own name: dropped with it, kept when the same spelling elsewhere is dropped", () => {
    const sheetOwn = notKept([
      { Name: "Local", Ref: "[1]Other!$A$1", Sheet: 0 },
      { Name: "Global", Ref: "Model!Local" },
    ]);
    assert.deepEqual(sheetOwn, { Local: "it reads another workbook", Global: 'it reads the name "Local", not kept' });
    const elsewhere = imported([
      { Name: "Local", Ref: "Model!$A$1", Sheet: 0 },
      { Name: "Local", Ref: "[1]Other!$A$1" },
      { Name: "Global", Ref: "'Other Sheet'!$B$1+Model!Local" },
    ]);
    assert.deepEqual(elsewhere.notKept, [{ name: "Local", reason: "it reads another workbook" }]);
    assert.deepEqual(
      notKept([
        { Name: "Lost", Ref: "'Other Sheet'!Nowhere+0" },
        { Name: "Nowhere", Ref: "1" },
      ]),
      {
        Lost: "it reads Other Sheet!Nowhere, not kept",
      },
    );
  });
});

/** The opened workbook's calculated value at `Sheet!A1` of every address of `answers`, errors as their codes. */
function answersOf(sheets: readonly SpreadsheetSheet[], addresses: readonly string[]): Record<string, unknown> {
  const engineSheets = engineSheetsOf([...sheets]);
  const values = new Map(engineSheets.map((sheet) => [sheet.name, calculateSheet(sheet, engineSheets, { skipFormatting: true }).data]));
  return Object.fromEntries(
    addresses.map((address) => {
      const [sheet = "", cell = ""] = address.split("!");
      const at = parseSingleCellRef(cell);
      const value = at === null ? undefined : values.get(sheet)?.[at.row]?.[at.col];
      return [address, isSpreadsheetErrorValue(value) ? value.code : value];
    }),
  );
}

const opened = async (bytes: Uint8Array): Promise<{ sheets: SpreadsheetSheet[]; note: string }> =>
  openedWorkbook({ file: "artifacts/uploads/book.xlsx" }, bytesFiles({ "uploads/book.xlsx": bytes }));

describe("a file openpyxl writes, opened", () => {
  const fixture = new URL("./fixtures/xlsx-names/", import.meta.url);
  const expected: { names: { name: string; sheet: number | null; ref: string }[]; answers: Record<string, unknown> } = JSON.parse(
    readFileSync(new URL("openpyxl_names.json", fixture), "utf8"),
  );

  it("keeps each name openpyxl reads that a name here reads alike, and each formula using one answers what LibreOffice recalculates", async () => {
    const { sheets, note } = await opened(new Uint8Array(readFileSync(new URL("openpyxl_names.xlsx", fixture))));
    const kept = sheets.flatMap((sheet) => (sheet.names ?? []).map((spec) => `${spec.name}=${spec.refersTo}`)).toSorted();
    const notKeptNames = new Set(["Rel", "Gone", "UsesGone"]);
    const read = expected.names.filter(({ name }) => !notKeptNames.has(name)).map(({ name, ref }) => `${name}==${ref}`);
    assert.deepEqual(kept, read.toSorted());
    assert.match(
      note,
      /defined names not kept: "Rel" \(Excel reads its relative references from the cell using it\), "Gone" \(it holds only #REF!\), "UsesGone" \(it reads the name "Gone", not kept\)/,
    );
    const recalculated = Object.keys(expected.answers).filter((address) => !["Model!D1", "Model!D2"].includes(address));
    assert.deepEqual(answersOf(sheets, recalculated), Object.fromEntries(recalculated.map((address) => [address, expected.answers[address]])));
  });
});

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const SEED = Number(process.env["XLSX_NAMES_SEED"] ?? 1525);
const WORKBOOKS = 25;
const NAMES = ["Rate", "Qty", "Items", "Half", "Twice", "Total"];

const ROWS_READ = 3;
const LARGEST_CONSTANT = 100;
const SHARE_PICKED = 0.6;
const SHARE_OWN = 0.3;
const MAX_SHEETS = 3;

/** A defined name of a generated kind: a cell, a range, a constant, text, a LAMBDA, or a formula of a name before it
 *  that it sees (a workbook name sees only the workbook's). Each sheet's names are its own spellings, so no two clash. */
function generatedName(random: Random, base: string, sheet: string, before: readonly DefinedNameSpec[]): DefinedNameSpec {
  const own: Pick<DefinedNameSpec, "scope"> = random() < SHARE_OWN ? { scope: "sheet" } : {};
  // A LAMBDA used as a value is left out of a download, as Excel cannot store it, so no name multiplies one.
  const seen = before.filter((spec) => (own.scope === "sheet" || spec.scope !== "sheet") && !spec.refersTo.includes("LAMBDA")).map((spec) => spec.name);
  const kinds = [
    `='${sheet}'!$B$${1 + Math.floor(random() * ROWS_READ)}`,
    `='${sheet}'!$A$1:$B$${ROWS_READ}`,
    String(Math.floor(random() * LARGEST_CONSTANT)),
    "text",
    "=LAMBDA(x, x*3)",
    seen.length === 0 ? "7" : `=${pick(random, seen)}*2`,
  ];
  return { name: `${base}_${sheet.replace(" ", "")}`, refersTo: pick(random, kinds), ...own };
}

/** A sheet whose cells use the names: each name in a SUM, or called when it is a LAMBDA. */
function generatedSheet(random: Random, index: number): SpreadsheetSheet {
  const name = `S ${index}`;
  const names = NAMES.filter(() => random() < SHARE_PICKED).reduce<DefinedNameSpec[]>((made, base) => made.concat(generatedName(random, base, name, made)), []);
  const uses = names.map((spec) => ({ v: spec.refersTo.includes("LAMBDA") ? `=${spec.name}(2)` : `=IFERROR(SUM(${spec.name}),${spec.name})` }));
  return { name, data: [[{ v: 1 }, { v: 2 }], [{ v: 3 }, { v: 4 }], [{ v: 5 }, { v: 6 }], uses], names };
}

/** The workbook's names: its workbook names, wherever a sheet holds them (a file does not say which), and each sheet's own. */
const namesByScope = (sheets: readonly SpreadsheetSheet[]): { workbook: string[]; own: string[][] } => ({
  workbook: sheets
    .flatMap((sheet) => sheet.names ?? [])
    .filter(({ scope }) => scope !== "sheet")
    .map(({ name }) => name)
    .toSorted(),
  own: sheets.map((sheet) => (sheet.names ?? []).filter(({ scope }) => scope === "sheet").map(({ name }) => name)),
});

describe("the plugin's own Download opened again, over generated workbooks", () => {
  it(`keeps every name and every formula, answering what the workbook did (seed ${SEED})`, async () => {
    const random = seededRandom(SEED);
    const counts = { names: 0, formulas: 0 };
    const books = Array.from({ length: WORKBOOKS }, () =>
      Array.from({ length: 1 + Math.floor(random() * MAX_SHEETS) }, (_, index) => generatedSheet(random, index)),
    );
    await Promise.all(
      books.map(async (sheets, round) => {
        const label = `seed ${SEED} workbook ${round}: ${JSON.stringify(sheets)}`;
        const back = await opened(xlsxBytes(sheets, OPTIONS));
        assert.doesNotMatch(back.note, /not kept: "|could not be kept as formulas/, label);
        const addresses = sheets.flatMap((sheet) => (sheet.data[3] ?? []).map((_, col) => `${sheet.name}!${indexToColumn(col)}4`));
        assert.deepEqual(answersOf(back.sheets, addresses), answersOf(sheets, addresses), label);
        assert.deepEqual(namesByScope(back.sheets), namesByScope(sheets), label);
        counts.names += sheets.reduce((total, sheet) => total + (sheet.names?.length ?? 0), 0);
        counts.formulas += addresses.length;
      }),
    );
    assert.ok(counts.names > 0 && counts.formulas > 0, JSON.stringify(counts));
  });
});
