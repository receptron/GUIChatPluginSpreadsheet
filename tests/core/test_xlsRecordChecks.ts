import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  externalBookFits,
  formulaFits,
  formulaProblem,
  holds,
  labelFits,
  longStringEnd,
  longStringFits,
  nameFits,
  richLabelFits,
  shortStringFits,
} from "../../src/core/xlsRecordChecks.js";
import { u16 } from "./biffBooks.js";

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values);
const chars = (count: number): number[] => Array.from({ length: count }, () => 0x61);

describe("string checks: a string within its record", () => {
  it("measures a two-byte-length string by its flag, one or two bytes a character", () => {
    assert.equal(longStringEnd(bytes(...u16(2), 0, 0x61, 0x62), 0), 5);
    assert.equal(longStringEnd(bytes(...u16(2), 1, 0x61, 0, 0x62, 0), 0), 7);
    assert.equal(longStringEnd(bytes(...u16(0)), 0), 3);
    assert.equal(longStringEnd(bytes(5), 0), null);
  });

  it("accepts strings that end within the record and refuses ones past it", () => {
    assert.equal(longStringFits(2)(bytes(0, 0, ...u16(3), 0, ...chars(3))), null);
    assert.match(longStringFits(2)(bytes(0, 0, ...u16(4), 0, ...chars(3))) ?? "", /longer than its record/);
    assert.match(longStringFits(0)(bytes(...u16(2), 1, ...chars(3))) ?? "", /longer than its record/);
    assert.match(longStringFits(0)(bytes()) ?? "", /longer than its record/);
    assert.equal(shortStringFits(1)(bytes(9, 3, 0, ...chars(3))), null);
    assert.match(shortStringFits(1)(bytes(9, 3, 1, ...chars(3))) ?? "", /longer than its record/);
    assert.equal(shortStringFits(6)(bytes(0, 0, 0, 0, 0, 0)), "a string longer than its record");
  });

  it("reads a text cell's string after seven bytes when the record is seven long, else after six", () => {
    assert.equal(labelFits(bytes(0, 0, 0, 0, 0, 0, ...u16(1), 0, 0x61)), null);
    assert.match(labelFits(bytes(0, 0, 0, 0, 0, 0, ...u16(5), 0, 0x61)) ?? "", /longer/);
    assert.match(labelFits(bytes(0, 0, 0, 0, 0, 0, 0)) ?? "", /longer/);
    assert.equal(richLabelFits(bytes(0, 0, 0, 0, 0, 0, ...u16(2), 0, 0x61, 0x62, 0, 0)), null);
    assert.match(richLabelFits(bytes(0, 0, 0, 0, 0, 0, ...u16(9), 0, 0x61)) ?? "", /longer/);
    assert.match(richLabelFits(bytes(0, 0, 0)) ?? "", /longer/);
  });

  it("checks that a record holds its fixed fields", () => {
    assert.equal(holds(2)(bytes(0, 0)), null);
    assert.match(holds(2)(bytes(0)) ?? "", /shorter than its fields/);
  });
});

const NAME_HEADER = (nameLength: number, formulaLength: number): number[] => [0, 0, 0, nameLength, ...u16(formulaLength), 0, 0, 0, 0, 0, 0, 0, 0];

describe("nameFits: a defined name's name and formula", () => {
  it("accepts a name within the record, with or without a formula", () => {
    assert.equal(nameFits(bytes(...NAME_HEADER(2, 0), 0, ...chars(2))), null);
    assert.equal(nameFits(bytes(...NAME_HEADER(2, 3), 0, ...chars(2), 0x1e, 1, 0)), null);
  });

  it("refuses a short record, a name past its end, and a formula SheetJS would read past it", () => {
    assert.match(nameFits(bytes(0, 0, 0)) ?? "", /shorter than its fields/);
    assert.match(nameFits(bytes(...NAME_HEADER(9, 0), 0, ...chars(2))) ?? "", /longer than its record/);
    assert.match(nameFits(bytes(...NAME_HEADER(2, 6), 0, ...chars(2), 0x19, 0x04, ...u16(900), 0)) ?? "", /CHOOSE/);
    assert.match(nameFits(bytes(...NAME_HEADER(2, 5), 0, ...chars(2), 0x01, 0, 0, 0, 0)) ?? "", /shared formula/);
  });
});

describe("externalBookFits: an external workbook's path and sheet names", () => {
  it("accepts this workbook's and the add-ins' marks, and a path with sheet names within the record", () => {
    assert.equal(externalBookFits(bytes(...u16(1), ...u16(0x0401))), null);
    assert.equal(externalBookFits(bytes(...u16(0), ...u16(0x3a01))), null);
    assert.equal(externalBookFits(bytes(...u16(1), ...u16(3), 0, ...chars(3), ...u16(2), 0, ...chars(2))), null);
  });

  it("refuses a short record, a path past its end, and a sheet name past its end", () => {
    assert.match(externalBookFits(bytes(0, 0, 1)) ?? "", /shorter than its fields/);
    assert.match(externalBookFits(bytes(...u16(1), ...u16(9), 0, ...chars(3))) ?? "", /longer than its record/);
    assert.match(externalBookFits(bytes(...u16(1), ...u16(3), 0, ...chars(3), ...u16(9), 0, ...chars(2))) ?? "", /longer than its record/);
    assert.match(externalBookFits(bytes(...u16(1), ...u16(3), 0, ...chars(3), 7)) ?? "", /longer than its record/);
  });
});

describe("formula checks: the tokens and extra data SheetJS reads", () => {
  it("accepts a formula of plain tokens, and a shared-formula reference first in a cell formula only", () => {
    assert.equal(formulaProblem(bytes(0x1e, 1, 0), 0, 3, false), null);
    assert.equal(formulaProblem(bytes(0x01, 0, 0, 0, 0), 0, 5, true), null);
    assert.match(formulaProblem(bytes(0x01, 0, 0, 0, 0), 0, 5, false) ?? "", /shared formula/);
    assert.match(formulaProblem(bytes(0x1e, 1, 0, 0x01, 0, 0, 0, 0), 0, 8, true) ?? "", /shared formula/);
  });

  it("reads extra data only when the record holds more than the tokens", () => {
    const memArea = [0x26, 0, 0, 0, 0, 0, 0];
    assert.equal(formulaProblem(bytes(...memArea), 0, 7, false), null);
    assert.match(formulaProblem(bytes(...memArea, ...u16(9)), 0, 7, false) ?? "", /reference list/);
    assert.equal(formulaProblem(bytes(...memArea, ...u16(1), 0, 0, 0, 0, 0, 0, 0, 0), 0, 7, false), null);
  });

  it("finds a formula's length at its place, with 0xFFFF as no formula where SheetJS reads it so", () => {
    const cell = formulaFits(2, true, true);
    assert.equal(cell(bytes(0, 0, ...u16(3), 0x1e, 1, 0)), null);
    assert.equal(cell(bytes(0, 0, ...u16(0xffff), 0x19, 0x04)), null);
    assert.match(cell(bytes(0, 0, 3)) ?? "", /shorter than its fields/);
    assert.match(formulaFits(0, false, false)(bytes(...u16(0xffff), 0x19, 0x04, ...u16(500))) ?? "", /CHOOSE/);
  });
});
