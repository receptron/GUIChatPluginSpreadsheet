import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { listedFew } from "../../src/core/listedFew.js";
import { ERROR_SAMPLES } from "../../src/core/calculationErrors.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";

const items = (count: number): string[] => Array.from({ length: count }, (_, index) => `p${index + 1}`);

describe("listedFew", () => {
  it("lists every item up to the limit", () => {
    assert.equal(listedFew([], "; "), "");
    assert.equal(listedFew(["a"], "; "), "a");
    assert.equal(listedFew(items(ERROR_SAMPLES), ", "), items(ERROR_SAMPLES).join(", "));
  });
  it("counts the items past the limit", () => {
    assert.equal(listedFew(items(ERROR_SAMPLES + 1), "; "), `${items(ERROR_SAMPLES).join("; ")}, and 1 more`);
    assert.equal(listedFew(items(1_000), "; ", 2), "p1; p2, and 998 more");
  });
});

// A note must not grow with how many problems were written.
const FEW = ERROR_SAMPLES + 1;
const MANY = 500;
const DATA = [
  [{ v: "h" }, { v: 2 }],
  [{ v: 3 }, { v: 4 }],
];
const replyLength = async (sheets: unknown): Promise<number> => ((await executeSpreadsheet({}, { title: "T", sheets } as never)).message ?? "").length;
const WORKBOOKS: [string, (count: number) => unknown][] = [
  ["refused merges", (count) => [{ name: "S", data: DATA, merges: Array.from({ length: count }, (_, index) => `bad${index}`) }]],
  ["sheet names Excel does not allow", (count) => Array.from({ length: count }, (_, index) => ({ name: `a/${index}`, data: DATA }))],
  [
    "pivot fields missing from the header row",
    (count) => [
      {
        name: "S",
        data: DATA,
        pivots: [{ source: "A1:B2", at: "D1", rows: Array.from({ length: count }, (_, index) => `f${index}`), values: [{ field: "h", function: "sum" }] }],
      },
    ],
  ],
];

describe("a note lists a few problems and counts the rest", () => {
  WORKBOOKS.forEach(([label, workbook]) =>
    it(label, async () => {
      const [few, many] = [await replyLength(workbook(FEW)), await replyLength(workbook(MANY))];
      assert.ok(many - few < String(MANY).length * 2, `${few} for ${FEW}, ${many} for ${MANY}`);
    }),
  );
});
