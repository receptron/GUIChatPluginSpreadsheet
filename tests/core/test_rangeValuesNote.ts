// The calculated values of ranges asked for in `values`, through the tool call: each equals
// readCalculatedRange on the saved file. Rerun the generated check with VALUES_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pluginCore } from "../../src/core/plugin.js";
import { readCalculatedRange } from "../../src/core/rangeValues.js";
import { trimmedRows } from "../../src/core/rangeValuesText.js";
import { rangeValuesNote, VALUES_RANGES } from "../../src/core/rangeValuesNote.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { hostContext, memoryFiles } from "./memoryFiles.js";
import { forTrials, pick, type Random } from "../engine/seededRandom.js";

const DATA: SpreadsheetSheet = {
  name: "Data",
  data: [[{ v: "Region" }, { v: "Sales" }], ...["E", "W", "E", "N", "W", "E"].map((region, index) => [{ v: region }, { v: (index + 1) * 10 }])],
};
const DASH: SpreadsheetSheet = { name: "Dash", data: [[{ v: "=SORT(UNIQUE(Data!A2:A7))" }, { v: "=SUMIFS(Data!B2:B7,Data!A2:A7,A1#)" }]] };

const call = async (args: Record<string, unknown>, files = memoryFiles()): Promise<string> =>
  (await pluginCore.execute(hostContext(files), { title: "t", ...args })).message ?? "";

const afterNote = (message: string): string => message.slice(message.indexOf("\nThe calculated values asked for"));

describe("values in a create", () => {
  it("gives a spilled summary's rows", async () => {
    const message = await call({ sheets: [DATA, DASH], values: ["Dash!A1:C10"] });
    assert.ok(message.endsWith('\n- Dash!A1:B3 = [["E",100],["N",40],["W",70]]'), afterNote(message));
  });

  it("answers each range that cannot be read with why, and counts the ranges past the limit", async () => {
    const asked = ["Nope!A1", "junk", "A1:A200000", "Data!Z1:Z3", "Data!A1", "Data!B1", "Data!B2"];
    const note = afterNote(await call({ sheets: [DATA], values: asked }));
    assert.match(note, /- the spreadsheet has no sheet named "Nope"\./);
    assert.match(note, /- "junk" is not a range such as Data!A1:C13\./);
    assert.match(note, /- "A1:A200000" has 200000 cells; the limit is 100000\./);
    assert.match(note, /- Data!Z1:Z3 is blank\./);
    assert.match(note, /- Data!A1 = \[\["Region"\]\]/);
    assert.ok(note.endsWith(`- 2 more range(s) not read: at most ${VALUES_RANGES} a reply.`), note);
  });

  it("answers a values that is not a list of texts", async () => {
    assert.match(await call({ sheets: [DATA], values: "A1" }), /values must be a list of ranges such as \["Dash!A1:C10"\], not the text "A1"\./);
    const message = await call({ sheets: [DATA], values: ["A1", 3] });
    assert.match(message, /values entry 2 is the number 3, not a range such as "Dash!A1:C10"\./);
    assert.match(message, /- A1 = \[\["Region"\]\]/);
  });

  it("adds nothing when values is left out, null or empty", async () => {
    const plain = await call({ sheets: [DATA] });
    assert.ok(!plain.includes("calculated values asked for"));
    assert.equal(rangeValuesNote([DATA], []), "");
    assert.ok(!(await call({ sheets: [DATA], values: null })).includes("asked"));
  });
});

describe("values in an edit", () => {
  it("gives the edited workbook's values", async () => {
    const files = memoryFiles();
    const path = /Saved to (\S+)/.exec(await call({ sheets: [DATA, DASH] }, files))?.[1] ?? "";
    const message =
      (await pluginCore.execute(hostContext(files), { title: "t", path, edits: [{ op: "set", cell: "Data!B2", v: 1000 }], values: ["Dash!A1:B3"] })).message ??
      "";
    assert.ok(message.endsWith('\n- Dash!A1:B3 = [["E",1090],["N",40],["W",70]]'), message);
  });
});

const CELLS = [1, -2.5, 0, "a", "b c", 'q"', true, "", "=A1*2", "=ROW()", "=1/0", '=TEXT(5,"0.0")', "=SEQUENCE(2,2)", '=B1&"x"', null];

const generatedSheet = (random: Random): SpreadsheetSheet => {
  const [height, width] = [1 + Math.floor(random() * 5), 1 + Math.floor(random() * 4)];
  const data = Array.from({ length: height }, () => Array.from({ length: width }, () => pick(random, CELLS)).map((v) => (v === null ? null : { v })));
  return { name: "G", data };
};

const RANGES = ["A1:F7", "B2:C3", "G!A1:A1", "C1:C9", "A3:E3"];

/** The rows the reply gives for `range` of a workbook of `sheet`, and readCalculatedRange's rows of the saved file, trimmed. */
async function givenAndRead(sheet: SpreadsheetSheet, range: string): Promise<{ given: unknown; read: unknown }> {
  const files = memoryFiles();
  const message = await call({ sheets: [sheet], values: [range] }, files);
  const path = /Saved to (\S+)/.exec(message)?.[1] ?? "";
  const line = message.slice(message.lastIndexOf("\n- ") + 3);
  const given: unknown = line.endsWith("is blank.") ? [] : JSON.parse(line.slice(line.indexOf(" = ") + 3));
  return { given, read: trimmedRows(await readCalculatedRange(files, path, range)) };
}

describe("generated workbooks", () => {
  const seed = Number(process.env["VALUES_SEED"] ?? Date.now() % 1_000_000);
  it(`give each range as readCalculatedRange reads the saved file (seed ${seed})`, async () => {
    const cases: { sheet: SpreadsheetSheet; range: string }[] = [];
    forTrials(seed, 40, (random) => cases.push({ sheet: generatedSheet(random), range: pick(random, RANGES) }));
    const results = await Promise.all(cases.map(({ sheet, range }) => givenAndRead(sheet, range)));
    results.forEach(({ given, read }, index) =>
      assert.deepEqual(given, read, `seed ${seed}, ${cases[index]?.range}, ${JSON.stringify(cases[index]?.sheet.data)}`),
    );
  });
});
