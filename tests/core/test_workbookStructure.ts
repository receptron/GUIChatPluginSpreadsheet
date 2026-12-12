// A workbook's structure: the issue's example by hand; spills, circular references, INDIRECT, notes,
// raw data and the caps; and over generated workbooks, the roles partition the non-blank cells and
// agree with the dependents walk. The generated run prints its seed; rerun one with
// WORKBOOK_STRUCTURE_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { workbookStructure, type CellRole } from "../../src/core/workbookStructure.js";
import { STRUCTURE_BLOCKS_LISTED, STRUCTURE_CHAR_LIMIT, workbookStructureNote } from "../../src/core/workbookStructureNote.js";
import { dependentsOf } from "../../src/core/dependentCells.js";
import { calculatedWorkbook, formulaIn, type Workbook } from "../../src/core/workbookCells.js";
import { isBlankStored } from "../../src/core/blankStored.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { indexToColumn } from "../../src/engine/parser.js";
import type { SpreadsheetArgs, SpreadsheetSheet, StorableCell } from "../../src/core/types.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { seededRandom, type Random } from "../engine/seededRandom.js";

const cells = (rows: (number | string | boolean | null)[][]): StorableCell[][] => rows.map((row) => row.map((value) => (value === null ? null : { v: value })));

const calculated = (sheets: SpreadsheetSheet[]): Workbook => calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS);

const noteOf = (sheets: SpreadsheetSheet[], asked: number[] = sheets.map((_, index) => index)): string => {
  const workbook = calculated(sheets);
  return workbookStructureNote(workbook, workbookStructure(workbook, asked), []);
};

/** How far past the limit the sheet lines may run: the header and the line counting the sheets left out. */
const STRUCTURE_LINE_SLACK = 400;

const issueExample: SpreadsheetSheet[] = [
  {
    name: "Inputs",
    data: cells([
      ["Units", 100],
      ["Price", 10],
      ["Note rate", 0.05],
    ]),
    notes: [{ cell: "B1", text: "units sold a month" }],
  },
  {
    name: "Model",
    data: cells([
      [null, "=Inputs!B1*Inputs!B2"],
      [null, "=B1*0.2"],
      [null, "=B1-B2"],
    ]),
  },
  { name: "Summary", data: cells([[null, "=Model!B3"]]) },
];

describe("workbookStructureNote", () => {
  it("sorts the issue's example into inputs, an unused constant, calculations and an output, with the links and order", () => {
    assert.equal(
      noteOf(issueExample),
      "\nWorkbook structure (each non-blank cell as an input, a calculation, an output, an unused constant or a label; the workbook is not changed):" +
        '\n- Sheet "Inputs": inputs B1:B2 (2 cells); unused constants B3 (1 cell); labels A1:A3 (3 cells). Notes on inputs: B1 "units sold a month".' +
        '\n- Sheet "Model": calculations B1:B3 (3 cells).' +
        '\n- Sheet "Summary": outputs B1 (1 cell).' +
        "\n- Links between sheets (sheet read -> sheet reading it): Inputs -> Model (1 formula); Model -> Summary (1 formula). From inputs to outputs: Inputs, Model, Summary.",
    );
  });

  it("gives only the sheets asked for, with the links of the whole workbook", () => {
    const note = noteOf(issueExample, [1]);
    assert.doesNotMatch(note, /Sheet "Inputs"|Sheet "Summary"/);
    assert.match(note, /Sheet "Model": calculations B1:B3/);
    assert.match(note, /Inputs -> Model \(1 formula\); Model -> Summary/);
  });

  it("calls a spill's anchor a calculation when a cell of its table is read", () => {
    const note = noteOf([{ name: "S", data: cells([["=SEQUENCE(3)", "=A3*2"]]) }]);
    assert.match(note, /calculations A1 \(1 cell\); outputs B1 \(1 cell\)/);
  });

  it("names the formula cells on a circular reference, a cell reading itself included, and gives no order for sheets reading each other", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "A", data: cells([["=B!A1+1", "=B1"]]) },
      { name: "B", data: cells([["=A!A1*2"]]) },
    ];
    const note = noteOf(sheets);
    assert.match(note, /Formula cells on a circular reference \(3\): A!A1, A!B1, B!A1\./);
    assert.match(note, /Sheets read each other, so there is no order from inputs to outputs\./);
  });

  it("names formulas calling INDIRECT or OFFSET, whose reads are not counted", () => {
    const note = noteOf([{ name: "S", data: cells([[5, 7, '=INDIRECT("B1")', "=OFFSET(A1,1,0)+1", '="OFFSET("']]) }]);
    assert.match(note, /inputs A1 \(1 cell\); outputs C1:E1 \(3 cells\); unused constants B1 \(1 cell\)/, "B1 is read only through INDIRECT");
    assert.match(note, /INDIRECT or OFFSET.*\(2\): S!C1, S!D1\./, "a function name inside text is no call");
  });

  it("calls a sheet of values no formula reads raw data, and an empty sheet empty", () => {
    const note = noteOf([
      {
        name: "Data",
        data: cells([
          ["id", "x"],
          [1, 2],
          [2, 4],
        ]),
      },
      { name: "Empty", data: [[]] },
    ]);
    assert.match(
      note,
      /Sheet "Data": unused constants A2:B3 \(4 cells\); labels A1:B1 \(2 cells\); no formula reads this sheet or stands on it, so it looks like raw data\./,
    );
    assert.match(note, /Sheet "Empty": no cells hold anything\./);
    assert.match(note, /No formula reads another sheet\./);
  });

  it("lists at most STRUCTURE_BLOCKS_LISTED ranges of a role and counts the rest", () => {
    const row = Array.from({ length: 2 * STRUCTURE_BLOCKS_LISTED + 6 }, (_, k) => (k % 2 === 0 ? k : null));
    const note = noteOf([{ name: "S", data: cells([row]) }]);
    assert.match(note, /, and 3 more ranges \(3 cells\) \(11 cells\)/);
  });

  it("stops adding sheets past STRUCTURE_CHAR_LIMIT and counts them, the first always written", () => {
    const wide = Array.from({ length: 200 }, (_, k) => (k % 2 === 0 ? k : null));
    const sheets = Array.from({ length: 30 }, (_, k): SpreadsheetSheet => ({ name: `Sheet number ${k}`, data: cells([wide, [`=A1+${k}`]]) }));
    const note = noteOf(sheets);
    assert.match(note, /- And \d+ more sheets, past the length a reply allows; ask for them by name\./);
    assert.ok((note.split("\n- Links")[0] ?? "").length < STRUCTURE_CHAR_LIMIT + STRUCTURE_LINE_SLACK, "one sheet line past the limit at most");
  });

  it("names the sheets asked for that are not there", () => {
    const workbook = calculated(issueExample);
    assert.equal(workbookStructureNote(workbook, null, ["Nope"]), '\nWorkbook structure:\n- No sheet is named "Nope".');
    assert.equal(workbookStructureNote(workbook, null, []), "");
  });
});

const ROLES: CellRole[] = ["input", "calculation", "output", "unused", "label"];

const SEED = Number(process.env["WORKBOOK_STRUCTURE_SEED"] ?? Date.now() % 1_000_000);
const CASES = 120;
const SPAN = 6;
const SHEETS = ["In", "Mid", "Out"];

const index = (random: Random, size: number): number => Math.floor(random() * size);

function randomCell(random: Random, sheet: number): string | number | boolean | null {
  const roll = random();
  if (roll < 0.3) return null;
  if (roll < 0.45) return index(random, 100);
  if (roll < 0.5) return random() < 0.5;
  if (roll < 0.6) return `label ${index(random, 9)}`;
  const target = `${SHEETS[index(random, sheet + 1)]}!${indexToColumn(index(random, SPAN))}${index(random, SPAN) + 1}`;
  const column = indexToColumn(index(random, SPAN));
  return random() < 0.7 ? `=${target}+1` : `=SUM(${column}1:${column}${index(random, SPAN) + 1})`;
}

const randomWorkbook = (random: Random): SpreadsheetSheet[] =>
  SHEETS.map((name, sheet) => ({ name, data: cells(Array.from({ length: SPAN }, () => Array.from({ length: SPAN }, () => randomCell(random, sheet)))) }));

describe(`workbookStructure over generated workbooks (seed ${SEED})`, () => {
  it(`gives every non-blank cell one role, agreeing with the dependents walk, over ${CASES} workbooks`, () => {
    console.log(`WORKBOOK_STRUCTURE_SEED=${SEED}`);
    const random = seededRandom(SEED);
    const counts: Record<CellRole, number> = { input: 0, calculation: 0, output: 0, unused: 0, label: 0 };
    Array.from({ length: CASES }, (_, k) => k).forEach((caseIndex) => {
      const sheets = randomWorkbook(random);
      const workbook = calculated(sheets);
      const structure = workbookStructure(workbook, [0, 1, 2]);
      const context = `case ${caseIndex} (seed ${SEED}): ${JSON.stringify(sheets)}`;
      structure.sheets.forEach(({ sheet, roles }) => {
        const nonBlank = (sheets[sheet]?.data ?? []).flatMap((row, r) => row.flatMap((cell, c) => (isBlankStored(cell) ? [] : [`${r}:${c}`])));
        const given = Object.values(roles).flatMap((places) => places.map(({ row, col }) => `${row}:${col}`));
        assert.deepEqual(given.toSorted(), nonBlank.toSorted(), `${context}: sheet ${sheet} partition`);
        ROLES.forEach((role) =>
          roles[role].forEach((place) => {
            counts[role] += 1;
            const read = dependentsOf(workbook, [place]).dependents.length > 0;
            const isFormula = formulaIn(sheets[sheet]?.data[place.row]?.[place.col]) !== null;
            const where = `${context}: ${role} at ${JSON.stringify(place)}`;
            assert.equal(read, role === "input" || role === "calculation", where);
            assert.equal(isFormula, role === "calculation" || role === "output", where);
          }),
        );
      });
    });
    console.log(`roles found ${JSON.stringify(counts)}`);
    assert.ok(
      Object.values(counts).every((count) => count > 0),
      "every role is exercised",
    );
  });
});

const reply = async (structure: unknown): Promise<string> => {
  const args: SpreadsheetArgs = { title: "t", sheets: issueExample };
  Object.assign(args, { structure });
  return (await executeSpreadsheet({}, args)).message;
};

describe("the structure request", () => {
  it("gives the structure of every sheet for true, of the named ones for a list, and says which names are no sheet", async () => {
    assert.match(await reply(true), /Sheet "Inputs": inputs B1:B2.*\n- Sheet "Model".*\n- Sheet "Summary"/);
    const named = await reply(["Summary", "Nope"]);
    assert.match(named, /Sheet "Summary": outputs B1 \(1 cell\)\./);
    assert.doesNotMatch(named, /Sheet "Inputs"/);
    assert.match(named, /No sheet is named "Nope"\./);
  });

  it("says nothing without it, and names a request it cannot read", async () => {
    assert.doesNotMatch(await reply(undefined), /Workbook structure/);
    assert.doesNotMatch(await reply(false), /Workbook structure/);
    assert.match(await reply("Inputs"), /structure must be true, or a list of sheet names such as \["Sales"\], not the text "Inputs"\./);
    assert.match(await reply([]), /structure is an empty list/);
  });
});
