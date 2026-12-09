import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { odsDateSerial } from "../../src/core/odsDate.js";

describe("odsDateSerial: a date-value as a serial counted from 1899-12-30", () => {
  it("gives Excel's serial from 1900-03-01 on, and LibreOffice's before", () => {
    assert.equal(odsDateSerial("2024-03-10"), 45361);
    assert.equal(odsDateSerial("1900-03-01"), 61);
    assert.equal(odsDateSerial("1899-12-31"), 1);
    assert.equal(odsDateSerial("1899-12-30"), 0);
    assert.equal(odsDateSerial("1899-12-29"), -1);
    assert.equal(odsDateSerial("9999-12-31"), 2958465);
  });

  it("adds a time of day as a fraction", () => {
    assert.equal(odsDateSerial("2024-03-10T12:00:00"), 45361.5);
    assert.equal(odsDateSerial("2024-03-10T06:00"), 45361.25);
    assert.equal(odsDateSerial("2024-03-10T00:00:00.5"), 45361 + 0.5 / 86400);
  });

  it("answers null for text that is not a date, and for a day the month does not have", () => {
    ["", "2024", "2024-3-10", "2024-02-30", "2023-13-01", "yesterday", "2024-03-10T"].forEach((text) => assert.equal(odsDateSerial(text), null, text));
  });
});
