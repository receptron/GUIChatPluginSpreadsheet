// The ways a date written as text can be written again for another date.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dateTextForms, writtenDate } from "../../src/vue/dateTextForm.ts";

// 2025-01-15, 2025-02-01, 2025-05-05 and 2025-12-19 as Excel serials.
const JAN_15 = 45672;
const FEB_1 = 45689;
const MAY_5 = 45782;
const DEC_19 = 46010;
// Far above what the search takes once pruned, far below what it took before.
const QUICK_MS = 2000;

const rewritten = (text: string, serial: number, other: number): string | undefined => {
  const [form] = dateTextForms([text], [serial]);
  return form && writtenDate(form, other);
};

describe("dateTextForms", () => {
  it("writes another date in the order, separators, padding and month name of the text", () => {
    assert.equal(rewritten("1/15/2025", JAN_15, FEB_1), "2/1/2025");
    assert.equal(rewritten("01/15/2025", JAN_15, FEB_1), "02/01/2025");
    assert.equal(rewritten("15.01.2025", JAN_15, FEB_1), "01.02.2025");
    assert.equal(rewritten("2025-12-19", DEC_19, FEB_1), "2025-02-01");
    assert.equal(rewritten("2025/1/15", JAN_15, DEC_19), "2025/12/19");
    assert.equal(rewritten("15-Jan-25", JAN_15, FEB_1), "1-Feb-25");
    assert.equal(rewritten("January 15, 2025", JAN_15, FEB_1), "February 1, 2025");
    assert.equal(rewritten("15 JAN 2025", JAN_15, DEC_19), "19 DEC 2025");
    assert.equal(rewritten("Jan 2025", JAN_15 - 14, FEB_1), "Feb 2025");
  });

  it("keeps a run it cannot place as written, and a time of day", () => {
    assert.equal(rewritten("1/15/2025 10:30", JAN_15, FEB_1), "2/1/2025 10:30");
  });

  it("settles a run that could be the month or the day by every seed it must write back", () => {
    const forms = dateTextForms(["5/5/2025", "5/6/2025"], [MAY_5, MAY_5 + 1]);
    assert.equal(forms.length > 0, true);
    forms.forEach((form) => assert.equal(writtenDate(form, FEB_1), "2/1/2025"));
  });

  it("is empty for text that is not the date given, no text, or a seed and serials that do not pair", () => {
    assert.deepEqual(dateTextForms(["1/16/2025"], [JAN_15]), []);
    assert.deepEqual(dateTextForms(["Jan 2025"], [JAN_15]), []);
    assert.deepEqual(dateTextForms(["hello"], [JAN_15]), []);
    assert.deepEqual(dateTextForms([], []), []);
    assert.deepEqual(dateTextForms(["1/15/2025"], []), []);
    assert.deepEqual(dateTextForms(["1/15/2025", "1/16/2025"], [JAN_15]), []);
    assert.deepEqual(dateTextForms(["1/15/2025", "1/17/2025"], [JAN_15, JAN_15 + 1]), []);
  });

  it("stays quick on a long text of runs that could each be a part of the date", () => {
    const started = performance.now();
    const forms = dateTextForms(["1/1/2001" + " 1".repeat(9)], [36892]);
    assert.equal(forms.length > 0, true);
    assert.equal(performance.now() - started < QUICK_MS, true);
    const tooLong = performance.now();
    assert.deepEqual(dateTextForms(["1/1/2001" + " 1".repeat(100)], [36892]), []);
    assert.equal(performance.now() - tooLong < QUICK_MS, true);
  });

  it("needs one year and one month in the text", () => {
    assert.deepEqual(dateTextForms(["1/15"], [JAN_15]), []);
    assert.deepEqual(dateTextForms(["15 2025"], [JAN_15]), []);
  });
});
