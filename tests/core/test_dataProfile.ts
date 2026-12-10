// The profile of a calculated workbook, and the note the reply writes from it.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dataProfile, PROFILE_COLUMNS, repeatedHeaders } from "../../src/core/dataProfile.js";
import { dataProfileNote, PROFILE_CHAR_LIMIT } from "../../src/core/dataProfileNote.js";
import { calculatedWorkbook } from "../../src/core/workbookCells.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import type { SpreadsheetArgs, SpreadsheetSheet, StorableCell } from "../../src/core/types.js";
import { duplicateRowGroups } from "../../src/core/duplicateRows.js";
import { pick, seededRandom } from "../engine/seededRandom.js";

const sheet = (rows: StorableCell[][], name = "S"): SpreadsheetSheet => ({ name, data: rows });
const profileOf = (sheets: SpreadsheetSheet[], request: { sheets: "all" | string[] } = { sheets: "all" }) =>
  dataProfile(calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS), request);
const first = (sheets: SpreadsheetSheet[]) => {
  const [profiled] = profileOf(sheets).sheets;
  assert.ok(profiled);
  return profiled;
};
const SALES = sheet([
  [{ v: "Region" }, { v: "Units" }, { v: "Date", f: "YYYY-MM-DD" }],
  [{ v: "East" }, { v: 10 }, { v: "01/15/2025" }],
  [{ v: "West" }, { v: 30 }, { v: "=DATE(2025,3,31)", f: "YYYY-MM-DD" }],
]);
const reply = async (asked: Record<string, unknown>, sheets: SpreadsheetSheet[] = [SALES]): Promise<string> => {
  const args: SpreadsheetArgs = { title: "t", sheets, ...asked };
  return (await executeSpreadsheet({}, args)).message;
};

describe("dataProfile", () => {
  it("finds the used range, a header and the data rows", () => {
    const profiled = first([SALES]);
    assert.deepEqual(profiled.range, { top: 0, left: 0, bottom: 2, right: 2 });
    assert.equal(profiled.hasHeader, true);
    assert.equal(profiled.dataRows, 2);
    assert.deepEqual(
      profiled.columns.map((column) => column.header),
      ["Region", "Units", "Date"],
    );
    assert.deepEqual(profiled.columns[2]?.profile.dates, { earliest: 45672, latest: 45747 });
    assert.equal(profiled.columns[2]?.profile.formulas, 1);
  });

  it("finds a range that does not start at A1", () => {
    const profiled = first([sheet([[], [null, null], [null, { v: "x" }, { v: 1 }], [null, null, { v: 2 }]])]);
    assert.deepEqual(profiled.range, { top: 2, left: 1, bottom: 3, right: 2 });
  });

  it("finds no header in a table of text, one row, or a first row with a formula or a number", () => {
    assert.equal(first([sheet([[{ v: "Name" }], [{ v: "Ann" }]])]).hasHeader, false);
    assert.equal(first([sheet([[{ v: "A" }, { v: "B" }]])]).hasHeader, false);
    assert.equal(first([sheet([[{ v: '="A"' }], [{ v: 1 }]])]).hasHeader, false);
    assert.equal(first([sheet([[{ v: 2024 }], [{ v: 1 }]])]).hasHeader, false);
    assert.equal(first([sheet([[{ v: "A" }], [{ v: 1 }]])]).dataRows, 1);
  });

  it("counts a table's spilled cells as formulas", () => {
    const profiled = first([sheet([[{ v: "N" }], [{ v: "=SEQUENCE(3)" }]])]);
    assert.equal(profiled.dataRows, 3);
    assert.equal(profiled.columns[0]?.profile.formulas, 3);
    assert.deepEqual(profiled.columns[0]?.profile.numbers, { min: 1, max: 3, mean: 2 });
  });

  it("reports repeated header names and data under a blank header", () => {
    const profiled = first([
      sheet([
        [{ v: "Units" }, { v: " units" }, { v: "" }, { v: "X" }],
        [{ v: 1 }, { v: 2 }, { v: 3 }, null],
      ]),
    ]);
    assert.deepEqual(profiled.problems, ['header "Units" is given to more than one column', "column C holds data under a blank header"]);
    assert.deepEqual(repeatedHeaders(["a", "", "", "A", "b", "a"]), ["a"]);
  });

  it("reports data rows holding the same values, by calculated value, with or without a header", () => {
    const withHeader = first([
      sheet([
        [{ v: "Region" }, { v: "Units" }, { v: "Revenue" }],
        [{ v: "East" }, { v: 2 }, { v: "=B2*10" }],
        [{ v: "West" }, { v: 3 }, { v: "=B3*10" }],
        [{ v: "East" }, { v: 2 }, { v: "=B4*10" }],
        [{ v: "east" }, { v: 2 }, { v: 20 }],
        [{ v: "East" }, { v: 2 }, { v: 20 }],
      ]),
    ]);
    assert.deepEqual(withHeader.problems, [
      "rows 2, 4 and 6 hold the same values",
      'texts that differ only in case or spaces (one value each?) in column A: "East" (A2) / "east" (A5)',
    ]);
    const noHeader = first([sheet([[{ v: 1 }, null], [{ v: 2 }, null], [{ v: 1 }, { v: "" }], [null, null], [null, null], [{ v: 2 }]])]);
    assert.deepEqual(noHeader.problems, ["rows 1 and 3 hold the same values", "rows 2 and 6 hold the same values"]);
  });

  it("names the first rows of a large group and counts the rest, after the header problems", () => {
    const rows: StorableCell[][] = [[{ v: "N" }, { v: "N" }], ...Array.from({ length: 8 }, () => [{ v: 1 }, { v: 1 }])];
    assert.deepEqual(first([sheet(rows)]).problems, ['header "N" is given to more than one column', "rows 2, 3, 4, 5, 6 and 3 more hold the same values"]);
  });

  it("groups duplicate rows in order, groups by their first row, leaving empty rows out", () => {
    assert.deepEqual(duplicateRowGroups([]), []);
    assert.deepEqual(duplicateRowGroups([null, null]), []);
    assert.deepEqual(duplicateRowGroups([["b"], ["a"], ["b"], ["a"], ["b"]]), [
      [0, 2, 4],
      [1, 3],
    ]);
    assert.deepEqual(duplicateRowGroups([[1], ["1"], [true], [1]]), [[0, 3]]);
    assert.deepEqual(duplicateRowGroups([[undefined], [""], [null]]), [[0, 1, 2]]);
  });

  it("profiles a limited number of columns and counts the rest", () => {
    const width = PROFILE_COLUMNS + 5;
    const profiled = first([sheet([Array.from({ length: width }, (_, index) => ({ v: `H${index}` })), Array.from({ length: width }, () => ({ v: 1 }))])]);
    assert.equal(profiled.columns.length, PROFILE_COLUMNS);
    assert.equal(profiled.moreColumns, 5);
  });

  it("profiles an empty sheet as empty", () => {
    assert.deepEqual(first([sheet([])]).range, null);
    assert.deepEqual(first([sheet([[null, { v: "" }]])]).range, null);
  });

  it("profiles the sheets named, without case, once each in workbook order, and names the ones it lacks", () => {
    const sheets = [sheet([[{ v: 1 }]], "A"), sheet([[{ v: 2 }]], "B")];
    const profiled = profileOf(sheets, { sheets: ["b", "nope", "A", "B"] });
    assert.deepEqual(
      profiled.sheets.map((each) => each.name),
      ["A", "B"],
    );
    assert.deepEqual(profiled.unknownSheets, ["nope"]);
  });
});

const long = (prefix: string, index: number): string => `${prefix} ${index} ${"long ".repeat(20).trimEnd()}`;

const wide = (name: string): SpreadsheetSheet =>
  sheet(
    [
      Array.from({ length: PROFILE_COLUMNS }, (_, index) => ({ v: `A rather long column header ${index}` })),
      Array.from({ length: PROFILE_COLUMNS }, () => ({ v: "some text value" })),
    ],
    name,
  );

describe("dataProfileNote", () => {
  it("writes each column's kind, counts and summaries", () => {
    const note = dataProfileNote(profileOf([SALES]));
    assert.equal(
      note,
      ' Data profile, from the calculated values: Sheet "S" (A1:C3): header row 1, 2 data rows. A "Region": text, 2 distinct, text such as "East", "West". B "Units": number, 2 distinct, min 10, max 30, mean 20. C "Date": date, 2 distinct, 1 formula, dates 2025-01-15 to 2025-03-31.',
    );
  });

  it("counts a number written as text as the number SUM reads, and a code as text (#1184)", async () => {
    const units = sheet([[{ v: "Units" }], [{ v: 12 }], [{ v: "15" }], [{ v: "1,200" }], [{ v: "007" }], [{ v: "2025-01-03" }]]);
    const note = dataProfileNote(profileOf([units]));
    assert.match(
      note,
      /A "Units": mixed \(3 number, 1 date, 1 text\), 5 distinct, min 12, max 1200, mean 409, dates 2025-01-03 to 2025-01-03, text such as "007"\./,
    );
    const total = sheet([[{ v: "=SUM(S!A2:A5)" }]], "T");
    assert.match(await reply({ explain: ["T!A1"] }, [units, total]), /T!A1 = 1227, from =SUM\(S!A2:A5\)\. It reads S!A2:A5 \(4 cells: 3 number, 1 text\)/);
  });

  it("writes mixed columns with their counts, and rounds long numbers", () => {
    const note = dataProfileNote(profileOf([sheet([[{ v: "H" }], [{ v: 1 / 3 }], [{ v: "x" }], [{ v: true }]])]));
    assert.match(note, /A "H": mixed \(1 number, 1 text, 1 logical\), 3 distinct, min 0\.333333, max 0\.333333, mean 0\.333333, text such as "x"\./);
  });

  it("names the columns left out", () => {
    const width = PROFILE_COLUMNS + 2;
    const note = dataProfileNote(profileOf([sheet([Array.from({ length: width }, () => ({ v: 1 }))])]));
    assert.match(note, / 2 more columns \(U to V\) not profiled, to keep this reply short\.$/);
  });

  it("stays within its length for one sheet of long columns, cutting columns and naming them", () => {
    const rows = [Array.from({ length: PROFILE_COLUMNS }, (_, col): { v: string | number } => ({ v: long("Header", col) }))].concat(
      Array.from({ length: 3 }, (_, row) => Array.from({ length: PROFILE_COLUMNS }, (_cell, col) => ({ v: row === 0 ? col : long(`Value ${row}`, col) }))),
    );
    const note = dataProfileNote(profileOf([sheet(rows)]));
    assert.ok(note.length <= PROFILE_CHAR_LIMIT, `${note.length} characters`);
    assert.match(note, / \d+ more columns \([A-Z]+ to T\) not profiled, to keep this reply short\.$/);
  });

  it("stays within its length whatever the sheets, their names and the unknown names", () => {
    const longName = "N".repeat(100);
    const wideSheet = (index: number): SpreadsheetSheet =>
      sheet(
        [
          Array.from({ length: PROFILE_COLUMNS + 3 }, (_, col) => ({ v: `${longName}${col % 2}` })),
          Array.from({ length: PROFILE_COLUMNS + 3 }, () => ({ v: longName })),
        ],
        `${longName}${index}`,
      );
    [1, 2, 30].forEach((count) => {
      const profiled = profileOf(Array.from({ length: count }, (_, index) => wideSheet(index)));
      const note = dataProfileNote({ ...profiled, unknownSheets: Array.from({ length: 9 }, () => longName) });
      assert.ok(note.length <= PROFILE_CHAR_LIMIT, `${count} sheets: ${note.length} characters`);
      assert.match(note, /Sheet "N+/);
    });
  });

  it("stays within its length when the sheets left out have long names of characters two UTF-16 units wide", () => {
    const longName = "\u{1F600}".repeat(100_000);
    [2, 30].forEach((count) => {
      const sheets = Array.from({ length: count }, (_, index) => sheet([[{ v: longName }], [{ v: index }]], `${index}${longName}`));
      const note = dataProfileNote(profileOf(sheets));
      assert.ok(note.length <= PROFILE_CHAR_LIMIT, `${count} sheets: ${note.length} characters`);
      assert.match(note, /more characters\]"/);
    });
  });

  it("stops adding sheets past its length, always writing the first, and names the sheets left out", () => {
    const sheets = Array.from({ length: 12 }, (_, index) => wide(`Sheet${index}`));
    const note = dataProfileNote(profileOf(sheets));
    assert.match(note, /Sheet "Sheet0"/);
    assert.match(note, /more sheets not profiled, to keep this reply short: "Sheet\d+", .*, and \d+ more; name them in profile to see them\.$/);
    const lead = note.slice(0, note.indexOf(" more sheets not profiled"));
    assert.ok(lead.length < PROFILE_CHAR_LIMIT * 2, `${lead.length} characters before the sheets left out`);
  });

  it("writes only the unknown sheet names, or nothing", () => {
    assert.equal(dataProfileNote({ sheets: [], unknownSheets: [] }), "");
    assert.equal(dataProfileNote({ sheets: [], unknownSheets: ["X"] }), ' profile names no sheet of this workbook: "X".');
  });
});

describe("presentSpreadsheet with profile", () => {
  it("adds the profile only when asked", async () => {
    assert.equal(await reply({}), "Created spreadsheet: t");
    assert.equal(await reply({ profile: false }), "Created spreadsheet: t");
    assert.match(await reply({ profile: true }), /^Created spreadsheet: t Data profile, from the calculated values: Sheet "S"/);
  });

  it("adds no note for a number written as text, which every formula reads as that number", async () => {
    assert.equal(await reply({}, [sheet([[{ v: "42" }, { v: "=SUM(A1)" }]])]), "Created spreadsheet: t");
  });

  it("answers an unreadable profile", async () => {
    const message = await reply({ profile: ["S", 4] });
    assert.match(message, /profile entry 2 is the number 4, not a sheet name\./);
    assert.match(message, /Sheet "S"/);
  });
});

const POOL: StorableCell[] = [
  { v: 1 },
  { v: 2 },
  { v: "1" },
  { v: "1,200" },
  { v: 1200 },
  { v: "007" },
  { v: "a" },
  { v: "A" },
  { v: true },
  null,
  { v: "=1" },
  { v: '="a"' },
  { v: "" },
];
const DUP_SEED = Number(process.env["DUP_SEED"] ?? Date.now() % 1_000_000);

describe(`the rows the profile calls duplicates are the ones DROPDUPLICATES drops, empty rows apart (seed ${DUP_SEED})`, () => {
  it("for generated tables", () => {
    const random = seededRandom(DUP_SEED);
    Array.from({ length: 300 }).forEach((_, trial) => {
      const rowCount = 1 + Math.floor(random() * 8);
      const body: StorableCell[][] = Array.from({ length: rowCount }, () =>
        random() < 0.2 ? [null, null, null] : [{ v: pick(random, [1, 2]) }, pick(random, POOL), pick(random, POOL)],
      );
      const table = sheet([[{ v: "A" }, { v: "B" }, { v: "C" }], ...body]);
      const workbook = calculatedWorkbook([table, sheet([[{ v: `=DROPDUPLICATES(S!A2:C${rowCount + 1})` }]], "D")], NO_CUSTOM_FUNCTIONS);
      const [profiled] = dataProfile(workbook, { sheets: ["S"] }).sheets;
      assert.ok(profiled);
      const dropped = new Set(
        profiled.problems.flatMap((line) => {
          const rows = /^rows (.*) hold the same values$/.exec(line)?.[1];
          return rows === undefined
            ? []
            : rows
                .split(/, | and /)
                .slice(1)
                .map(Number);
        }),
      );
      // DROPDUPLICATES keeps the first of several empty rows; the profile names none of them.
      const isEmpty = (index: number): boolean => body[index]?.every((cell) => cell === null) ?? false;
      const firstEmpty = body.findIndex((_, index) => isEmpty(index));
      const kept = body
        .map((_, index) => index)
        .filter((index) => !isEmpty(index) || index === firstEmpty)
        .map((index) => index + 2)
        .filter((row) => !dropped.has(row));
      const three = (row: readonly unknown[] | undefined): unknown[] => [0, 1, 2].map((col) => row?.[col] ?? "");
      const keptValues = kept.map((row) => three(workbook.calculated[0]?.[row - 1]));
      const spilled = (workbook.calculated[1] ?? []).map(three);
      assert.deepEqual(spilled, keptValues, `trial ${trial}: ${JSON.stringify(body)}`);
    });
  });
});

describe("the profile's data-quality problems", () => {
  const CITY_SALES = sheet([
    [{ v: "City" }, { v: "Sales" }],
    [{ v: "NY" }, { v: 10 }],
    [{ v: "ny " }, { v: 12 }],
    [{ v: " New York" }, { v: 11 }],
    [{ v: "LA" }, { v: 13 }],
    [{ v: "LA" }, { v: 9000 }],
    [{ v: "Boston" }, { v: 14 }],
  ]);

  it("names the issue's example cells in the reply", async () => {
    const message = await reply({ profile: true }, [CITY_SALES]);
    assert.match(
      message,
      / Problems: stray spaces in column A: A3 \(trailing\), A4 \(leading\); texts that differ only in case or spaces \(one value each\?\) in column A: "NY" \(A2\) \/ "ny " \(A3\); outliers \(the IQR rule, as OUTLIERS\) in column B: B6 \(9000\)\.$/,
    );
  });

  it("names the outliers OUTLIERS flags on the same column", () => {
    const withOutliers = sheet(CITY_SALES.data.map((row, index) => row.concat([{ v: index === 0 ? "Flag" : `=INDEX(OUTLIERS(B2:B7),${index})` }])));
    const flags = first([withOutliers]).columns[2]?.profile;
    assert.equal(flags?.counts.logical, 6);
    const calculated = calculatedWorkbook([withOutliers], NO_CUSTOM_FUNCTIONS).calculated[0] ?? [];
    const flagged = calculated.flatMap((row, index) => (row[2] === true ? [`B${index + 1}`] : []));
    assert.deepEqual(flagged, ["B6"]);
  });

  it("names a number typed into a Text-format cell among numbers", () => {
    const profiled = first([sheet([[{ v: "Qty" }], [{ v: 1 }], [{ v: "2", f: "@" }], [{ v: 3 }]])]);
    assert.deepEqual(profiled.problems, ['numbers or dates written as text among numbers or dates in column A: A3 "2"']);
  });

  it("adds nothing for clean columns", () => {
    assert.deepEqual(first([SALES]).problems, []);
  });
});
