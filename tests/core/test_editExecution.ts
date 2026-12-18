// Editing a saved workbook through the tool call: the file written in place, the reply, the version
// check shared with the View's saves, and every way a call is refused with nothing written.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { pluginCore } from "../../src/core/plugin.js";
import { executeSpreadsheetDispatch } from "../../src/core/dispatch.js";
import type { SpreadsheetEdit, SpreadsheetEditArgs, SpreadsheetSheet } from "../../src/core/types.js";
import { hostContext, memoryFiles } from "./memoryFiles.js";
import { EDIT_CHANGES_LISTED, EDITED_CELLS_LISTED } from "../../src/core/editNote.js";
import { helpText } from "../../src/core/helpNote.js";
import { EDITS_LIMIT } from "../../src/core/editRequests.js";
import { EDIT_PROBLEMS_LISTED } from "../../src/core/editProblems.js";

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

const path = "artifacts/spreadsheets/2026/12/00112233445566aa.json";
const relPath = path.slice("artifacts/".length);

const book: SpreadsheetSheet[] = [
  {
    name: "Data",
    data: [
      [{ v: "Item" }, { v: "Amount" }],
      [{ v: "A" }, { v: 10 }],
      [{ v: "B" }, { v: 20 }],
    ],
  },
  { name: "Summary", data: [[{ v: "Total" }, { v: "=SUM(Data!B2:B9)" }, { v: "=B1*2" }]] },
];

const filesWith = (sheets: SpreadsheetSheet[] = book) => memoryFiles({ [relPath]: JSON.stringify(sheets) });

const editArgs = (edits: unknown, extra: Partial<SpreadsheetEditArgs> = {}): SpreadsheetEditArgs => {
  const args: SpreadsheetEditArgs = { title: "Budget", path, edits: [], ...extra };
  Object.assign(args, { edits });
  return args;
};

const stored = (files: ReturnType<typeof memoryFiles>): SpreadsheetSheet[] => JSON.parse(files.store.get(relPath) ?? "null");

describe("editing a saved workbook", () => {
  it("writes the edits over the same file and answers with its path and new version", async () => {
    const files = filesWith();
    const result = await pluginCore.execute(hostContext(files), editArgs([{ op: "set", cell: "Data!B2", v: 15 }]));
    const text = files.store.get(relPath) ?? "";
    assert.equal(files.store.size, 1, "no second file");
    assert.deepEqual(stored(files)[0]?.data[1], [{ v: "A" }, { v: 15 }]);
    assert.deepEqual(result.data, { sheets: path });
    assert.equal(result.title, "Budget");
    assert.ok(result.message.startsWith(`Edited spreadsheet: Budget. Saved to ${path} (version ${sha256(text)}).`), result.message);
  });

  it("gives the guidance asked for after the edit's own reply", async () => {
    const edits = [{ op: "set", cell: "Data!B2", v: 15 }];
    const files = filesWith();
    const plain = await pluginCore.execute(hostContext(filesWith()), editArgs(edits));
    const result = await pluginCore.execute(hostContext(files), editArgs(edits, { help: ["SUM"] }));
    assert.equal(result.message, `${plain.message}\n\n${helpText(["SUM"])}`);
    assert.deepEqual(result.data, { sheets: path });
    assert.deepEqual(stored(files)[0]?.data[1], [{ v: "A" }, { v: 15 }]);
  });

  it("gives the recalculated values of the cells written, and each formula cell reading them before and after", async () => {
    const result = await pluginCore.execute(hostContext(filesWith()), editArgs([{ op: "set", cell: "Data!B2", v: 15 }]));
    assert.match(result.message, /Cells written \(1\), recalculated: Data!B2 = 15\./);
    assert.match(
      result.message,
      /Formula cells that read the cells changed \(2 in all; 2 changed, 0 unchanged\), before -> after the edit: Summary!B1: 30 -> 35 \(\+5, \+16\.7%\), from =SUM\(Data!B2:B9\); Summary!C1: 60 -> 70 \(\+10, \+16\.7%\), from =B1\*2, through Summary!B1\./,
    );
  });

  it("names a formula written by the edit with its value, and its dependents", async () => {
    const result = await pluginCore.execute(hostContext(filesWith()), editArgs([{ op: "set", cell: "Summary!B1", v: "=MAX(Data!B2:B3)" }]));
    assert.match(result.message, /Summary!B1 = 20, from =MAX\(Data!B2:B3\)/);
    assert.match(result.message, /Summary!C1: 60 -> 40 \(-20, -33\.3%\), from =B1\*2/);
  });

  it("fills a formula down a column through the tool call, and refuses an uneven block writing nothing", async () => {
    const files = filesWith([
      {
        name: "Data",
        data: [
          [2, 10, "=A1*B1"],
          [3, 20],
          [4, 30],
        ],
      },
    ]);
    const result = await pluginCore.execute(hostContext(files), editArgs([{ op: "fill", from: "Data!C1", range: "Data!C2:C3" }]));
    assert.deepEqual(
      stored(files)[0]?.data.map((row) => row[2]),
      ["=A1*B1", "=A2*B2", "=A3*B3"],
    );
    assert.match(result.message, /- Filled Data!C2:C3 from Data!C1\./);
    assert.match(result.message, /Data!C2 = 60, from =A2\*B2; Data!C3 = 120, from =A3\*B3/);
    const before = files.store.get(relPath);
    await assert.rejects(
      pluginCore.execute(hostContext(files), editArgs([{ op: "fill", from: "Data!A1:A2", range: "Data!C1:C3" }])),
      /nothing was written: edit 1 \(fill\): "range" is 3 row\(s\) by 1 column\(s\), not a whole number of the 2 by 1 "from" block/,
    );
    assert.equal(files.store.get(relPath), before);
  });

  it("sorts rows through the tool call by a key the workbook's own function calculates, and refuses a hidden row writing nothing", async () => {
    const functions = [{ name: "NEGATE", params: ["x"], body: "return -x;" }];
    const rows = [
      ["Item", "Score"],
      ["a", "=NEGATE(1)"],
      ["b", "=NEGATE(3)"],
      ["c", "=NEGATE(2)"],
    ];
    const files = filesWith([
      { name: "Data", data: rows, functions },
      { name: "Summary", data: [["=Data!A2"]] },
    ]);
    const result = await pluginCore.execute(hostContext(files), editArgs([{ op: "sort", range: "Data!A2:B4", by: [{ column: "B" }] }]));
    assert.deepEqual(
      stored(files)[0]?.data.map((row) => row[0]),
      ["Item", "b", "c", "a"],
    );
    assert.match(result.message, /- Sorted Data!A2:B4 by B\./);
    assert.match(result.message, /Summary!A1: "a" -> "b", from =Data!A2/);
    const hidden = filesWith([{ name: "Data", data: rows, functions, rows: [{ row: 3, hidden: true }] }]);
    const before = hidden.store.get(relPath);
    await assert.rejects(
      pluginCore.execute(hostContext(hidden), editArgs([{ op: "sort", range: "Data!A2:B4", by: [{ column: "B" }] }])),
      /nothing was written: edit 1 \(sort\): row 3 of the range is hidden/,
    );
    assert.equal(hidden.store.get(relPath), before);
  });

  it("gives each moved result before and after, and names the ones that became errors (the issue's example)", async () => {
    const model: SpreadsheetSheet[] = [
      {
        name: "Inputs",
        data: [
          [{ v: "Units" }, { v: 100 }],
          [{ v: "Price" }, { v: 10 }],
        ],
      },
      {
        name: "Model",
        data: [
          [null, null, { v: "=Inputs!B1*Inputs!B2" }],
          [null, null, { v: "=C1*0.2" }],
          [null, null, { v: "=Inputs!B2+1" }],
        ],
      },
    ];
    const raised = await pluginCore.execute(hostContext(filesWith(model)), editArgs([{ op: "set", cell: "Inputs!B1", v: 120 }]));
    assert.match(
      raised.message,
      /\(2 in all; 2 changed, 0 unchanged\), before -> after the edit: Model!C1: 1000 -> 1200 \(\+200, \+20%\), from =Inputs!B1\*Inputs!B2; Model!C2: 200 -> 240 \(\+40, \+20%\)/,
    );
    assert.doesNotMatch(raised.message, /Model!C3/);
    const broken = await pluginCore.execute(hostContext(filesWith(model)), editArgs([{ op: "set", cell: "Inputs!B1", v: "x" }]));
    assert.match(broken.message, /Model!C1: 1000 -> #VALUE! \(became an error\).*; Model!C2: 200 -> #VALUE! \(became an error\)/);
  });

  it("calculates the workbook before the edit with its own functions, a deleted sheet's carried to its heir", async () => {
    const withFunction: SpreadsheetSheet[] = [
      { name: "S", data: [[{ v: 2 }, { v: "=TRIPLE(A1)" }]] },
      { name: "Fns", data: [[{ v: "kept here" }]], functions: [{ name: "TRIPLE", params: ["x"], body: "return x * 3;" }] },
    ];
    const edits = [
      { op: "set", cell: "S!A1", v: 3 },
      { op: "deleteSheet", sheet: "Fns" },
    ];
    const result = await pluginCore.execute(hostContext(filesWith(withFunction)), editArgs(edits));
    assert.match(result.message, /S!B1: 6 -> 9 \(\+3, \+50%\), from =TRIPLE\(A1\)/);
  });

  it("lists a bounded number of written cells and counts the rest", async () => {
    const written = EDITED_CELLS_LISTED + 3;
    const rows = Array.from({ length: written }, (_, index) => [index]);
    const result = await pluginCore.execute(hostContext(filesWith()), editArgs([{ op: "setRows", cell: "Data!D1", rows }]));
    assert.match(result.message, new RegExp(`Cells written \\(${written}\\), recalculated: Data!D1 = 0;.*; and 3 more\\.`));
    assert.equal(result.message.match(/Data!D\d+ = /g)?.length, EDITED_CELLS_LISTED);
  });

  it("lists a bounded number of other changes and counts the rest", async () => {
    const clears = Array.from({ length: EDIT_CHANGES_LISTED + 4 }, () => ({ op: "clear", range: "Data!D1:D2" }));
    const result = await pluginCore.execute(hostContext(filesWith()), editArgs(clears));
    assert.equal(result.message.match(/- Cleared Data!D1:D2\./g)?.length, EDIT_CHANGES_LISTED);
    assert.match(result.message, /- And 4 more change\(s\)\./);
  });

  it("counts the changes past the listed ones without naming their kind, since they may be of another", async () => {
    const added = Array.from({ length: EDIT_CHANGES_LISTED }, (_, index) => ({ op: "addSheet", name: `New${index}` }));
    const edits = [...added, { op: "clear", range: "Data!D1:D2" }];
    const result = await pluginCore.execute(hostContext(filesWith()), editArgs(edits));
    assert.match(result.message, /- And 1 more change\(s\)\./);
    assert.doesNotMatch(result.message, /of that kind/);
  });

  it("counts a cleared cell's readers as moved, and says when nothing reads what changed", async () => {
    const cleared = await pluginCore.execute(hostContext(filesWith()), editArgs([{ op: "clear", range: "Data!B3" }]));
    assert.match(cleared.message, /- Cleared Data!B3\./);
    assert.match(cleared.message, /Summary!B1: 30 -> 10 \(-20, -66\.7%\)/);
    const unread = await pluginCore.execute(hostContext(filesWith()), editArgs([{ op: "set", cell: "Data!D9", v: 1 }]));
    assert.match(unread.message, /No other formula cell reads the cells changed\./);
  });

  it("carries the notes a create carries, for the edited workbook", async () => {
    const result = await pluginCore.execute(
      hostContext(filesWith()),
      editArgs([{ op: "set", cell: "Data!B2", v: "=1/0" }], { explain: ["Summary!B1"], dependents: ["Data!B3"] }),
    );
    assert.match(result.message, /#DIV\/0!/);
    assert.match(result.message, /The cells that read the cells asked about:/);
  });

  it("writes a style the typed edits give, and names a part of it that cannot be read", async () => {
    const files = filesWith();
    const edits: SpreadsheetEdit[] = [
      { op: "set", cell: "Data!A1", s: { bold: true } },
      { op: "setRows", cell: "Data!B1", rows: [[{ v: "Total", s: { color: "teal" } }]] },
    ];
    const result = await pluginCore.execute(hostContext(files), { title: "Budget", path, edits });
    assert.deepEqual(stored(files)[0]?.data[0], [
      { v: "Item", s: { bold: true } },
      { v: "Total", s: { color: "teal" } },
    ]);
    assert.match(result.message, /Data!B1: color "teal" cannot be read/);
  });

  it("drops a value written into a merged block's covered cell and says so, as a create does", async () => {
    const files = filesWith([
      {
        name: "S",
        data: [
          [{ v: "Title" }, null],
          [{ v: 1 }, { v: 2 }],
        ],
        merges: ["A1:B1"],
      },
    ]);
    const edits = [
      { op: "set", cell: "B1", v: "hidden" },
      { op: "set", cell: "B2", v: 5 },
    ];
    const result = await pluginCore.execute(hostContext(files), editArgs(edits));
    assert.deepEqual(stored(files)[0], {
      name: "S",
      data: [
        [{ v: "Title" }, {}],
        [{ v: 1 }, { v: 5 }],
      ],
      merges: ["A1:B1"],
    });
    assert.match(result.message, /Sheet "S": these covered cells' values were dropped, as a merged block keeps only its top-left cell's value: B1\./);
    assert.match(result.message, /Cells written \(1\), recalculated: S!B2 = 5\./, "the dropped write is not listed as written");
  });

  it("applies the edits to the file as it is now when no baseVersion is given", async () => {
    const files = filesWith();
    await executeSpreadsheetDispatch(files, { kind: "saveSpreadsheet", path, sheets: [{ name: "Data", data: [[{ v: "user" }]] }, ...book.slice(1)] });
    await pluginCore.execute(hostContext(files), editArgs([{ op: "set", cell: "Data!B1", v: "agent" }]));
    assert.deepEqual(stored(files)[0]?.data[0], [{ v: "user" }, { v: "agent" }], "the user's edit survives");
  });

  it("applies the edits when baseVersion is the file's version", async () => {
    const files = filesWith();
    const result = await pluginCore.execute(hostContext(files), editArgs([{ op: "set", cell: "A1", v: 1 }], { baseVersion: sha256(JSON.stringify(book)) }));
    assert.deepEqual(result.data, { sheets: path });
  });
});

describe("an edit refused with nothing written", () => {
  it("refuses a stale baseVersion, answering the current version and no card", async () => {
    const files = filesWith();
    const before = files.store.get(relPath) ?? "";
    const result = await pluginCore.execute(hostContext(files), editArgs([{ op: "set", cell: "A1", v: 1 }], { baseVersion: "stale" }));
    assert.equal(files.store.get(relPath), before);
    assert.equal(result.data, undefined);
    assert.match(result.message, new RegExp(`^Did not edit spreadsheet ${path}: it changed since version stale`));
    assert.ok(result.message.includes(`Its version is now ${sha256(before)}`), result.message);
  });

  const problems: [string, SpreadsheetEditArgs, RegExp][] = [
    ["an empty edit list", editArgs([]), /"edits" is empty/],
    ["no edit list", editArgs(undefined), /"edits" is missing/],
    ["an unreadable entry", editArgs([{ op: "set", cell: "A1" }]), /edit 1 \(set\): it has none of "v", "f" or "s"/],
    ["an edit to a missing sheet", editArgs([{ op: "set", cell: "Nope!A1", v: 1 }]), /no sheet named "Nope"/],
    ["a cell past the grid", editArgs([{ op: "set", cell: "XFE1", v: 1 }]), /past Excel's grid/],
    [
      "conflicting edits",
      editArgs([
        { op: "set", cell: "A1", v: 1 },
        { op: "set", cell: "a1", v: 2 },
      ]),
      /edits 1 and 2 conflict/,
    ],
    [
      "deleting every sheet",
      editArgs([
        { op: "deleteSheet", sheet: "Data" },
        { op: "deleteSheet", sheet: "Summary" },
      ]),
      /only sheet/,
    ],
  ];
  problems.forEach(([label, args, expected]) => {
    it(`refuses ${label}`, async () => {
      const files = filesWith();
      const before = files.store.get(relPath);
      await assert.rejects(
        pluginCore.execute(hostContext(files), args),
        (error: unknown) => error instanceof Error && expected.test(error.message) && /nothing was written/.test(error.message),
      );
      assert.equal(files.store.get(relPath), before);
    });
  });

  it("keeps a refusal of many or long malformed edits bounded, writing nothing", async () => {
    const files = filesWith();
    const before = files.store.get(relPath);
    const many = Array.from({ length: EDITS_LIMIT }, () => ({ op: "bad" }));
    const manyRefusal = pluginCore.execute(hostContext(files), editArgs(many));
    const unlisted = new RegExp(`and ${EDITS_LIMIT - EDIT_PROBLEMS_LISTED} more problem\\(s\\)`);
    await assert.rejects(manyRefusal, (error: unknown) => error instanceof Error && error.message.length < 5000 && unlisted.test(error.message));
    const longName = [
      { op: "set", cell: "A1", v: 1 },
      { op: "deleteSheet", sheet: "q".repeat(100000) },
    ];
    await assert.rejects(pluginCore.execute(hostContext(files), editArgs(longName)), (error: unknown) => error instanceof Error && error.message.length < 5000);
    assert.equal(files.store.get(relPath), before);
  });

  it("refuses sheets or xlsx given beside path", async () => {
    const withSheets = editArgs([{ op: "set", cell: "A1", v: 1 }]);
    Object.assign(withSheets, { sheets: book });
    await assert.rejects(pluginCore.execute(hostContext(filesWith()), withSheets), /either sheets or xlsx.*or path and edits/);
    const withXlsx = editArgs([{ op: "set", cell: "A1", v: 1 }]);
    Object.assign(withXlsx, { xlsx: { file: "artifacts/uploads/x.xlsx" } });
    await assert.rejects(pluginCore.execute(hostContext(filesWith()), withXlsx), /either sheets or xlsx.*or path and edits/);
  });

  it("refuses an edit on a host without files.artifacts", async () => {
    await assert.rejects(pluginCore.execute({}, editArgs([{ op: "set", cell: "A1", v: 1 }])), /files\.artifacts/);
  });

  ["artifacts/spreadsheets/../x.json", "artifacts/html/x.json", "x.json"].forEach((bad) => {
    it(`refuses the path ${bad}`, async () => {
      const files = filesWith();
      await assert.rejects(pluginCore.execute(hostContext(files), editArgs([{ op: "set", cell: "A1", v: 1 }], { path: bad })), /artifacts\/spreadsheets/);
      assert.equal(files.store.size, 1);
    });
  });

  it("refuses a path with no saved workbook", async () => {
    await assert.rejects(pluginCore.execute(hostContext(memoryFiles()), editArgs([{ op: "set", cell: "A1", v: 1 }])), /no saved workbook at/);
  });

  it("checks the edited workbook as a create is checked", async () => {
    const withEmpty: SpreadsheetSheet[] = [...book, { name: "Empty", data: [] }];
    const files = filesWith(withEmpty);
    const before = files.store.get(relPath);
    await assert.rejects(pluginCore.execute(hostContext(files), editArgs([{ op: "set", cell: "Data!A1", v: 1 }])), /sheet "Empty": data has no rows/);
    assert.equal(files.store.get(relPath), before);
    await pluginCore.execute(hostContext(files), editArgs([{ op: "set", cell: "Empty!A1", v: 1 }]));
    assert.deepEqual(stored(files)[2]?.data, [[{ v: 1 }]], "an edit that gives the sheet a row passes");
  });
});

describe("edits and saves of one file are serialized", () => {
  it("never loses an edit to a save made on the version before it", async () => {
    const files = filesWith();
    const base = sha256(JSON.stringify(book));
    const userBook: SpreadsheetSheet[] = [{ name: "Data", data: [[{ v: "user" }]] }, ...book.slice(1)];
    const [edit, save] = await Promise.all([
      pluginCore.execute(hostContext(files), editArgs([{ op: "set", cell: "Data!B1", v: "agent" }])),
      executeSpreadsheetDispatch(files, { kind: "saveSpreadsheet", path, sheets: userBook, baseVersion: base }),
    ]);
    assert.deepEqual(edit.data, { sheets: path });
    assert.equal(save.data?.conflict, true, "the save made on the old version is refused, not written over the edit");
    assert.deepEqual(stored(files)[0]?.data[0], [{ v: "Item" }, { v: "agent" }]);
  });
});

describe("creating names the version an edit can pass", () => {
  it("puts the saved file's version and the way to edit it in the reply", async () => {
    const files = memoryFiles();
    const created = await pluginCore.execute(hostContext(files), { title: "T", sheets: book });
    const createdPath = created.data?.sheets;
    assert.ok(typeof createdPath === "string", "the create answered its path");
    const version = sha256(files.store.get(createdPath.slice("artifacts/".length)) ?? "");
    assert.ok(created.message.includes(`(version ${version})`), created.message);
    assert.match(created.message, /send edits with this path/);
    const edited = await pluginCore.execute(hostContext(files), editArgs([{ op: "set", cell: "A1", v: 1 }], { path: createdPath, baseVersion: version }));
    assert.deepEqual(edited.data, { sheets: createdPath });
  });
});
