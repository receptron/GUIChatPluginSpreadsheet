import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { listedFew, listedFewShown, sheetSentences } from "../../src/core/listedFew.js";
import { xlsxImportNote } from "../../src/core/xlsxImportNote.js";
import type { ImportedSheetReport, WorkbookImportReport } from "../../src/core/xlsxWorkbook.js";
import { ERROR_SAMPLES } from "../../src/core/calculationErrors.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { forTrials, pick, type Random } from "../engine/seededRandom.js";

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
  it("says what the caller gives of the rest", () =>
    assert.equal(
      listedFew(items(3), " ", 1, (count) => ` +${count}`),
      "p1 +2",
    ));
});

describe("listedFewShown", () => {
  it("shows only the listed items", () => {
    const shownItems: string[] = [];
    const show = (item: string): string => {
      shownItems.push(item);
      return item.toUpperCase();
    };
    assert.equal(
      listedFewShown(items(5), show, ", ", 2, (count) => ` +${count}`),
      "P1, P2 +3",
    );
    assert.deepEqual(shownItems, ["p1", "p2"]);
  });
  it("shows items of any type", () =>
    assert.equal(
      listedFewShown(
        [1, 2, 3],
        (item) => String(item * 2),
        " ",
        3,
        () => "!",
      ),
      "2 4 6",
    ));
});

// Generated lists: listedFew is the listed items joined, then the count of the rest, and
// listedFewShown is listedFew of what show makes of each item.
const LIST_SEED = 1428;
const LIST_TRIALS = 2000;
const LONGEST_LIST = 25;
const LIMITS = [0, 1, 3, ERROR_SAMPLES, LONGEST_LIST, -1, Number.POSITIVE_INFINITY];
const SEPARATORS = ["", ", ", "; "];
const randomItems = (random: Random): string[] => Array.from({ length: Math.floor(random() * LONGEST_LIST) }, () => pick(random, ["", "a", "\u{1F600}", "; "]));
const tally = (count: number): string => ` +${count}`;

describe(`listedFew over generated lists (seed ${LIST_SEED})`, () => {
  it("joins the listed items and counts the rest", () =>
    forTrials(LIST_SEED, LIST_TRIALS, (random) => {
      const [list, separator, limit] = [randomItems(random), pick(random, SEPARATORS), pick(random, LIMITS)];
      const expected = `${list.slice(0, limit).join(separator)}${list.length > limit ? tally(list.length - limit) : ""}`;
      assert.equal(listedFew(list, separator, limit, tally), expected, JSON.stringify({ list, separator, limit }));
      assert.equal(
        listedFewShown(list, (item) => `<${item}>`, separator, limit, tally),
        listedFew(
          list.map((item) => `<${item}>`),
          separator,
          limit,
          tally,
        ),
      );
    }));
});

describe("sheetSentences", () => {
  const more = (count: number): string => ` ${count} more.`;
  it("keeps every sentence up to the limit and skips sheets with nothing to say", () => {
    assert.equal(sheetSentences([], more), "");
    assert.equal(sheetSentences(["", " a.", ""], more), " a.");
    assert.equal(sheetSentences(items(ERROR_SAMPLES), more), items(ERROR_SAMPLES).join(""));
  });
  it("counts the sentences past the limit, not the empty ones", () => {
    const sentences = [...items(ERROR_SAMPLES + 2), "", ""];
    assert.equal(sheetSentences(sentences, more), `${items(ERROR_SAMPLES).join("")} 2 more.`);
  });
});

// A note must not grow with how many problems were written.
const FEW = ERROR_SAMPLES + 1;
const MANY = 500;
const DATA = [
  [{ v: "h" }, { v: 2 }],
  [{ v: 3 }, { v: 4 }],
];
const replyLength = async (sheets: unknown): Promise<number> => {
  const args: Record<string, unknown> = { sheets };
  return ((await executeSpreadsheet({}, { title: "T", ...args })).message ?? "").length;
};
const WORKBOOKS: [string, (count: number) => unknown][] = [
  ["refused merges", (count) => [{ name: "S", data: DATA, merges: Array.from({ length: count }, (_, index) => `bad${index}`) }]],
  ["sheet names Excel does not allow", (count) => Array.from({ length: count }, (_, index) => ({ name: `a/${index}`, data: DATA }))],
  ["sheets loaded from CSV", (count) => Array.from({ length: count }, (_, index) => ({ name: `c${index}`, csv: { text: "a,b\n1,2\n" } }))],
  ["sheets whose merges were refused", (count) => Array.from({ length: count }, (_, index) => ({ name: `m${index}`, data: DATA, merges: ["bad"] }))],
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

const importedSheet = (index: number): ImportedSheetReport => ({ name: `s${index}`, rows: 1, totalRows: 9, columns: 1, formulas: 0, hidden: false });
const openedLength = (count: number): number => {
  const report: WorkbookImportReport = {
    sheets: Array.from({ length: count }, (_, index) => importedSheet(index)),
    leftOut: [],
    keptAsValues: { external: 0, table: 0, name: 0 },
    definedNames: [],
    namesRead: [],
    date1904: false,
  };
  return xlsxImportNote("f.xlsx", report, []).length;
};

describe("the note about an opened workbook does not grow with its sheets", () => {
  it("lists a few sheets and cut sheets, and counts the rest", () => {
    const [few, many] = [openedLength(FEW * 2), openedLength(MANY)];
    assert.ok(many - few < String(MANY).length * 4, `${few} for ${FEW * 2}, ${many} for ${MANY}`);
  });
});
