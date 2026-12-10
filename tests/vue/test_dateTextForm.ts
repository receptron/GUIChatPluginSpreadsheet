// The ways a date written as text can be written again for another date.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dateTextForms, writtenDate } from "../../src/vue/dateTextForm.ts";
import { workBudget } from "../core/workBudget.ts";

// 2025-01-15, 2025-02-01, 2025-05-05 and 2025-12-19 as Excel serials.
const JAN_15 = 45672;
const FEB_1 = 45689;
const MAY_5 = 45782;
const DEC_19 = 46010;
// The longest text the search reads, in runs of digits, letters and the rest: more than any date is written in.
const MAX_RUNS = 24;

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

  // Pruning keeps at most one year, one month and one day among the runs, so the forms tried grow as a power of the
  // runs; without it every run's every choice is combined with every other's.
  it("stays quick on a long text of runs that could each be a part of the date", () => {
    const text = "1/1/2001" + " 1".repeat(9);
    const runs = text.match(/\d+|[A-Za-z]+|[^\dA-Za-z]+/g)?.length ?? 0;
    const { meter } = workBudget(runs ** 3);
    assert.equal(dateTextForms([text], [36892], meter).length > 0, true);
    const tooLong = workBudget(0);
    assert.deepEqual(dateTextForms(["1/1/2001" + " 1".repeat(100)], [36892], tooLong.meter), []);
  });

  it("reads a text of as many runs as the limit, and tries nothing for one run more", () => {
    // Five runs in the date, two in each " 1", one in the closing space.
    const atLimit = "1/1/2001" + " 1".repeat((MAX_RUNS - 6) / 2) + " ";
    assert.equal(atLimit.match(/\d+|[A-Za-z]+|[^\dA-Za-z]+/g)?.length, MAX_RUNS);
    assert.equal(dateTextForms([atLimit], [36892]).length > 0, true);
    const { meter, used } = workBudget(0);
    assert.deepEqual(dateTextForms([`${atLimit}1`], [36892], meter), []);
    assert.equal(used(), 0);
  });

  it("needs one year and one month in the text", () => {
    assert.deepEqual(dateTextForms(["1/15"], [JAN_15]), []);
    assert.deepEqual(dateTextForms(["15 2025"], [JAN_15]), []);
  });
});
