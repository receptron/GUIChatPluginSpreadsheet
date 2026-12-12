import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readConditionalFormats, type ConditionalFormat, type RuleStyle } from "../../src/core/conditionalFormat.js";
import { cellsOf, conditionalLooks, extentOf, type RuleLook } from "../../src/core/conditionalLooks.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const formatsOf = (raw: unknown[], rows = 10): ConditionalFormat[] => {
  const { formats, problems } = readConditionalFormats(raw, rows);
  assert.deepEqual(problems, []);
  return formats;
};
const never = (): boolean => false;
const lookAt = (looks: ReadonlyMap<string, RuleLook>, row: number, col: number) => looks.get(`${row},${col}`);

describe("conditionalLooks — Excel's priority order", () => {
  const values = [[1], [5], [9]];

  it("draws every rule that holds, the higher rule's fill winning and the lower's other parts kept", () => {
    const formats = formatsOf([
      { range: "A1:A3", type: "cellValue", operator: ">", value: 4, style: { fill: "#ff0000" } },
      { range: "A1:A3", type: "cellValue", operator: ">", value: 0, style: { fill: "#00ff00", bold: true } },
    ]);
    const holds = (rule: number, row: number): boolean => (values[row]?.[0] ?? 0) > (rule === 0 ? 4 : 0);
    const looks = conditionalLooks(formats, { values, holds });
    assert.deepEqual(lookAt(looks, 0, 0), { style: { fill: "#00ff00", bold: true } });
    assert.deepEqual(lookAt(looks, 1, 0), { style: { fill: "#ff0000", bold: true } });
  });

  it("keeps every lower rule off a cell where a stopIfTrue rule holds, and only there", () => {
    const formats = formatsOf([
      { range: "A1:A3", type: "cellValue", operator: ">", value: 4, style: { italic: true }, stopIfTrue: true },
      { range: "A1:A3", type: "dataBar" },
      { range: "A1:A3", type: "colorScale", colors: ["#000000", "#ffffff"] },
    ]);
    const holds = (rule: number, row: number): boolean => rule === 0 && (values[row]?.[0] ?? 0) > 4;
    const looks = conditionalLooks(formats, { values, holds });
    assert.deepEqual(lookAt(looks, 1, 0), { style: { italic: true } });
    assert.deepEqual(lookAt(looks, 2, 0), { style: { italic: true } });
    assert.deepEqual(lookAt(looks, 0, 0), { style: { fill: "#000000" }, bar: { share: 0, color: "#638ec6" } });
  });

  it("lets a stopIfTrue rule that does not hold stop nothing, and one lower in the list stop nothing above it", () => {
    const formats = formatsOf([
      { range: "A1:A3", type: "top", rank: 1, style: { fill: "red" } },
      { range: "A1:A3", type: "bottom", rank: 1, style: { bold: true }, stopIfTrue: true },
      { range: "A1:A3", type: "aboveAverage", style: { italic: true } },
    ]);
    const looks = conditionalLooks(formats, { values, holds: never });
    assert.deepEqual(lookAt(looks, 2, 0), { style: { fill: "red", italic: true } });
    assert.deepEqual(lookAt(looks, 0, 0), { style: { bold: true } });
    assert.equal(lookAt(looks, 1, 0), undefined);
  });
});

describe("conditionalLooks — blanks, errors and text", () => {
  const values: unknown[][] = [[4, "", "apple", { code: "#DIV/0!" }, true, "APPLE", 4]];

  it("leaves blanks, errors, text and TRUE out of the numeric rules and scales", () => {
    const formats = formatsOf([
      { range: "A1:G1", type: "colorScale", colors: ["#000000", "#ffffff"] },
      { range: "A1:G1", type: "dataBar" },
      { range: "A1:G1", type: "aboveAverage", style: { bold: true } },
      { range: "A1:G1", type: "top", rank: 1, style: { italic: true } },
    ]);
    const looks = conditionalLooks(formats, { values, holds: never });
    assert.deepEqual([...looks.keys()], ["0,0", "0,6"]);
  });

  it("compares duplicates without case and skips blanks and errors", () => {
    const looks = conditionalLooks(formatsOf([{ range: "A1:G1", type: "duplicate", style: { fill: "yellow" } }]), { values, holds: never });
    assert.deepEqual([...looks.keys()], ["0,0", "0,2", "0,5", "0,6"]);
    const unique = conditionalLooks(formatsOf([{ range: "A1:G1", type: "unique", style: { fill: "yellow" } }]), { values, holds: never });
    assert.deepEqual([...unique.keys()], ["0,4"]);
  });

  it("draws no scale whose stops, once valued, run high to low", () => {
    const formats = formatsOf([
      { range: "A1:G1", type: "colorScale", colors: ["#000000", "#ffffff"], stops: [{ type: "number", value: 100 }, { type: "max" }] },
    ]);
    assert.equal(conditionalLooks(formats, { values, holds: never }).size, 0);
  });

  it("draws no scale or bar over a range without a number", () => {
    const formats = formatsOf([
      { range: "B1:D1", type: "colorScale" },
      { range: "B1:D1", type: "dataBar" },
    ]);
    assert.equal(conditionalLooks(formats, { values, holds: never }).size, 0);
  });

  it("asks the formula answers only for the cells of the range the sheet has", () => {
    const asked: string[] = [];
    const holds = (rule: number, row: number, col: number): boolean => {
      asked.push(`${rule}:${row},${col}`);
      return true;
    };
    conditionalLooks(formatsOf([{ range: "F1:Z9", type: "formula", formula: "=TRUE", style: { bold: true } }]), { values, holds });
    assert.deepEqual(asked, ["0:0,5", "0:0,6"]);
  });
});

describe("cellsOf and extentOf", () => {
  it("clip to the widest row, and give nothing past the sheet", () => {
    const extent = extentOf([[1], [1, 2, 3], []]);
    assert.deepEqual(extent, { rows: 3, cols: 3 });
    assert.equal(cellsOf({ top: 0, left: 0, bottom: 99, right: 99 }, extent).length, 9);
    assert.deepEqual(cellsOf({ top: 5, left: 0, bottom: 9, right: 1 }, extent), []);
    assert.deepEqual(cellsOf({ top: 0, left: 0, bottom: 0, right: 0 }, extentOf([])), []);
  });
});

const seed = Number(process.env["CONDITIONAL_LOOKS_SEED"] ?? Date.now() % 1_000_000);
const CASES = 300;
const STYLES: RuleStyle[] = [{ fill: "red" }, { fill: "#00ff00", bold: true }, { color: "blue" }, { italic: true }, { bold: false, color: "#123456" }];
const CELL_VALUES: unknown[] = [0, 1, 2, 2, 5, -3, "", "a", "A", true, { code: "#N/A" }];

function randomRule(random: Random, rows: number, cols: number): Record<string, unknown> {
  const top = Math.floor(random() * rows);
  const left = Math.floor(random() * cols);
  const range = `${String.fromCharCode(65 + left)}${top + 1}:${String.fromCharCode(65 + left + Math.floor(random() * (cols - left)))}${top + 1 + Math.floor(random() * (rows - top))}`;
  const type = pick(random, ["formula", "top", "bottom", "aboveAverage", "belowAverage", "duplicate", "unique", "colorScale", "dataBar"]);
  return { range, type, formula: "=1", rank: 1 + Math.floor(random() * 3), style: pick(random, STYLES), stopIfTrue: random() < 0.3 };
}

/** The reference: rule by rule for each cell on its own, the first rule to set a part keeping it. */
function referenceLook(
  formats: ConditionalFormat[],
  single: (rule: number, row: number, col: number) => RuleLook | null,
  row: number,
  col: number,
): RuleLook | null {
  const holding: { look: RuleLook; stop: boolean }[] = [];
  formats.every((format, index) => {
    const inArea = row >= format.area.top && row <= format.area.bottom && col >= format.area.left && col <= format.area.right;
    const look = inArea ? single(index, row, col) : null;
    if (look !== null) holding.push({ look, stop: format.stopIfTrue });
    return look === null || !format.stopIfTrue;
  });
  if (holding.length === 0) return null;
  const style = holding.reduceRight<RuleStyle>((merged, { look }) => Object.assign(merged, look.style), {});
  const bar = holding.find(({ look }) => look.bar !== undefined)?.look.bar;
  return bar === undefined ? { style } : { style, bar };
}

describe(`generated rule lists: the whole-sheet pass agrees with each rule decided alone (seed ${seed})`, () => {
  it("for overlapping highlight, range, scale and bar rules with stopIfTrue", () => {
    const random = seededRandom(seed);
    Array.from({ length: CASES }).forEach(() => {
      const [rows, cols] = [1 + Math.floor(random() * 4), 1 + Math.floor(random() * 4)];
      const values = Array.from({ length: rows }, () => Array.from({ length: cols }, () => pick(random, CELL_VALUES)));
      const answers = new Map<string, boolean>();
      const holds = (rule: number, row: number, col: number): boolean => {
        const key = `${rule}:${row},${col}`;
        if (!answers.has(key)) answers.set(key, random() < 0.5);
        return answers.get(key) ?? false;
      };
      const formats = formatsOf(
        Array.from({ length: 1 + Math.floor(random() * 5) }, () => randomRule(random, rows, cols)),
        rows,
      );
      const looks = conditionalLooks(formats, { values, holds });
      const single = (rule: number, row: number, col: number): RuleLook | null => {
        const format = formats[rule];
        return format === undefined
          ? null
          : (conditionalLooks([{ ...format, stopIfTrue: false }], { values, holds: (_, r, c) => holds(rule, r, c) }).get(`${row},${col}`) ?? null);
      };
      values.forEach((rowValues, row) =>
        rowValues.forEach((_, col) => {
          const expected = referenceLook(formats, single, row, col);
          assert.deepEqual(
            looks.get(`${row},${col}`) ?? null,
            expected,
            `seed ${seed}: ${JSON.stringify(formats.map((f) => [f.type, f.range, f.stopIfTrue]))} at ${row},${col}`,
          );
        }),
      );
    });
  });
});
