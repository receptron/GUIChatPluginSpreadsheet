import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { hostContext, memoryFiles } from "./memoryFiles.js";
import { executeSpreadsheet, pluginCore } from "../../src/core/plugin.js";
import type { CustomFunctionSpec } from "agentcalc/internal/customFunctionSpecs";
import { executeSpreadsheetDispatch, isSpreadsheetDispatchArgs } from "../../src/core/dispatch.js";
import type { SpreadsheetDispatchArgs, SpreadsheetSheet } from "../../src/core/types.js";

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

const sheets: SpreadsheetSheet[] = [
  {
    name: "Budget",
    data: [
      [{ v: "Income" }, { v: 5000 }],
      [{ v: "Total" }, { v: "=B1" }],
    ],
  },
];
const savedPath = "artifacts/spreadsheets/2026/10/0123456789abcdef.json";

describe("executeSpreadsheet without files.artifacts", () => {
  it("returns the workbook inline, as before", async () => {
    const result = await executeSpreadsheet({}, { title: "T", sheets });
    assert.deepEqual(result.data, { sheets });
    assert.equal(result.title, "T");
    assert.equal(result.message, "Created spreadsheet: T");
  });

  it("parses a stringified sheets array", async () => {
    const stringified: unknown = JSON.stringify(sheets);
    const args = { title: "T", sheets };
    Object.assign(args, { sheets: stringified });
    const result = await executeSpreadsheet({}, args);
    assert.deepEqual(result.data, { sheets });
  });

  const invalid: [string, unknown][] = [
    ["empty array", []],
    ["unparseable string", "not json"],
    ["sheet without name", [{ data: [[{ v: 1 }]] }]],
    ["sheet without rows", [{ name: "S", data: [] }]],
  ];
  it("keeps the JSON parse error as the cause of an unparseable string", async () => {
    const args = { title: "T", sheets };
    Object.assign(args, { sheets: "not json" });
    await assert.rejects(executeSpreadsheet({}, args), (error: unknown) => error instanceof Error && error.cause instanceof SyntaxError);
  });

  invalid.forEach(([label, value]) => {
    it(`throws for ${label}`, async () => {
      const args = { title: "T", sheets };
      Object.assign(args, { sheets: value });
      await assert.rejects(executeSpreadsheet({}, args));
    });
  });
});

describe("executeSpreadsheet with files.artifacts", () => {
  it("saves the workbook and returns its path", async () => {
    const files = memoryFiles();
    const result = await executeSpreadsheet(hostContext(files), { title: "T", sheets });
    const path = result.data?.sheets;
    assert.equal(typeof path, "string");
    assert.match(String(path), /^artifacts\/spreadsheets\/\d{4}\/\d{2}\/[0-9a-f]{16}\.json$/);
    assert.deepEqual(JSON.parse(files.store.get(String(path).slice("artifacts/".length)) ?? ""), sheets);
    assert.ok(result.message.includes(String(path)), "the model is told where to read edits back");
  });

  it("writes nothing when validation fails", async () => {
    const files = memoryFiles();
    const args = { title: "T", sheets };
    Object.assign(args, { sheets: [] });
    await assert.rejects(executeSpreadsheet(hostContext(files), args));
    assert.equal(files.store.size, 0);
  });
});

/** The sheets with a hole before them: a sparse array, as only a JavaScript caller can send. */
const sheetsWithHole = (): unknown[] => {
  const holed: unknown[] = [undefined, ...sheets];
  delete holed[0];
  return holed;
};

describe("isSpreadsheetDispatchArgs", () => {
  it("accepts load and save", () => {
    assert.equal(isSpreadsheetDispatchArgs({ kind: "loadSpreadsheet", path: savedPath }), true);
    assert.equal(isSpreadsheetDispatchArgs({ kind: "saveSpreadsheet", path: savedPath, sheets }), true);
  });

  const rejected: [string, unknown][] = [
    ["null", null],
    ["unknown kind", { kind: "deleteSpreadsheet", path: savedPath }],
    ["missing path", { kind: "loadSpreadsheet" }],
    ["save without sheets", { kind: "saveSpreadsheet", path: savedPath }],
    ["save with malformed sheets", { kind: "saveSpreadsheet", path: savedPath, sheets: [{ name: "S" }] }],
    ["save with a hole where a sheet should be, which JSON would save as null", { kind: "saveSpreadsheet", path: savedPath, sheets: sheetsWithHole() }],
  ];
  rejected.forEach(([label, value]) => {
    it(`rejects ${label}`, () => assert.equal(isSpreadsheetDispatchArgs(value), false));
  });
});

describe("executeSpreadsheetDispatch", () => {
  const rel = savedPath.slice("artifacts/".length);

  it("loads a saved workbook", async () => {
    const files = memoryFiles({ [rel]: JSON.stringify(sheets) });
    const result = await executeSpreadsheetDispatch(files, { kind: "loadSpreadsheet", path: savedPath });
    assert.deepEqual(result.data, { sheets, version: sha256(JSON.stringify(sheets)) });
  });

  it("saves edits over the same file", async () => {
    const files = memoryFiles({ [rel]: JSON.stringify(sheets) });
    const edited: SpreadsheetSheet[] = [{ name: "Budget", data: [[{ v: "Income" }, { v: 6000 }]] }];
    const result = await executeSpreadsheetDispatch(files, { kind: "saveSpreadsheet", path: savedPath, sheets: edited });
    assert.deepEqual(result.data, { sheets: savedPath, version: sha256(JSON.stringify(edited)) });
    assert.deepEqual(JSON.parse(files.store.get(rel) ?? ""), edited);
  });

  it("rejects a file that is not a workbook", async () => {
    const files = memoryFiles({ [rel]: JSON.stringify({ secret: 1 }) });
    await assert.rejects(executeSpreadsheetDispatch(files, { kind: "loadSpreadsheet", path: savedPath }));
  });

  it("propagates a missing file", async () => {
    await assert.rejects(executeSpreadsheetDispatch(memoryFiles(), { kind: "loadSpreadsheet", path: savedPath }), /ENOENT/);
  });

  ["artifacts/spreadsheets/../html/x.json", "artifacts/charts/x.json", "../outside.json", "artifacts/spreadsheets/x.txt"].forEach((path) => {
    it(`refuses ${path} without touching files`, async () => {
      const files = memoryFiles();
      await assert.rejects(executeSpreadsheetDispatch(files, { kind: "saveSpreadsheet", path, sheets }), /artifacts\/spreadsheets/);
      await assert.rejects(executeSpreadsheetDispatch(files, { kind: "loadSpreadsheet", path }), /artifacts\/spreadsheets/);
      assert.equal(files.store.size, 0);
    });
  });
});

describe("pluginCore.execute routing", () => {
  it("creates on a tool call", async () => {
    const files = memoryFiles();
    const result = await pluginCore.execute(hostContext(files), { title: "T", sheets });
    assert.equal(typeof result.data?.sheets, "string");
    assert.equal(files.store.size, 1);
  });

  it("loads and saves on a dispatch", async () => {
    const files = memoryFiles();
    const created = await pluginCore.execute(hostContext(files), { title: "T", sheets });
    const path = String(created.data?.sheets);
    const edited: SpreadsheetSheet[] = [{ name: "Budget", data: [[{ v: 1 }]] }];
    await pluginCore.execute(hostContext(files), { kind: "saveSpreadsheet", path, sheets: edited });
    const loaded = await pluginCore.execute(hostContext(files), { kind: "loadSpreadsheet", path });
    assert.deepEqual(loaded.data, { sheets: edited, version: sha256(JSON.stringify(edited)) });
  });

  it("rejects a dispatch when the host has no files.artifacts", async () => {
    await assert.rejects(pluginCore.execute({}, { kind: "loadSpreadsheet", path: savedPath }), /files\.artifacts/);
  });

  it("rejects a malformed dispatch", async () => {
    const files = memoryFiles();
    const args: SpreadsheetDispatchArgs = { kind: "loadSpreadsheet", path: savedPath };
    Object.assign(args, { kind: "wipe" });
    await assert.rejects(pluginCore.execute(hostContext(files), args), /Invalid spreadsheet dispatch/);
  });
});

const sheet = (functions: CustomFunctionSpec[]): SpreadsheetSheet[] => [{ name: "S", functions, data: [[{ v: 1 }]] }];

// A function the agent defined that cannot be used is said in the reply (#114): otherwise its
// cells show #NAME? with nothing saying why.
describe("executeSpreadsheet — a workbook's functions", () => {
  it("says which functions cannot be used, and why", async () => {
    const result = await executeSpreadsheet(
      {},
      {
        title: "t",
        sheets: sheet([
          { name: "SUM", params: [], body: "return 1;" },
          { name: "OK", params: [], body: "return 1;" },
        ]),
      },
    );
    assert.match(result.message ?? "", /SUM \(SUM is a built-in function\)/);
    assert.doesNotMatch(result.message ?? "", /OK \(/);
  });

  it("says nothing extra when every function can be used", async () => {
    const result = await executeSpreadsheet({}, { title: "t", sheets: sheet([{ name: "OK", params: [], body: "return 1;" }]) });
    assert.equal(result.message, "Created spreadsheet: t");
  });

  it("keeps the functions in the saved workbook", async () => {
    const files = memoryFiles();
    const result = await executeSpreadsheet(hostContext(files), { title: "t", sheets: sheet([{ name: "OK", params: ["x"], body: "return x;" }]) });
    const saved = JSON.parse([...files.store.values()][0] ?? "[]");
    assert.deepEqual(saved[0].functions, [{ name: "OK", params: ["x"], body: "return x;" }]);
    assert.equal(typeof result.data?.sheets, "string");
  });
});

// A cell style the card cannot draw is said in the reply, and the workbook is kept with it as written.
describe("executeSpreadsheet — cell styles", () => {
  const styled: SpreadsheetSheet[] = [
    {
      name: "S",
      data: [
        [
          { v: 1, s: { bold: true, color: "teal" } },
          { v: 2, s: { fill: "#FFF2CC" } },
        ],
      ],
    },
  ];

  it("names a style part it cannot read", async () => {
    const result = await executeSpreadsheet({}, { title: "t", sheets: styled });
    assert.match(result.message ?? "", /1 cell style or rich text part\(s\) could not be read and are not drawn .*: S!A1: color "teal" cannot be read\./);
  });

  it("says nothing extra when every style reads", async () => {
    const result = await executeSpreadsheet({}, { title: "t", sheets: [{ name: "S", data: [[{ v: 1, s: { bold: true } }]] }] });
    assert.equal(result.message, "Created spreadsheet: t");
  });

  it("keeps each style in the saved workbook as written", async () => {
    const files = memoryFiles();
    await executeSpreadsheet(hostContext(files), { title: "t", sheets: styled });
    const saved = JSON.parse([...files.store.values()][0] ?? "[]");
    assert.deepEqual(saved[0].data[0], [
      { v: 1, s: { bold: true, color: "teal" } },
      { v: 2, s: { fill: "#FFF2CC" } },
    ]);
  });
});

// A note the card cannot show is said in the reply; the workbook is kept with its notes as written, and explaining a cell reads its note back.
describe("executeSpreadsheet — notes", () => {
  const noted: SpreadsheetSheet[] = [
    {
      name: "S",
      data: [[{ v: 1 }, { v: "=A1*2" }]],
      notes: [
        { cell: "A1", text: "Input from the survey", author: "Ana" },
        { cell: "A1:B1", text: "not one cell" },
      ],
    },
  ];

  it("names a note it cannot read, and reads a note back when the cell is explained", async () => {
    const result = await executeSpreadsheet({}, { title: "t", sheets: noted, explain: ["A1"] });
    assert.match(result.message ?? "", /1 note part\(s\) could not be read; a note that cannot be read is not shown: S: note 2: cell "A1:B1" is not one cell/);
    assert.match(result.message ?? "", /- S!A1 = 1, a value, not a formula\. Its note by "Ana": "Input from the survey"\./);
  });

  it("says nothing extra when every note reads", async () => {
    const result = await executeSpreadsheet({}, { title: "t", sheets: [{ name: "S", data: [[{ v: 1 }]], notes: [{ cell: "A1", text: "ok" }] }] });
    assert.equal(result.message, "Created spreadsheet: t");
  });

  it("keeps the notes in the saved workbook as written", async () => {
    const files = memoryFiles();
    await executeSpreadsheet(hostContext(files), { title: "t", sheets: noted });
    const saved = JSON.parse([...files.store.values()][0] ?? "[]");
    assert.deepEqual(saved[0].notes, noted[0]?.notes);
  });
});

// A conditional format the card cannot draw is said in the reply, and the workbook keeps the rules as written.
describe("executeSpreadsheet — conditional formats", () => {
  const rules = [
    { range: "A1:A2", type: "cellValue", operator: ">", value: 1, style: { fill: "#FFC7CE" } },
    { range: "A1:A2", type: "heatmap" },
  ];
  const formattedSheets: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: 1 }], [{ v: 2 }]], conditionalFormats: rules }];

  it("names a rule it cannot read", async () => {
    const result = await executeSpreadsheet({}, { title: "t", sheets: formattedSheets });
    assert.match(
      result.message ?? "",
      /1 conditional format part\(s\) could not be read; a rule that cannot be read is not drawn: S: rule 2: type "heatmap" is no rule type\./,
    );
  });

  it("says nothing extra when every rule reads", async () => {
    const result = await executeSpreadsheet(
      {},
      { title: "t", sheets: [{ ...formattedSheets[0], name: "S", data: [[{ v: 1 }]], conditionalFormats: rules.slice(0, 1) }] },
    );
    assert.equal(result.message, "Created spreadsheet: t");
  });

  it("keeps the rules in the saved workbook as written", async () => {
    const files = memoryFiles();
    await executeSpreadsheet(hostContext(files), { title: "t", sheets: formattedSheets });
    const saved = JSON.parse([...files.store.values()][0] ?? "[]");
    assert.deepEqual(saved[0].conditionalFormats, rules);
  });
});

describe("executeSpreadsheet — data validation", () => {
  const rules = [
    { range: "B1:B3", type: "wholeNumber", value: 0, value2: 10 },
    { range: "C1", type: "dropdown" },
    { range: "A1:A3", type: "list", values: ["Low", "High"] },
  ];
  const validated: SpreadsheetSheet[] = [
    {
      name: "S",
      data: [
        [{ v: "low" }, { v: 1.5 }],
        [{ v: "Mid" }, { v: "=B1*20" }],
        [{ v: "" }, { v: "" }],
      ],
      validations: rules,
    },
  ];

  it("names a rule it cannot read, and each cell its rule refuses with the value and the rule", async () => {
    const message = (await executeSpreadsheet({}, { title: "t", sheets: validated })).message ?? "";
    assert.match(message, /1 data validation rule\(s\) could not be read and do not apply: S: rule 2: type "dropdown" is not one of list, checkbox/);
    assert.match(
      message,
      /3 cell\(s\) hold a value their data validation refuses: S!B1 = 1\.5, which rule 1 \(wholeNumber between 0 and 10\) refuses; S!B2 = 30, which rule 1 \(wholeNumber between 0 and 10\) refuses; S!A2 = "Mid", which rule 3 \(list "Low", "High"\) refuses\./,
    );
  });

  it("says nothing extra when every rule reads and every value passes", async () => {
    const passing: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: "High" }, { v: 3 }]], validations: [rules[0], rules[2]] }];
    assert.equal((await executeSpreadsheet({}, { title: "t", sheets: passing })).message, "Created spreadsheet: t");
  });

  it("keeps the rules in the saved workbook as written", async () => {
    const files = memoryFiles();
    await executeSpreadsheet(hostContext(files), { title: "t", sheets: validated });
    const saved = JSON.parse([...files.store.values()][0] ?? "[]");
    assert.deepEqual(saved[0].validations, rules);
  });
});

// A sheet's layout is kept as written, an entry that cannot be read is said in the reply, and the
// reply's calculation errors are checked over the rows the sheet hides as the card calculates them.
describe("executeSpreadsheet — sheet layout", () => {
  const layout = {
    columns: [
      { column: "B", width: 120 },
      { column: "?", hidden: true },
    ],
    rows: [{ row: 2, hidden: true }],
    freeze: { rows: 1, columns: 1 },
  };
  const laidOut: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: 1 }], [{ v: 2 }], [{ v: "=SUBTOTAL(109,A1:A2)" }]], ...layout }];

  it("names an entry it cannot read", async () => {
    const result = await executeSpreadsheet({}, { title: "t", sheets: laidOut });
    assert.match(
      result.message ?? "",
      /1 layout part\(s\) \(columns, rows, freeze, hidden\) could not be read and are left out: S: columns entry 2: column "\?" is not a column/,
    );
  });

  it("keeps the layout in the saved workbook as written", async () => {
    const files = memoryFiles();
    await executeSpreadsheet(hostContext(files), { title: "t", sheets: laidOut });
    const saved = JSON.parse([...files.store.values()][0] ?? "[]");
    assert.deepEqual([saved[0].columns, saved[0].rows, saved[0].freeze], [layout.columns, layout.rows, layout.freeze]);
  });

  it("explains a total over hidden rows with the answer the card shows", async () => {
    const result = await executeSpreadsheet({}, { title: "t", sheets: [{ ...laidOut[0], name: "S", columns: undefined }], explain: ["A3"] });
    assert.match(result.message ?? "", /S!A3 = 1\b/);
  });
});
