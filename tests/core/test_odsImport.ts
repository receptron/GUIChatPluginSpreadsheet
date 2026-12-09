import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkedOdsTables, odsNote } from "../../src/core/odsImport.js";
import { MAX_ODS_STORED_CELLS } from "../../src/core/odsContent.js";

describe("odsNote: what the reply adds for an .ods file", () => {
  it("counts formulas kept as saved values, in the singular and plural, and always speaks of number formats", () => {
    assert.match(odsNote(0), /^ From an \.ods file, number formats are kept/);
    assert.match(odsNote(1), /^ 1 formula could not be read as Excel formulas/);
    assert.match(odsNote(3), /^ 3 formulas could not be read as Excel formulas .* hold the values saved in the file/);
  });
});

const repeatedCells = (rows: number, cols: number): string =>
  `<table:table table:name="S"><table:table-row table:number-rows-repeated="${rows}"><table:table-cell table:number-columns-repeated="${cols}"><text:p>x</text:p></table:table-cell></table:table-row></table:table>`;
const parts = (content: string) => ({ parts: ["content.xml"], partText: (part: string) => (part === "content.xml" ? content : "") });

describe("checkedOdsTables: an .ods refused before its repeats make too many cells", () => {
  it("reads tables whose repeats stay within the limit, and none from a package without content.xml", () => {
    assert.equal(checkedOdsTables(parts(repeatedCells(1000, MAX_ODS_STORED_CELLS / 1000))).length, 1);
    assert.deepEqual(checkedOdsTables({ parts: [], partText: () => "" }), []);
  });

  it("refuses repeats past the limit, across tables too, naming the count", () => {
    assert.throws(
      () => checkedOdsTables(parts(repeatedCells(2147483647, 2147483647))),
      /repeated cells come to \d+(e\+\d+)? cells; opening an \.ods reads at most 1000000/,
    );
    [`9007199254740992`, "1e9", "Infinity"].forEach((rows) =>
      assert.throws(
        () => checkedOdsTables(parts(repeatedCells(1, 1).replace('number-rows-repeated="1"', `number-rows-repeated="${rows}"`))),
        /repeated cells come to/,
      ),
    );
    const halfAndOne = repeatedCells(1, MAX_ODS_STORED_CELLS / 2 + 1);
    assert.throws(() => checkedOdsTables(parts(halfAndOne + halfAndOne)), /come to 1000002 cells/);
  });
});
