// The walk up from a result to its inputs, checked on generated workbooks against the walk down
// (`dependents`) and against recalculation. Rerun with PRECEDENTS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dependentsOf, type Place } from "../../src/core/dependentCells.js";
import { precedentsOf, type Precedents } from "../../src/core/precedentWalk.js";
import { valueText } from "../../src/core/explainText.js";
import { calculatedAt, calculatedWorkbook, formulaIn, type Workbook } from "../../src/core/workbookCells.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { seededRandom } from "../engine/seededRandom.js";
import { GRAPH_COLS, GRAPH_ROWS, formulaGraph } from "./formulaGraphGenerator.js";

const WORKBOOKS = 40;
const CHANGED_VALUE = 1000;

const placesOf = (sheets: SpreadsheetSheet[]): Place[] =>
  sheets.flatMap((_, sheet) =>
    Array.from({ length: GRAPH_ROWS * GRAPH_COLS }, (__, index) => ({ sheet, row: Math.floor(index / GRAPH_COLS), col: index % GRAPH_COLS })),
  );

const isFormula = (workbook: Workbook, place: Place): boolean => formulaIn(workbook.sheets[place.sheet]?.data[place.row]?.[place.col]) !== null;

const keyOf = ({ sheet, row, col }: Place): string => `${sheet}:${row}:${col}`;

/** Whether a cell is among the inputs listed: one alone, or inside a range listed whole. */
function covers(found: Precedents, place: Place): boolean {
  return found.inputs.some((input) =>
    input.kind === "cell"
      ? keyOf(input.place) === keyOf(place)
      : input.sheet === place.sheet &&
        input.area.top <= place.row &&
        place.row <= input.area.bottom &&
        input.area.left <= place.col &&
        place.col <= input.area.right,
  );
}

/** The workbook with one cell written as a number. */
function withValue(sheets: SpreadsheetSheet[], { sheet, row, col }: Place, value: number): SpreadsheetSheet[] {
  const copy = structuredClone(sheets);
  const cells = copy[sheet]?.data[row];
  if (cells !== undefined) cells[col] = { v: value };
  return copy;
}

const baseSeed = Number(process.env["PRECEDENTS_SEED"] ?? Date.now() % 1_000_000);

describe(`the walk up on generated workbooks (seed ${baseSeed})`, () => {
  it("lists a value or blank cell exactly when the result is among that cell's dependents", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: WORKBOOKS }).forEach((_, round) => {
      const sheets = formulaGraph(random);
      const workbook = calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS);
      const places = placesOf(sheets);
      const inputs = places.filter((place) => !isFormula(workbook, place));
      const readers = new Map(inputs.map((input) => [keyOf(input), new Set(dependentsOf(workbook, [input]).dependents.map(({ cell }) => keyOf(cell)))]));
      places
        .filter((place) => isFormula(workbook, place))
        .forEach((result) => {
          const found = precedentsOf(workbook, result);
          inputs.forEach((input) =>
            assert.equal(
              covers(found, input),
              readers.get(keyOf(input))?.has(keyOf(result)),
              `seed ${baseSeed} round ${round}: ${keyOf(result)} and ${keyOf(input)}`,
            ),
          );
        });
    });
  });

  it("leaves the result unchanged when a value cell it does not list changes", () => {
    const random = seededRandom(baseSeed + 1);
    Array.from({ length: WORKBOOKS }).forEach((_, round) => {
      const sheets = formulaGraph(random);
      const workbook = calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS);
      const places = placesOf(sheets);
      places
        .filter((place) => isFormula(workbook, place))
        .forEach((result) => {
          const found = precedentsOf(workbook, result);
          const unlisted = places.filter((place) => !isFormula(workbook, place) && !covers(found, place));
          const changed = unlisted[Math.floor(random() * unlisted.length)];
          if (changed === undefined) return;
          const after = calculatedWorkbook(withValue(sheets, changed, CHANGED_VALUE), NO_CUSTOM_FUNCTIONS);
          const value = (book: Workbook): string => valueText(calculatedAt(book, result.sheet, result.row, result.col));
          assert.equal(value(after), value(workbook), `seed ${baseSeed + 1} round ${round}: ${keyOf(result)} moved when ${keyOf(changed)} changed`);
        });
    });
  });
});
