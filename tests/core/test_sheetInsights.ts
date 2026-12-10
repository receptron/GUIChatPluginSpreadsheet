// The insights of a sheet's table: against pandas, scipy and statsmodels (fixtures/insights-reference.json,
// from tests/tools/generate_insights_reference.py); the columns left out; the reply text; and over
// generated sheets, a planted relationship found and noise held under the adjusted cut. The generated
// run prints its seed; rerun one with SHEET_INSIGHTS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sheetInsights, type SheetInsights, type SheetInsightsResult } from "../../src/core/sheetInsights.js";
import { insightsNote } from "../../src/core/insightsNote.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { calculatedWorkbook, type Workbook } from "../../src/core/workbookCells.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import type { SpreadsheetArgs, StorableCell } from "../../src/core/types.js";
import { referenceCases } from "../engine/referenceFixture.js";
import { seededRandom, type Random } from "../engine/seededRandom.js";

type Value = number | string | null;

const RELATIVE_TOLERANCE = 1e-9;

const cells = (rows: Value[][]): StorableCell[][] => rows.map((row) => row.map((value) => (value === null ? null : { v: value })));

const workbookOf = (rows: Value[][]): Workbook => calculatedWorkbook([{ name: "S", data: cells(rows) }], NO_CUSTOM_FUNCTIONS);

function insightsOf(rows: Value[][]): SheetInsights {
  const result = sheetInsights(workbookOf(rows), 0);
  assert.ok(!("missing" in result), JSON.stringify(result));
  return result;
}

const near = (actual: number, expected: number, what: string): void =>
  assert.ok(Math.abs(actual - expected) <= RELATIVE_TOLERANCE * Math.abs(expected), `${what}: ${actual} vs ${expected}`);

interface ReferenceCase {
  rows: Value[][];
  tests: number;
  correlations: Record<string, number | string>[];
  trends: Record<string, number | string>[];
  groups: (Record<string, number | string> & { means: { level: string; mean: number; n: number }[] })[];
}

const isReferenceCase = (value: unknown): value is ReferenceCase =>
  typeof value === "object" && value !== null && ["rows", "correlations", "trends", "groups"].every((key) => Array.isArray(Reflect.get(value, key)));

/** Each named statistic of `actual` near the reference's. */
function sameStatistics(actual: object, expected: Record<string, unknown>, keys: string[], what: string): void {
  keys.forEach((key) => {
    const [got, wanted] = [Reflect.get(actual, key), expected[key]];
    if (typeof got !== "number" || typeof wanted !== "number") assert.fail(`${what} ${key}: ${String(got)} vs ${String(wanted)}`);
    near(got, wanted, `${what} ${key}`);
  });
}

describe("sheetInsights against pandas, scipy and statsmodels", () => {
  referenceCases("insights-reference.json", isReferenceCase).forEach((reference, caseIndex) =>
    it(`case ${caseIndex}: ${reference.tests} tests over ${reference.rows.length - 1} rows`, () => {
      const insights = insightsOf(reference.rows);
      const header = reference.rows[0] ?? [];
      const nameOf = (col: number): Value => header[col] ?? null;
      assert.equal(insights.tests, reference.tests);
      reference.correlations.forEach((expected) => {
        const found = insights.correlations.find((each) => nameOf(each.first) === expected["first"] && nameOf(each.second) === expected["second"]);
        assert.ok(found, `case ${caseIndex}: ${String(expected["first"])} and ${String(expected["second"])}`);
        sameStatistics(found, expected, ["n", "r", "p", "rho", "rhoP", "adjusted"], `case ${caseIndex} correlation`);
      });
      reference.trends.forEach((expected) => {
        const found = insights.trends.find((each) => nameOf(each.col) === expected["col"]);
        assert.ok(found, `case ${caseIndex}: trend of ${String(expected["col"])}`);
        sameStatistics(found, expected, ["n", "slopePerDay", "p", "rSquared", "adjusted"], `case ${caseIndex} trend`);
      });
      reference.groups.forEach((expected) => {
        const found = insights.groups.find((each) => nameOf(each.col) === expected["col"]);
        assert.ok(found, `case ${caseIndex}: groups of ${String(expected["col"])}`);
        sameStatistics(found, expected, ["n", "f", "p", "adjusted"], `case ${caseIndex} groups`);
        assert.deepEqual(
          found.means.map(({ level, n }) => ({ level, n })),
          expected.means.map(({ level, n }) => ({ level, n })),
        );
        found.means.forEach((mean, index) => near(mean.mean, expected.means[index]?.mean ?? Number.NaN, `case ${caseIndex} mean ${mean.level}`));
      });
    }),
  );
});

const EXAMPLE: Value[][] = referenceCases("insights-reference.json", isReferenceCase)[0]?.rows ?? [];

describe("insightsNote", () => {
  it("writes the issue's example: the correlations, no clear trend in sales, and the regions' means", () => {
    const workbook = workbookOf(EXAMPLE);
    const note = insightsNote(workbook, [sheetInsights(workbook, 0)], []);
    assert.match(note, /- Sheet "S": 9 tests, adjusted together\./);
    assert.match(
      note,
      /Correlations, largest first: "visits" and "sales": r 0\.995 \(Spearman 0\.993, p 1\.30e-10\), p 1\.86e-11, adjusted 1\.67e-10, n 12, significant; "ads" and "sales": r 0\.965/,
    );
    assert.match(note, /"sales": no clear trend \(slope 0\.619 per day, r² 0\.145, p 0\.222, adjusted 0\.445, n 12\)/);
    assert.match(note, /"sales" by "region": means East 170, West 178, North 108; F 7\.88, p 0\.0105, adjusted 0\.0527, n 12, not significant/);
  });

  it("leaves out and names constant columns, id columns and derived pairs, and counts what had too few rows", () => {
    const rows: Value[][] = [
      ["id", "k", "x", "twice", "sparse"],
      ...Array.from({ length: 6 }, (_, k): Value[] => [`r${k}`, 7, k * k, `=C${k + 2}*2`, k < 2 ? k : null]),
    ];
    const insights = insightsOf(rows);
    assert.deepEqual(insights.constant, [1]);
    assert.deepEqual(insights.idColumns, [0]);
    assert.deepEqual(insights.derived, [[2, 3]]);
    assert.equal(insights.untested, 2, "sparse has two rows with each other column");
    const note = insightsNote(workbookOf(rows), [insights], []);
    assert.match(
      note,
      /Left out: columns holding one value: "k"; pairs where one column's formulas read the other: "x" and "twice"; text columns with a different value on every row: "id"; 2 tests with fewer than 3 rows in common or nothing varying\./,
    );
  });

  it("reports levels each holding one value as an infinite F with p 0, as scipy's f_oneway", () => {
    const separated = insightsOf([
      ["group", "value"],
      ["A", 1],
      ["A", 1],
      ["B", 2],
      ["B", 2],
    ]);
    assert.deepEqual(
      separated.groups.map(({ f, p, adjusted, n }) => ({ f, p, adjusted, n })),
      [{ f: Number.POSITIVE_INFINITY, p: 0, adjusted: 0, n: 4 }],
    );
    const workbook = workbookOf([
      ["group", "value"],
      ["A", 1],
      ["A", 1],
      ["B", 2],
      ["B", 2],
    ]);
    assert.match(insightsNote(workbook, [separated], []), /means A 1, B 2; F infinite \(no spread within each level\), p 0, adjusted 0, n 4, significant/);
    const mixed = insightsOf([
      ["group", "value", "w"],
      ["A", 1, 5],
      ["B", 2, 5],
      ["A", 3, 5],
      ["C", 2, 6],
    ]);
    const fOf = (col: number): number | undefined => mixed.groups.find((each) => each.col === col)?.f;
    assert.ok(Number.isFinite(fOf(1)), "value varies within A");
    assert.equal(fOf(2), Number.POSITIVE_INFINITY, "w holds one value in each level, not the same in all");
  });

  it("finds a column derived through another column, also through one past the columns tested", () => {
    const filler = Array.from({ length: 18 }, (_, k) => `c${k}`);
    const wide: Value[][] = [
      ["a", "b", ...filler, "u"],
      ...Array.from({ length: 4 }, (_, k): Value[] => [`=U${k + 2}+1`, k * k, ...filler.map(() => "x"), `=B${k + 2}*2`]),
    ];
    assert.deepEqual(insightsOf(wide).derived, [[0, 1]]);
    assert.equal(insightsOf(wide).moreColumns, 1);
  });

  it("does not call a column derived for reading only another column's header", () => {
    const rows: Value[][] = [["x", "y"], ...[2, 4, 7, 9].map((y, k): Value[] => [`=LEN(B$1)+ROW()+${k * k}`, y])];
    const insights = insightsOf(rows);
    assert.deepEqual(insights.derived, []);
    assert.equal(insights.correlations.length, 1);
  });

  it("finds a column derived through another column", () => {
    const rows: Value[][] = [["x", "y", "z"], ...Array.from({ length: 5 }, (_, k): Value[] => [k, `=A${k + 2}+1`, `=B${k + 2}*3`])];
    assert.deepEqual(insightsOf(rows).derived, [
      [0, 1],
      [0, 2],
      [1, 2],
    ]);
  });

  it("says when a sheet is empty or has no header row, and names sheets that are not there", () => {
    const workbook = calculatedWorkbook(
      [
        { name: "Empty", data: [[]] },
        {
          name: "Bare",
          data: cells([
            [1, 2],
            [3, 4],
          ]),
        },
      ],
      NO_CUSTOM_FUNCTIONS,
    );
    const results: SheetInsightsResult[] = [sheetInsights(workbook, 0), sheetInsights(workbook, 1)];
    const note = insightsNote(workbook, results, ["Nope"]);
    assert.match(
      note,
      /- Sheet "Empty": nothing in it\.\n- Sheet "Bare": no header row naming its columns, so its table cannot be read\.\n- No sheet is named "Nope"\./,
    );
    assert.equal(insightsNote(workbook, [], []), "");
    const many = Array.from({ length: 7 }, (_, k) => `N${k + 1}`);
    assert.equal(insightsNote(workbook, [], many), '\nInsights:\n- No sheet is named "N1", "N2", "N3", "N4", "N5", and 2 more.');
    assert.equal(insightsNote(workbook, [], ["Nope"]), '\nInsights:\n- No sheet is named "Nope".');
  });

  it("says when a table has nothing to test", () => {
    const workbook = workbookOf([
      ["name", "n"],
      ["a", 1],
      ["b", 1],
    ]);
    assert.match(
      insightsNote(workbook, [sheetInsights(workbook, 0)], []),
      /- Sheet "S": nothing to test\.\n  - Left out: columns holding one value: "n"; text columns with a different value on every row: "name"\.$/,
    );
  });

  it("lists five correlations and counts the rest", () => {
    const random = seededRandom(1);
    const rows: Value[][] = [["a", "b", "c", "d", "e"], ...Array.from({ length: 10 }, () => Array.from({ length: 5 }, () => Math.round(random() * 100)))];
    const workbook = workbookOf(rows);
    assert.match(insightsNote(workbook, [sheetInsights(workbook, 0)], []), /; and 5 more\./);
  });
});

const reply = async (insights: unknown): Promise<string> => {
  const args: SpreadsheetArgs = { title: "t", sheets: [{ name: "S", data: cells(EXAMPLE) }] };
  Object.assign(args, { insights });
  return (await executeSpreadsheet({}, args)).message;
};

describe("the insights request", () => {
  it("gives the insights for true and for named sheets, and nothing without it", async () => {
    assert.match(await reply(true), /\nInsights \(.*\n- Sheet "S": 9 tests/);
    assert.match(await reply(["S", "Nope"]), /No sheet is named "Nope"\./);
    assert.doesNotMatch(await reply(undefined), /\nInsights/);
    assert.doesNotMatch(await reply(false), /\nInsights/);
    assert.match(await reply("S"), /insights must be true, or a list of sheet names such as \["Sales"\], not the text "S"\./);
  });
});

const SEED = Number(process.env["SHEET_INSIGHTS_SEED"] ?? Date.now() % 1_000_000);
const SHEETS = 100;
const ROWS = 25;
/** Holm holds the chance of any false finding on a sheet to 5%; far more noise sheets than this flagged is a fault. */
const MOST_NOISY_SHEETS = 20;

const gaussian = (random: Random): number => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

function generatedSheet(random: Random, planted: boolean): Value[][] {
  const levels = ["East", "West", "North"];
  const body = Array.from({ length: ROWS }, (_, k): Value[] => {
    const base = gaussian(random);
    const related = planted ? 2 * base + 0.3 * gaussian(random) : gaussian(random);
    return [levels[k % levels.length] ?? "East", base, related, gaussian(random), gaussian(random)];
  });
  return [["region", "x", "y", "u", "v"], ...body];
}

describe(`sheetInsights over generated sheets (seed ${SEED})`, () => {
  it(`finds a planted relationship in each of ${SHEETS} sheets, and holds noise sheets under the adjusted cut`, () => {
    console.log(`SHEET_INSIGHTS_SEED=${SEED}`);
    const random = seededRandom(SEED);
    const noisy = Array.from({ length: SHEETS }, (_, k) => k).filter((sheetIndex) => {
      const planted = insightsOf(generatedSheet(random, true)).correlations.find((each) => each.first === 1 && each.second === 2);
      assert.ok(planted !== undefined && planted.adjusted < 0.05, `sheet ${sheetIndex} (seed ${SEED}): ${JSON.stringify(planted)}`);
      const noise = insightsOf(generatedSheet(random, false));
      return [...noise.correlations, ...noise.groups].some((each) => each.adjusted < 0.05);
    });
    console.log(`noise sheets with a finding: ${noisy.length} of ${SHEETS}`);
    assert.ok(noisy.length <= MOST_NOISY_SHEETS, `seed ${SEED}: ${noisy.length} noise sheets flagged`);
  });
});
