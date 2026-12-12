// Sheet visibility and outline grouping: the rules in both directions (sheetVisibility.ts, outlineGroup.ts, the outline
// parts of sheetLayout.ts and the .xlsx markup readers), the setSheet / deleteSheet / groupRows / groupColumns edits,
// and files Excel and LibreOffice saved (fixtures/xlsx-layout, see its NOTICE).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../../src/engine/functions/index.js";
import { hiddenFieldOf, isShown, readSheetVisibility, writtenHiddenCodes } from "../../src/core/sheetVisibility.ts";
import { groupedEntries } from "../../src/core/outlineGroup.ts";
import { readSheetLayout } from "../../src/core/sheetLayout.ts";
import { partsAt } from "../../src/core/axisSpans.ts";
import { seededRandom, type Random } from "../engine/seededRandom.ts";
import { withOutlineParts } from "../../src/core/xlsxAxisParts.ts";
import { markupLayout } from "../../src/core/xlsxLayoutMarkup.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import { openedWorkbook } from "../../src/core/xlsxImport.ts";
import { pluginCore } from "../../src/core/plugin.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";
import { bytesFiles } from "./xlsxBooks.ts";
import { hostContext, memoryFiles } from "./memoryFiles.ts";

const FIXTURES = new URL("./fixtures/xlsx-layout/", import.meta.url);

const attributes = (entries: Record<string, string>): ReadonlyMap<string, string> => new Map(Object.entries(entries));

const opened = async (file: string): Promise<SpreadsheetSheet[]> =>
  (await openedWorkbook({ file: `artifacts/${file}` }, bytesFiles({ [file]: new Uint8Array(readFileSync(new URL(file, FIXTURES))) }))).sheets;

describe("readSheetVisibility and the SheetJS codes", () => {
  it("reads shown, hidden and very hidden", () => {
    [undefined, null, false].forEach((written) => assert.deepEqual(readSheetVisibility(written), { visibility: "visible", problem: null }));
    assert.deepEqual(readSheetVisibility(true), { visibility: "hidden", problem: null });
    assert.deepEqual(readSheetVisibility("veryHidden"), { visibility: "veryHidden", problem: null });
    assert.equal(isShown({}), true);
    assert.equal(isShown({ hidden: "veryHidden" }), false);
  });

  it("shows a sheet whose hidden cannot be read, and names the value", () => {
    ["hidden", "VeryHidden", 1, {}].forEach((written) => {
      const read = readSheetVisibility(written);
      assert.equal(read.visibility, "visible");
      assert.match(read.problem ?? "", /is not true, false or "veryHidden"/);
    });
  });

  it("turns SheetJS's Hidden codes into the field, and back, keeping one sheet shown", () => {
    assert.deepEqual([0, 1, 2, undefined, 3, "1"].map(hiddenFieldOf), [{}, { hidden: true }, { hidden: "veryHidden" }, {}, {}, {}]);
    assert.deepEqual(writtenHiddenCodes([{}, { hidden: true }, { hidden: "veryHidden" }]), [0, 1, 2]);
    assert.deepEqual(writtenHiddenCodes([{ hidden: true }, { hidden: "veryHidden" }]), [0, 2]);
    assert.deepEqual(writtenHiddenCodes([]), []);
  });
});

const OUTLINE_SEED = Number(process.env["SHEET_OUTLINE_SEED"] ?? Date.now() % 1_000_000);
const OUTLINE_TRIALS = 300;
const OUTLINE_LINES = 12;

/** An entry over a short span of rows setting level 0 to 7, collapsed true or false, or both. */
const outlineEntry = (random: Random): { first: number; last: number; level?: number; collapsed?: boolean } => {
  const first = Math.floor(random() * OUTLINE_LINES);
  const last = Math.min(OUTLINE_LINES - 1, first + Math.floor(random() * 4));
  return {
    first,
    last,
    ...(random() < 0.6 ? { collapsed: random() < 0.5 } : { level: Math.floor(random() * 8) }),
    ...(random() < 0.5 ? { level: Math.floor(random() * 8) } : {}),
  };
};

/** The level and collapsed mark of `index` read entry by entry, the last to give each winning, level 0 and false meaning none. */
const modelOutlineAt = (entries: readonly ReturnType<typeof outlineEntry>[], index: number): [number, boolean] => {
  const covering = entries.filter(({ first, last }) => first <= index && index <= last);
  const level = covering.findLast((entry) => entry.level !== undefined)?.level ?? 0;
  return [level, covering.findLast((entry) => entry.collapsed !== undefined)?.collapsed === true];
};

describe(`outline clears in rows entries (seed ${OUTLINE_SEED})`, () => {
  it("a later level 0 or collapsed false clears an earlier entry's, and neither is kept", () => {
    console.log(`SHEET_OUTLINE_SEED=${OUTLINE_SEED}`);
    const random = seededRandom(OUTLINE_SEED);
    Array.from({ length: OUTLINE_TRIALS }).forEach((_, trial) => {
      const entries = Array.from({ length: 1 + Math.floor(random() * 5) }, () => outlineEntry(random));
      const written = entries.map(({ first, last, ...parts }) => ({ row: `${first + 1}:${last + 1}`, ...parts }));
      const { layout, problems } = readSheetLayout({ rows: written });
      const context = `seed ${OUTLINE_SEED}, trial ${trial}: ${JSON.stringify(written)}`;
      assert.deepEqual(problems, [], context);
      assert.ok(!layout.rows.some((span) => span.level === 0 || span.collapsed === false), context);
      Array.from({ length: OUTLINE_LINES }).forEach((__, index) => {
        const { level, collapsed } = partsAt(layout.rows, index);
        assert.deepEqual([level ?? 0, collapsed === true], modelOutlineAt(entries, index), `${context} row ${index + 1}`);
      });
    });
  });
});

describe("outline parts of rows and columns entries", () => {
  it("ungroups a row inside a group with a later level 0, on rows and columns", () => {
    const read = readSheetLayout({
      rows: [
        { row: "1:3", level: 1 },
        { row: 2, level: 0, collapsed: false },
      ],
      columns: [
        { column: "A:C", level: 2, collapsed: true },
        { column: "B", level: 0, collapsed: false },
      ],
    });
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.layout.rows, [
      { first: 0, last: 0, level: 1 },
      { first: 2, last: 2, level: 1 },
    ]);
    assert.deepEqual(read.layout.columns, [
      { first: 0, last: 0, level: 2, collapsed: true },
      { first: 2, last: 2, level: 2, collapsed: true },
    ]);
  });

  it("reads level 1 to 7 and collapsed, level 0 and collapsed false setting nothing", () => {
    const read = readSheetLayout({
      rows: [
        { row: "2:4", level: 1 },
        { row: 3, level: 2 },
        { row: 5, collapsed: true },
        { row: 6, level: 0, collapsed: false },
      ],
    });
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.layout.rows, [
      { first: 1, last: 1, level: 1 },
      { first: 2, last: 2, level: 2 },
      { first: 3, last: 3, level: 1 },
      { first: 4, last: 4, collapsed: true },
    ]);
  });

  it("names a level or collapsed it cannot read", () => {
    const read = readSheetLayout({ columns: [{ column: "A", level: 8 }, { column: "B", level: 1.5 }, { column: "C", collapsed: "yes" }, { column: "D" }] });
    assert.deepEqual(read.layout.columns, []);
    assert.deepEqual(read.problems, [
      "columns entry 1: level 8 is not a whole number from 0 to 7",
      "columns entry 2: level 1.5 is not a whole number from 0 to 7",
      'columns entry 3: collapsed "yes" is not true or false',
      "columns entry 4 sets none of width, hidden, level and collapsed",
    ]);
  });

  it("reads outlineLevel and collapsed from markup, other levels left out", () => {
    assert.deepEqual(withOutlineParts({}, attributes({ outlineLevel: "3", collapsed: "1" })), { level: 3, collapsed: true });
    assert.deepEqual(withOutlineParts({ hidden: true }, attributes({ outlineLevel: "0", collapsed: "false" })), { hidden: true });
    ["8", "-1", "1.5", "x", ""].forEach((level) => assert.deepEqual(withOutlineParts({}, attributes({ outlineLevel: level })), {}, level));
    const layout = markupLayout(
      '<worksheet><cols><col min="2" max="3" outlineLevel="1"/><col min="4" max="4" collapsed="true"/></cols><sheetData><row r="2" outlineLevel="2" hidden="1"/><row r="3" collapsed="1"/></sheetData></worksheet>',
    );
    assert.deepEqual(layout.columns, [
      { first: 1, last: 2, level: 1 },
      { first: 3, last: 3, collapsed: true },
    ]);
    assert.deepEqual(layout.rows, [
      { first: 1, last: 1, hidden: true, level: 2 },
      { first: 2, last: 2, collapsed: true },
    ]);
  });
});

describe("groupedEntries", () => {
  it("puts each row one level deeper, cut where the levels differ", () => {
    const spans = readSheetLayout({
      rows: [
        { row: "3:6", level: 1 },
        { row: 5, level: 2 },
      ],
    }).layout.rows;
    assert.deepEqual(groupedEntries(spans, 1, 7, "row"), [
      { row: "2", level: 1 },
      { row: "3:4", level: 2 },
      { row: "5", level: 3 },
      { row: "6", level: 2 },
      { row: "7:8", level: 1 },
    ]);
    assert.deepEqual(groupedEntries([], 1, 3, "column"), [{ column: "B:D", level: 1 }]);
    assert.deepEqual(groupedEntries([], 0, 0, "row"), [{ row: "1", level: 1 }]);
  });

  it("refuses a row already at the deepest level", () => {
    const spans = readSheetLayout({ rows: [{ row: 4, level: 7 }] }).layout.rows;
    assert.equal(groupedEntries(spans, 2, 5, "row"), "row 4 is grouped 7 levels deep already, the most Excel allows");
    assert.ok(Array.isArray(groupedEntries(spans, 4, 5, "row")));
  });
});

const book = (): SpreadsheetSheet[] => [
  { name: "Model", data: [["h"], [1], [2]] },
  { name: "Lookup", data: [["x"]] },
];

function edited(sheets: SpreadsheetSheet[], raw: unknown[]): SpreadsheetSheet[] | string {
  const read = readEdits(raw);
  assert.deepEqual(read.problems, []);
  const outcome = applyWorkbookEdits(sheets, read.requests);
  return outcome.ok ? outcome.sheets : outcome.problems.join(" | ");
}

describe("hiding sheets and grouping through edits", () => {
  it("hides and shows a sheet with setSheet", () => {
    const hidden = edited(book(), [{ op: "setSheet", sheet: "Lookup", hidden: "veryHidden" }]);
    assert.deepEqual(Array.isArray(hidden) ? hidden[1] : hidden, { name: "Lookup", data: [["x"]], hidden: "veryHidden" });
    const shown = edited(
      [book()[0] ?? { name: "", data: [] }, { name: "Lookup", data: [], hidden: true }],
      [{ op: "setSheet", sheet: "Lookup", hidden: null }],
    );
    assert.deepEqual(Array.isArray(shown) ? shown[1] : shown, { name: "Lookup", data: [] });
  });

  it("refuses to hide or delete the last shown sheet", () => {
    const oneShown = [book()[0] ?? { name: "", data: [] }, { name: "Lookup", data: [], hidden: true }];
    assert.match(
      String(edited(oneShown, [{ op: "setSheet", sheet: "Model", hidden: true }])),
      /"Model" is the workbook's last shown sheet, and Excel keeps one shown/,
    );
    assert.match(String(edited(oneShown, [{ op: "deleteSheet", sheet: "Model" }])), /"Model" is the workbook's last shown sheet; show another first/);
    assert.ok(Array.isArray(edited(oneShown, [{ op: "deleteSheet", sheet: "Lookup" }])));
    assert.match(
      String(
        edited(book(), [
          { op: "setSheet", sheet: "Model", hidden: true },
          { op: "setSheet", sheet: "Lookup", hidden: true },
        ]),
      ),
      /last shown sheet/,
    );
  });

  it("groups rows twice into two levels, and columns, keeping the sheet's own entries first", () => {
    const sheets = [{ name: "Model", data: [["h"]], rows: [{ row: 1, height: 30 }] }];
    const grouped = edited(sheets, [
      { op: "groupRows", range: "Model!2:5" },
      { op: "groupRows", range: "3:4" },
      { op: "groupColumns", range: "Model!B:C" },
    ]);
    assert.ok(Array.isArray(grouped), String(grouped));
    assert.deepEqual(grouped[0]?.rows, [
      { row: 1, height: 30 },
      { row: "2:5", level: 1 },
      { row: "3:4", level: 2 },
    ]);
    assert.deepEqual(grouped[0]?.columns, [{ column: "B:C", level: 1 }]);
  });

  it("refuses a group past level 7, a sheet that is not there, and rows that are not a list", () => {
    const deep = [{ name: "S", data: [], rows: [{ row: 2, level: 7 }] }];
    assert.match(String(edited(deep, [{ op: "groupRows", range: "S!1:3" }])), /edit 1 \(groupRows\): row 2 is grouped 7 levels deep already/);
    assert.match(String(edited(book(), [{ op: "groupColumns", range: "Nope!B:C" }])), /no sheet named "Nope"/);
    assert.match(String(edited([{ name: "S", data: [], rows: "tall" }], [{ op: "groupRows", range: "2:3" }])), /rows are not a list of entries/);
  });
});

describe("hidden sheets and outline in files Excel and LibreOffice saved", () => {
  it("keeps the sheet Excel hid hidden, and only it", async () => {
    const sheets = await opened("example.xlsx");
    assert.deepEqual(
      sheets.filter((sheet) => sheet.hidden !== undefined).map(({ name, hidden }) => ({ name, hidden })),
      [{ name: "Hidden", hidden: true }],
    );
  });

  it("reads the levels and hidden sheets LibreOffice saved back from the add-in's download", async () => {
    const [model, lookup, secret] = await opened("outline_resaved_by_libreoffice.xlsx");
    assert.deepEqual(
      (Array.isArray(model?.rows) ? model.rows : []).filter((entry: unknown) => typeof entry === "object" && entry !== null && "level" in entry),
      [
        { row: "2", hidden: true, level: 1 },
        { row: "3", hidden: true, level: 2 },
        { row: "4", hidden: true, level: 1 },
      ],
    );
    assert.deepEqual(model?.columns, [{ column: "B:C", width: 65, level: 1 }]);
    assert.deepEqual([model?.hidden, lookup?.hidden, secret?.hidden], [undefined, true, true]);
  });
});

describe("through the tool call", () => {
  it("answers with the sheet hidden and the rows grouped", async () => {
    const files = memoryFiles();
    const created = await pluginCore.execute(hostContext(files), { title: "Plan", sheets: book() });
    const path = /Saved to (\S+) \(version/.exec(created.message)?.[1] ?? "";
    const result = await pluginCore.execute(hostContext(files), {
      title: "Plan",
      path,
      edits: [
        { op: "setSheet", sheet: "Lookup", hidden: true },
        { op: "groupRows", range: "Model!2:3" },
      ],
    });
    assert.match(result.message, /Set hidden on sheet "Lookup"/);
    assert.match(result.message, /Grouped rows Model!2:3 one outline level deeper/);
  });

  it("names a sheet's hidden it cannot read", async () => {
    const created = await pluginCore.execute(hostContext(memoryFiles()), { title: "Odd", sheets: [{ name: "S", data: [[1]], hidden: "yes" }] });
    assert.match(created.message, /S: hidden "yes" is not true, false or "veryHidden"/);
  });
});
