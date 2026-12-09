// Whether a sheet's pivot tables may be changed: refused on a protected sheet unless "pivotTables" is allowed.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pivotChangeRefusal } from "../../src/core/pivotChangeRefusal.js";
import { readSheetProtection } from "../../src/core/sheetProtection.js";

const sheet = (protection?: unknown) => ({ name: "P", data: [[1]], ...(protection === undefined ? {} : { protection }) });

describe("pivotChangeRefusal", () => {
  it("lets an unprotected sheet, or a missing one, change its pivots", () => {
    [undefined, false, null].forEach((protection) => assert.equal(pivotChangeRefusal(sheet(protection)), null));
    assert.equal(pivotChangeRefusal(undefined), null);
  });

  it("lets a protected sheet that allows pivotTables change them", () => {
    assert.equal(pivotChangeRefusal(sheet({ allow: ["deleteRows", "pivotTables"] })), null);
  });

  it("refuses on a protected sheet that does not allow them, naming the sheet and the option", () => {
    [true, {}, { unlocked: ["A1"] }, { allow: ["insertRows"] }, { allow: "pivotTables" }, { allow: ["PivotTables"] }].forEach((protection) =>
      assert.equal(
        pivotChangeRefusal(sheet(protection)),
        'sheet "P" is protected and does not allow changing pivot tables ("pivotTables" in its protection\'s "allow")',
      ),
    );
  });

  it("reads pivotTables as an allowed action, and reports an unknown one", () => {
    assert.deepEqual(readSheetProtection({ allow: ["pivotTables"] }, 1).problems, []);
    assert.equal(readSheetProtection({ allow: ["pivots"] }, 1).problems.length, 1);
  });
});
