// The sheet names Excel does not allow, named in the reply (#536). The generated check holds the rules
// to the xlsx library the View downloads with: a name accepted here is accepted there, and a name
// rejected here for its characters, length or apostrophes is rejected there. Rerun with SHEET_NAME_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { SHEET_NAME_FORBIDDEN, SHEET_NAME_MAX_LENGTH, sheetNameNote, sheetNameProblems } from "../../src/core/sheetNameRules.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import type { ToolContext } from "gui-chat-protocol";
import { pick, seededRandom } from "../engine/seededRandom.js";

const problemsOf = (...names: string[]): string[] => sheetNameProblems(names);

describe("sheetNameProblems", () => {
  it("accepts the names Excel allows", () => {
    assert.deepEqual(problemsOf("Sheet1", "Q1 Q2", "Revenue 2024", "a".repeat(SHEET_NAME_MAX_LENGTH), "It's", "売上", "Data.v2", "#1"), []);
  });

  it("names the rule each name breaks", () => {
    assert.deepEqual(problemsOf("Q1/Q2"), ['"Q1/Q2" holds /']);
    assert.deepEqual(problemsOf("A\\B?*"), ['"A\\\\B?*" holds \\ ? *']);
    assert.deepEqual(problemsOf("Revenue: 2024 [draft]"), ['"Revenue: 2024 [draft]" holds : [ ]']);
    assert.deepEqual(problemsOf("a".repeat(SHEET_NAME_MAX_LENGTH + 1)), [
      `"${"a".repeat(SHEET_NAME_MAX_LENGTH + 1)}" is longer than ${SHEET_NAME_MAX_LENGTH} characters`,
    ]);
    assert.deepEqual(problemsOf("'Notes"), [`"'Notes" begins or ends with an apostrophe`]);
    assert.deepEqual(problemsOf("Notes'"), [`"Notes'" begins or ends with an apostrophe`]);
    assert.deepEqual(problemsOf(""), ['"" is blank']);
    assert.deepEqual(problemsOf("  "), ['"  " is blank']);
    assert.deepEqual(problemsOf("history"), ['"history" is a name Excel keeps for itself']);
  });

  it("names a name repeated in another case after its first spelling", () => {
    assert.deepEqual(problemsOf("Data", "data", "Out", "DATA"), ['"data" differs from "Data" only in case', '"DATA" differs from "Data" only in case']);
    assert.deepEqual(problemsOf("Data", "Data"), ['"Data" differs from "Data" only in case']);
  });
});

describe("sheetNameNote", () => {
  it("is nothing when every name is allowed, and one sentence otherwise", () => {
    assert.equal(sheetNameNote([]), "");
    assert.match(sheetNameNote(['"Q1/Q2" holds /']), /^ Excel does not allow these sheet names, .*: "Q1\/Q2" holds \/\.$/);
  });
});

describe("the reply", () => {
  const context: ToolContext = {};
  const created = async (names: string[]): Promise<string> =>
    (await executeSpreadsheet(context, { title: "t", sheets: names.map((name) => ({ name, data: [[{ v: 1 }]] })) })).message;

  it("tells the agent about a sheet name Excel does not allow", async () => {
    assert.match(await created(["Q1/Q2", "Sales"]), /Excel does not allow these sheet names.*"Q1\/Q2" holds \//);
    assert.match(await created(["Data", "data"]), /"data" differs from "Data" only in case/);
  });

  it("says nothing about names Excel allows", async () => {
    assert.doesNotMatch(await created(["Sales", "Costs"]), /sheet names/);
  });
});

const baseSeed = Number(process.env.SHEET_NAME_SEED ?? Date.now() % 1_000_000);
const PIECES = ["a", "b", "1", " ", "-", "'", ".", "売", "#", "(", ")", "&"];
const NAMES = 400;
const LONGEST_NAME = SHEET_NAME_MAX_LENGTH + 4;
/** How often a generated character is one Excel forbids, so most names test the other rules. */
const FORBIDDEN_SHARE = 0.03;

/** Whether the xlsx library adds a sheet named `name` to a new workbook. */
function xlsxAccepts(name: string): boolean {
  try {
    XLSX.utils.book_append_sheet(XLSX.utils.book_new(), XLSX.utils.aoa_to_sheet([[1]]), name);
    return true;
  } catch {
    return false;
  }
}

describe(`the rules agree with the xlsx library the View downloads with (seed ${baseSeed})`, () => {
  it("for generated names", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: NAMES }).forEach(() => {
      const piece = (): string => pick(random, random() < FORBIDDEN_SHARE ? SHEET_NAME_FORBIDDEN : PIECES);
      const name = Array.from({ length: 1 + Math.floor(random() * LONGEST_NAME) }, piece).join("");
      const problems = problemsOf(name);
      const ownRule = problems.some((problem) => / holds | is longer than | apostrophe/.test(problem));
      if (problems.length === 0) assert.equal(xlsxAccepts(name), true, `seed ${baseSeed}: ${JSON.stringify(name)}`);
      if (ownRule) assert.equal(xlsxAccepts(name), false, `seed ${baseSeed}: ${JSON.stringify(name)}`);
    });
  });
});
