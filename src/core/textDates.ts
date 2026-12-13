// Excel's "cells containing years represented as 2 digits": a cell kept as text whose text reads as a
// date written with a two-digit year, which a formula may take for the wrong century (=YEAR("1/1/31")
// is 1931 or 2031). A number typed into a cell already is a date; only text is ambiguous. Pure.

import { parseDate } from "agentcalc/internal/date-parser";

/** A run of three digits or more: a year written in full, or no date at all. */
const LONG_DIGITS = /\d{3}/;

/** Whether `text` reads as a date whose year is written with two digits. */
export const isTwoDigitYearDate = (text: string): boolean => !LONG_DIGITS.test(text) && parseDate(text) !== null;
