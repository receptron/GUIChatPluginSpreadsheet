// Fill series for text, as Excel's AutoFill continues it: an item of Excel's built-in lists (day and month names,
// short and full) or a quarter (`Qtr1`, `Q1`, `Quarter1`) goes on round its list, and text with a number at its end or
// start (`Product 1`, `1st Period`) counts on. Seed cells of the same kind form one line, continued in order, so a
// mixed seed repeats its pattern with each line going on (`text1, textA` → `text2, textA, text3, textA`); any other
// cell is repeated. Text read as a date, and a formula, never count here. Pure.

import type { StorableCell } from "../core/types";
import { DAY_NAMES_FULL, DAY_NAMES_SHORT, MONTH_NAMES_FULL, MONTH_NAMES_SHORT } from "agentcalc/internal/date-utils";
import { dateSerialFromText } from "agentcalc/internal/dateText";
import { storedValue, withValue } from "./cellBlocks";
import { inLetterCase, letterCaseOf } from "./letterCase";
import { linearContinuation } from "./seriesLine";

// Excel's built-in lists, in the order it matches a name against them, so `May` is read as a short month name.
const BUILT_IN_LISTS: readonly (readonly string[])[] = [DAY_NAMES_SHORT, DAY_NAMES_FULL, MONTH_NAMES_SHORT, MONTH_NAMES_FULL];
const QUARTERS = 4;
const QUARTER = /^(qtr|quarter|q)(\s?)([1-4])$/i;
const TRAILING_NUMBER = /^(.*\D)(\d+)$/s;
// An ordinal ending is one only when no letter follows it (`1st`, `1st Period`), so it is never read as plain text.
const LEADING_NUMBER = /^(\d+)(?:(st|nd|rd|th)(?![a-z])|(?=\D))(.*)$/is;
const TENS = 10;
const HUNDREDS = 100;
const TEENS = new Set([11, 12, 13]);
const ORDINAL_ENDINGS = ["th", "st", "nd", "rd"];

/** A seed cell that counts on: the line it is on (cells of one kind), its place on that line, the length of the list
 *  that line goes round (null for a number), and how a place is written. */
export interface Counter {
  kind: string;
  place: number;
  cycle: number | null;
  written: (place: number) => string;
}

const around = (place: number, cycle: number): number => ((place % cycle) + cycle) % cycle;

function listCounter(text: string): Counter | null {
  const lower = text.toLowerCase();
  const list = BUILT_IN_LISTS.findIndex((names) => names.some((name) => name.toLowerCase() === lower));
  const names = BUILT_IN_LISTS[list];
  if (!names) return null;
  const letterCase = letterCaseOf(text);
  const place = names.findIndex((name) => name.toLowerCase() === lower);
  return { kind: `list ${list}`, place, cycle: names.length, written: (at) => inLetterCase(names[around(at, names.length)] ?? "", letterCase) };
}

function quarterCounter(text: string): Counter | null {
  const [, name, space, number] = text.match(QUARTER) ?? [];
  if (name === undefined || space === undefined || number === undefined) return null;
  return {
    kind: `quarter ${name.toLowerCase()}${space}`,
    place: Number(number) - 1,
    cycle: QUARTERS,
    written: (at) => `${name}${space}${around(at, QUARTERS) + 1}`,
  };
}

/** The ordinal ending of `value` (`st`, `nd`, `rd`, `th`), `11th` to `13th` included. */
export function ordinalEnding(value: number): string {
  const last = value % TENS;
  return TEENS.has(value % HUNDREDS) ? "th" : (ORDINAL_ENDINGS[last] ?? "th");
}

/** A number written in its seed's place: its size (Excel counts down past zero by it), zero-padded as the seed was. */
function numberText(digits: string, value: number): string {
  const width = digits.length > 1 && digits.startsWith("0") ? digits.length : 1;
  return String(Math.abs(value)).padStart(width, "0");
}

function numberCounter(text: string): Counter | null {
  const [, before, trailing] = text.match(TRAILING_NUMBER) ?? [];
  if (before !== undefined && trailing !== undefined && Number.isSafeInteger(Number(trailing))) {
    return { kind: `number ${before}\u0000`, place: Number(trailing), cycle: null, written: (at) => `${before}${numberText(trailing, at)}` };
  }
  const [, leading, ordinal, after] = text.match(LEADING_NUMBER) ?? [];
  if (leading === undefined || after === undefined || !Number.isSafeInteger(Number(leading))) return null;
  const ending = (at: number): string => (ordinal === undefined ? "" : inLetterCase(ordinalEnding(Math.abs(at)), letterCaseOf(ordinal)));
  return {
    kind: `number \u0000${ordinal === undefined ? "" : "ordinal"}${after}`,
    place: Number(leading),
    cycle: null,
    written: (at) => `${numberText(leading, at)}${ending(at)}${after}`,
  };
}

/** The seed cell read as a counter, or null for one that is repeated: not text, a formula, or text read as a date. */
export function counterOf(cell: StorableCell | undefined, dayFirst: boolean): Counter | null {
  const value = storedValue(cell);
  if (typeof value !== "string" || value.startsWith("=") || dateSerialFromText(value, dayFirst) !== null) return null;
  return listCounter(value) ?? quarterCounter(value) ?? numberCounter(value);
}

/** The `count` places after `places` on one line: round its list by the seed's step (one item steps by one), or along
 *  the best-fit line of its numbers, whole; null when a list's seed does not step evenly. */
export function nextPlaces(places: readonly number[], cycle: number | null, count: number): number[] | null {
  if (cycle === null) return linearContinuation(places, count).map(Math.round);
  const [first, second] = places;
  const step = first === undefined || second === undefined ? 1 : around(second - first, cycle);
  const even = places.every((place, index) => index === 0 || around(place - (places[index - 1] ?? 0), cycle) === step);
  const last = places[places.length - 1] ?? 0;
  return even ? Array.from({ length: count }, (_, index) => last + step * (index + 1)) : null;
}

const isCounter = (counter: Counter | null): counter is Counter => counter !== null;

/** Each line's places after the seed, as many as `count` new cells can take; null when one cannot go on. */
function linesGoingOn(counters: readonly (Counter | null)[], count: number): Map<string, number[]> | null {
  const kinds = [...new Set(counters.filter(isCounter).map((counter) => counter.kind))];
  const cycles = Math.ceil(count / counters.length);
  const lines = kinds.map((kind): [string, number[] | null] => {
    const members = counters.filter(isCounter).filter((counter) => counter.kind === kind);
    return [
      kind,
      nextPlaces(
        members.map((member) => member.place),
        members[0]?.cycle ?? null,
        cycles * members.length,
      ),
    ];
  });
  return lines.every((line): line is [string, number[]] => line[1] !== null) ? new Map(lines) : null;
}

/** The new cell at `target` (counted from the first after the seed): its seed cell's line going on, or undefined
 *  where the seed cell is repeated. */
function cellAt(seed: readonly (StorableCell | undefined)[], counters: readonly (Counter | null)[], lines: Map<string, number[]>, target: number) {
  const position = target % seed.length;
  const counter = counters[position];
  if (!counter) return undefined;
  const members = counters.flatMap((each, at) => (each?.kind === counter.kind ? [at] : []));
  const place = lines.get(counter.kind)?.[Math.floor(target / seed.length) * members.length + members.indexOf(position)];
  return place === undefined ? undefined : withValue(seed[position], counter.written(place));
}

/** The `count` cells continuing a text seed, undefined where a seed cell is repeated; null when no cell counts on. */
export function textSeriesCells(seed: readonly (StorableCell | undefined)[], count: number, dayFirst: boolean): (StorableCell | undefined)[] | null {
  const counters = seed.map((cell) => counterOf(cell, dayFirst));
  if (!counters.some(isCounter)) return null;
  const lines = linesGoingOn(counters, count);
  return lines === null ? null : Array.from({ length: count }, (_, target) => cellAt(seed, counters, lines, target));
}
