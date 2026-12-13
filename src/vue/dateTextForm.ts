// The ways a date written as text (`1/15/2025`, `15-Jan-2025`, `Jan 2025`) can be written again for another date:
// which run of digits or letters holds its year, month and day, with the run's zero padding and a month name's length
// and case; every other run kept as written. Pure.

import { MONTH_NAMES_FULL, MONTH_NAMES_SHORT } from "agentcalc/internal/date-utils";
import { civilFromSerial } from "agentcalc/internal/serialCalendar";
import { inLetterCase, letterCaseOf, type LetterCase } from "./letterCase";
import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";

const RUNS = /\d+|[A-Za-z]+|[^\dA-Za-z]+/g;
const DIGITS = /^\d+$/;
// More runs than the longest date the engine reads (`Wednesday, September 10, 2025 10:30:15 AM`), so the search stays small.
const MAX_RUNS = 24;
// A date written year first with no one-digit part (`2025-12-19`) is taken as zero-padded, as ISO dates are.
const YEAR_FIRST = /^\d{4}\D/;
const YEAR_DIGITS = 4;
const SHORT_YEAR_DIGITS = 2;
const CENTURY = 100;

type Role = "year" | "shortYear" | "month" | "day" | "monthShort" | "monthFull";

/** One run of a date text: what it holds (null: kept as written), its text, the digits it is padded to, its case. */
interface Run {
  role: Role | null;
  text: string;
  width: number;
  letterCase: LetterCase;
}

/** A way to write a date as text: its runs in order. */
export type DateTextForm = readonly Run[];

type Civil = ReturnType<typeof civilFromSerial>;

const padded = (value: number, width: number): string => String(value).padStart(width, "0");
const monthName = (names: readonly string[], civil: Civil, run: Run): string => inLetterCase(names[civil.month - 1] ?? "", run.letterCase);

const WRITE: Readonly<Record<Role, (civil: Civil, run: Run) => string>> = {
  year: (civil) => padded(civil.year, YEAR_DIGITS),
  shortYear: (civil) => padded(civil.year % CENTURY, SHORT_YEAR_DIGITS),
  month: (civil, run) => padded(civil.month, run.width),
  day: (civil, run) => padded(civil.day, run.width),
  monthShort: (civil, run) => monthName(MONTH_NAMES_SHORT, civil, run),
  monthFull: (civil, run) => monthName(MONTH_NAMES_FULL, civil, run),
};

/** The date of `serial` written in `form`. */
export function writtenDate(form: DateTextForm, serial: number): string {
  const civil = civilFromSerial(Math.floor(serial));
  return form.map((run) => (run.role === null ? run.text : WRITE[run.role](civil, run))).join("");
}

const run = (role: Role | null, text: string, width = text.length, letterCase: LetterCase = "asListed"): Run => ({ role, text, width, letterCase });

/** The widths a run of digits may be padded to: its own when it starts with a zero; else, for two or more digits,
 *  both, its own first when `padsFirst` (the text is zero-padded elsewhere, or ISO-like), else unpadded first. */
function widthsOf(text: string, padsFirst: boolean): number[] {
  if (text.length === 1 || text.startsWith("0")) return [text.length];
  return padsFirst ? [text.length, 1] : [1, text.length];
}

const PARTS: readonly ("month" | "day")[] = ["month", "day"];

/** The roles a run of digits can hold for `civil`, each with its padding. */
function digitRuns(text: string, civil: Civil, padsFirst: boolean): Run[] {
  const value = Number(text);
  const years: { role: Role; holds: boolean }[] = [
    { role: "year", holds: text.length === YEAR_DIGITS && value === civil.year },
    { role: "shortYear", holds: text.length === SHORT_YEAR_DIGITS && value === civil.year % CENTURY },
  ];
  const widths = widthsOf(text, padsFirst);
  return [
    ...years.filter(({ holds }) => holds).map(({ role }) => run(role, text)),
    ...PARTS.filter((part) => value === civil[part]).flatMap((part) => widths.map((width) => run(part, text, width))),
  ];
}

const named = (names: readonly string[], text: string, civil: Civil): boolean => names[civil.month - 1]?.toLowerCase() === text.toLowerCase();

/** The roles a run of letters can hold for `civil`: its month's short or full name (`May` is both). */
function letterRuns(text: string, civil: Civil): Run[] {
  const names: { role: Role; names: readonly string[] }[] = [
    { role: "monthShort", names: MONTH_NAMES_SHORT },
    { role: "monthFull", names: MONTH_NAMES_FULL },
  ];
  return names.filter((name) => named(name.names, text, civil)).map(({ role }) => run(role, text, text.length, letterCaseOf(text)));
}

/** What each run of `text` can be for `civil`: a part of the date it holds, or kept as written (tried last). */
function runChoices(text: string, civil: Civil): Run[][] {
  const runs = text.match(RUNS) ?? [];
  const numbers = runs.filter((each) => DIGITS.test(each));
  const zeroPadded = numbers.some((each) => each.length > 1 && each.startsWith("0"));
  const padsFirst = zeroPadded || (YEAR_FIRST.test(text) && numbers.every((each) => each.length > 1));
  return runs.map((each) => (DIGITS.test(each) ? digitRuns(each, civil, padsFirst) : letterRuns(each, civil)).concat(run(null, each)));
}

const YEARS: ReadonlySet<Role | null> = new Set(["year", "shortYear"]);
const MONTHS: ReadonlySet<Role | null> = new Set(["month", "monthShort", "monthFull"]);
const DAYS: ReadonlySet<Role | null> = new Set(["day"]);
const holding = (form: DateTextForm, roles: ReadonlySet<Role | null>): number => form.filter((each) => roles.has(each.role)).length;

/** Whether a form so far holds no part of the date twice; pruning as runs are added keeps the search polynomial. */
const holdsEachPartOnce = (form: DateTextForm): boolean => [YEARS, MONTHS, DAYS].every((roles) => holding(form, roles) <= 1);

/** Whether `form` writes one year and one month, and one day unless the date is its month's first (a month alone). */
const isWhole = (form: DateTextForm, civil: Civil): boolean =>
  holding(form, YEARS) === 1 && holding(form, MONTHS) === 1 && (holding(form, DAYS) === 1 || (holding(form, DAYS) === 0 && civil.day === 1));

/** Each of `partial` extended by each of `choices`, those holding a part twice dropped; `meter` is told the forms tried. */
function extended(partial: readonly Run[][], choices: readonly Run[], meter: WorkMeter): Run[][] {
  const tried = partial.flatMap((form) => choices.map((choice) => [...form, choice]));
  meter(tried.length);
  return tried.filter(holdsEachPartOnce);
}

/** Every way to write `text`, the date of `serial`, again: each run a part it can hold or kept, one year and month; none
 *  for a text longer than any date is written in. `meter` is told the partial forms tried at each run. */
function formsOf(text: string, serial: number, meter: WorkMeter): DateTextForm[] {
  if ((text.match(RUNS) ?? []).length > MAX_RUNS) return [];
  const civil = civilFromSerial(Math.floor(serial));
  const forms = runChoices(text, civil).reduce<Run[][]>((partial, choices) => extended(partial, choices, meter), [[]]);
  return forms.filter((form) => isWhole(form, civil));
}

/** The forms that write each of `texts` back exactly from its serial in `serials`, in the order they are tried;
 *  `meter` is told the partial forms tried. */
export function dateTextForms(texts: readonly string[], serials: readonly number[], meter: WorkMeter = unmetered): DateTextForm[] {
  const [first] = texts;
  const [firstSerial] = serials;
  if (first === undefined || firstSerial === undefined || texts.length !== serials.length) return [];
  return formsOf(first, firstSerial, meter).filter((form) => texts.every((text, index) => writtenDate(form, serials[index] ?? Number.NaN) === text));
}
