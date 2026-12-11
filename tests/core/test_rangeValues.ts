import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FileOps } from "gui-chat-protocol";
import { calculatedRange, MAX_RANGE_CELLS, readCalculatedRange } from "../../src/core/index.js";
import { parseRange, rangeCellValue } from "../../src/core/rangeValues.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";

const DATA: SpreadsheetSheet = {
  name: "Data",
  data: [
    [{ v: "Month" }, { v: "Sales" }, { v: "Share" }],
    [{ v: "2026-01-15" }, { v: 1200, f: "#,##0" }, { v: "=B2/SUM(B2:B3)", f: "0.0%" }],
    [{ v: "2026-02-15" }, { v: 800 }, { v: "=B3/SUM(B2:B3)", f: "0.0%" }],
    [{ v: "Total" }, { v: "=SUM(B2:B3)", f: "$#,##0" }, { v: "=1/0" }],
  ],
};

const SUMMARY: SpreadsheetSheet = {
  name: "Q1 Summary",
  data: [[{ v: "Doubled" }, { v: "=Data!B4*2" }]],
};

const WORKBOOK = [DATA, SUMMARY];

describe("parseRange", () => {
  it("reads a sheet-qualified range as 0-based inclusive bounds", () => {
    assert.deepEqual(parseRange("Data!B2:C4"), { sheetName: "Data", startRow: 1, endRow: 3, startCol: 1, endCol: 2 });
  });

  it("reads a quoted sheet name, a single cell, and no sheet", () => {
    assert.equal(parseRange("'Q1 Summary'!A1:B1")?.sheetName, "Q1 Summary");
    assert.deepEqual(parseRange("B2"), { sheetName: null, startRow: 1, endRow: 1, startCol: 1, endCol: 1 });
  });

  it("orders reversed corners", () => {
    assert.deepEqual(parseRange("C4:B2"), parseRange("B2:C4"));
  });

  it("rejects what is not a range", () => {
    ["", "Data!", "hello", "A:A", "1:3", "Data!A1:"].forEach((text) => assert.equal(parseRange(text), null, text));
  });
});

describe("rangeCellValue", () => {
  it("keeps the number under a number format, so it can be plotted", () => {
    assert.equal(rangeCellValue("#,##0", 1200, "1,200"), 1200);
    assert.equal(rangeCellValue("0.0%", 0.6, "60.0%"), 0.6);
    assert.equal(rangeCellValue("$#,##0.00", 5, "$5.00"), 5);
  });

  it("keeps the displayed text of a date, not its serial", () => {
    assert.equal(rangeCellValue("YYYY-MM-DD", 46024, "2026-01-02"), "2026-01-02");
    assert.equal(rangeCellValue("MM/DD/YYYY", 46024, "01/02/2026"), "01/02/2026");
    assert.equal(rangeCellValue("h:mm:ss", 0.5, "12:00:00"), "12:00:00");
  });

  it("keeps displayed text where no number format shows the number: none or empty", () => {
    assert.equal(rangeCellValue(undefined, 1200, "1,200"), "1,200");
    assert.equal(rangeCellValue("", 1200, "1,200"), "1,200");
    assert.equal(rangeCellValue("0.00", "x", "x"), "x");
  });

  it("passes plain numbers and text through, and reads blanks as null", () => {
    assert.equal(rangeCellValue(undefined, 800, 800), 800);
    assert.equal(rangeCellValue("0.00", 800, 800), 800);
    assert.equal(rangeCellValue(undefined, "East", "East"), "East");
    assert.equal(rangeCellValue(undefined, "", ""), null);
    assert.equal(rangeCellValue("0.00", undefined, undefined), null);
    assert.equal(rangeCellValue(undefined, undefined, undefined), null);
  });

  it("shows a boolean as TRUE / FALSE", () => {
    assert.equal(rangeCellValue(undefined, true, true), "TRUE");
    assert.equal(rangeCellValue("0.00", false, false), "FALSE");
  });
});

describe("calculatedRange reads a cell in the format it shows in (#1570)", () => {
  const read = (data: SpreadsheetSheet["data"], range: string) => calculatedRange([{ name: "S", data }], range);

  it("keeps the numbers of a spill shown in its anchor's number format", () => {
    assert.deepEqual(read([[{ v: "=SEQUENCE(2,2)", f: "0.00" }]], "S!A1:B2"), [
      [1, 2],
      [3, 4],
    ]);
    assert.deepEqual(read([[{ v: "=SEQUENCE(2)/4", f: "0%" }]], "S!A1:A2"), [[0.25], [0.5]]);
  });

  it("keeps the numbers of a formula, or its spill, shown in the format its leading call implies", () => {
    assert.deepEqual(read([[{ v: "=TO_DOLLARS(5)" }]], "S!A1"), [[5]]);
    assert.deepEqual(read([[{ v: "=TO_PERCENT(SEQUENCE(2))" }]], "S!A1:A2"), [[1], [2]]);
  });

  it("keeps a date spill's text, whether its anchor or its formula makes it a date", () => {
    assert.deepEqual(read([[{ v: "=SEQUENCE(2,1,DATE(2024,1,1))", f: "yyyy-mm-dd" }]], "S!A1:A2"), [["2024-01-01"], ["2024-01-02"]]);
    assert.deepEqual(read([[{ v: "=DATE(2024,1,SEQUENCE(2))" }]], "S!A1:A2"), [["01/01/2024"], ["01/02/2024"]]);
  });

  it("leaves a cell with no formula and no spill to its own format", () => {
    assert.deepEqual(read([[{ v: "1,200" }, { v: 3, f: "0.00" }, { v: "kept", f: "0.00" }]], "S!A1:C1"), [["1,200", 3, "kept"]]);
  });
});

describe("parseRange, written with $ anchors or in lowercase (#132)", () => {
  it("reads them as the plain range, and a single cell too", () => {
    assert.deepEqual(parseRange("Data!$b$2:c$4"), parseRange("Data!B2:C4"));
    assert.deepEqual(parseRange("b2"), parseRange("B2"));
    assert.deepEqual(parseRange("$B$2"), parseRange("B2"));
  });

  it("keeps a $ in the wrong place malformed", () => {
    ["Data!A$$1:B2", "A1$", "$$B2"].forEach((text) => assert.equal(parseRange(text), null, text));
  });
});

describe("calculatedRange", () => {
  it("reads a range written with $ anchors or in lowercase", () => {
    assert.deepEqual(calculatedRange(WORKBOOK, "Data!$a$1:$c$1"), calculatedRange(WORKBOOK, "Data!A1:C1"));
    assert.deepEqual(calculatedRange(WORKBOOK, "b3"), [[800]]);
  });

  it("returns calculated values, numbers kept as numbers", () => {
    assert.deepEqual(calculatedRange(WORKBOOK, "Data!A1:C3"), [
      ["Month", "Sales", "Share"],
      ["2026-01-15", 1200, 0.6],
      ["2026-02-15", 800, 0.4],
    ]);
  });

  it("gives an error cell its code", () => {
    assert.deepEqual(calculatedRange(WORKBOOK, "Data!B4:C4"), [[2000, "#DIV/0!"]]);
  });

  it("follows a reference into another sheet, and reads the first sheet without a prefix", () => {
    assert.deepEqual(calculatedRange(WORKBOOK, "'Q1 Summary'!B1"), [[4000]]);
    assert.deepEqual(calculatedRange(WORKBOOK, "B3"), [[800]]);
  });

  it("fills cells beyond the data with null, keeping the rectangle", () => {
    assert.deepEqual(calculatedRange(WORKBOOK, "Data!C4:D5"), [
      ["#DIV/0!", null],
      [null, null],
    ]);
  });

  it("throws for an unknown sheet, a malformed range, or too many cells", () => {
    assert.throws(() => calculatedRange(WORKBOOK, "Nope!A1:B2"), /no sheet named "Nope"/);
    assert.throws(() => calculatedRange(WORKBOOK, "A:A"), /not a range/);
    assert.throws(() => calculatedRange(WORKBOOK, `A1:A${MAX_RANGE_CELLS + 1}`), /limit/);
    assert.throws(() => calculatedRange([], "A1"), /no sheet/);
  });

  it("accepts a range at the cell limit", () => {
    assert.equal(calculatedRange(WORKBOOK, `A1:A${MAX_RANGE_CELLS}`).length, MAX_RANGE_CELLS);
  });
});

const filesHolding = (store: Record<string, string>): FileOps => ({
  read: async (rel) => {
    const content = store[rel];
    if (content === undefined) throw new Error(`ENOENT: ${rel}`);
    return content;
  },
  readBytes: async () => new Uint8Array(),
  write: async () => {},
  readDir: async () => [],
  stat: async () => ({ mtimeMs: 0, size: 0 }),
  exists: async (rel) => rel in store,
  unlink: async () => {},
});

describe("readCalculatedRange", () => {
  const PATH = "artifacts/spreadsheets/2026/10/abc.json";

  // A chart drawn from a range calls the workbook's own functions too (#114), or every cell
  // that uses one would reach the chart as #NAME?.
  it("calculates with the workbook's own functions", async () => {
    const workbook: SpreadsheetSheet[] = [
      { name: "Data", functions: [{ name: "TWICE", params: ["x"], body: "return x * 2;" }], data: [[{ v: 3 }, { v: "=TWICE(A1)" }]] },
    ];
    const artifacts = filesHolding({ "spreadsheets/2026/10/fn.json": JSON.stringify(workbook) });
    assert.deepEqual(await readCalculatedRange(artifacts, "artifacts/spreadsheets/2026/10/fn.json", "Data!A1:B1"), [[3, 6]]);
  });

  // Both passes (raw and display) are one read, with one time budget between them.
  it("starts the functions' clock once for both passes", () => {
    const starts: number[] = [];
    const counted = { ...NO_CUSTOM_FUNCTIONS, startCalculation: () => void starts.push(1) };
    calculatedRange([DATA], "Data!A1:A2", counted);
    assert.equal(starts.length, 1);
  });

  it("reads the saved workbook through files.artifacts", async () => {
    const artifacts = filesHolding({ "spreadsheets/2026/10/abc.json": JSON.stringify(WORKBOOK) });
    assert.deepEqual(await readCalculatedRange(artifacts, PATH, "Data!B2:B3"), [[1200], [800]]);
  });

  it("refuses a path outside artifacts/spreadsheets/", async () => {
    const artifacts = filesHolding({});
    await assert.rejects(readCalculatedRange(artifacts, "artifacts/charts/x.json", "A1"), /artifacts\/spreadsheets/);
    await assert.rejects(readCalculatedRange(artifacts, "artifacts/spreadsheets/../secret.json", "A1"), /artifacts\/spreadsheets/);
  });

  it("refuses a file that does not hold sheets", async () => {
    const artifacts = filesHolding({ "spreadsheets/2026/10/abc.json": JSON.stringify({ sheets: [] }) });
    await assert.rejects(readCalculatedRange(artifacts, PATH, "A1"), /does not hold an array of sheets/);
  });
});
