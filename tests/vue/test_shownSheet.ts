// The worksheet the card draws: a number cell shows in General's display form (#600), everything
// else as SheetJS writes it, and the stored value keeps every digit. Rerun with SHOWN_SHEET_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { shownWorksheet } from "../../src/vue/shownSheet.ts";
import { generalDisplayText } from "../../src/engine/generalDisplayText.ts";
import { seededRandom } from "../engine/seededRandom.ts";

const SEED = Number(process.env["SHOWN_SHEET_SEED"] ?? Date.now() % 1_000_000);
const ROUNDS = 2000;
const MAX_EXPONENT = 30;
const MAX_DIGITS = 17;

const shownText = (value: unknown): string => {
  const cell = shownWorksheet([[value]])["A1"];
  return cell ? XLSX.utils.format_cell(cell) : "";
};

describe("shownWorksheet, numbers", () => {
  it("writes the issue's numbers as a standard-width Excel column shows them", () => {
    assert.equal(shownText(1 / 3), "0.333333333");
    assert.equal(shownText(0.1 + 0.2), "0.3");
    assert.equal(shownText(123456789012), "1.23457E+11");
    assert.equal(shownText((2 / 3) * 1e10), "6666666667");
    assert.equal(shownText(1e-8), "0.00000001");
  });

  it("rounds an 11-digit number's fraction, where SheetJS's own General cuts it off", () => {
    assert.equal(XLSX.SSF.format("General", 17269802093.5), "17269802093");
    assert.equal(shownText(17269802093.5), "17269802094");
    assert.equal(shownText(-40675067901.611), "-40675067902");
  });

  it("switches to scientific form past 11 characters", () => {
    assert.equal(shownText(99999999999), "99999999999");
    assert.equal(shownText(100000000000), "1E+11");
    assert.equal(shownText(-100000000000), "-1E+11");
    assert.equal(shownText(1e21), "1E+21");
    assert.equal(shownText(1e-10), "1E-10");
  });

  it("writes integers, 0 and -0 plainly", () => {
    assert.equal(shownText(42), "42");
    assert.equal(shownText(-7), "-7");
    assert.equal(shownText(0), "0");
    assert.equal(shownText(-0), "0");
  });

  it("keeps every digit in the stored value", () => {
    const sheet = shownWorksheet([[0.1 + 0.2, 1 / 3]]);
    assert.equal(sheet["A1"]?.v, 0.30000000000000004);
    assert.equal(sheet["B1"]?.v, 1 / 3);
  });

  it(`writes every generated number as generalDisplayText does (seed ${SEED})`, () => {
    const random = seededRandom(SEED);
    Array.from({ length: ROUNDS }).forEach(() => {
      const digits = 1 + Math.floor(random() * MAX_DIGITS);
      const exponent = Math.floor(random() * 2 * MAX_EXPONENT) - MAX_EXPONENT;
      const sign = random() < 0.5 ? -1 : 1;
      const number = sign * (Math.round(random() * 10 ** digits) / 10 ** digits) * 10 ** exponent;
      assert.equal(shownText(number), generalDisplayText(number), String(number));
    });
  });
});

describe("shownWorksheet, other cells", () => {
  it("leaves text, logical values and blanks as SheetJS writes them", () => {
    assert.equal(shownText("0.30000000000000004"), "0.30000000000000004");
    assert.equal(shownText("$1,234.50"), "$1,234.50");
    assert.equal(shownText(true), "TRUE");
    assert.equal(shownText(""), "");
    assert.equal(shownText(null), "");
  });

  it("leaves a value that is not finite to SheetJS, which makes it an error cell", () => {
    [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY].forEach((value) => {
      const cell = shownWorksheet([[value]])["A1"];
      assert.equal(cell?.t, "e");
      assert.equal(cell?.w, undefined);
    });
  });

  it("answers an empty sheet", () => {
    assert.equal(shownWorksheet([])["A1"], undefined);
  });
});
