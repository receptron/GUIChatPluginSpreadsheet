/**
 * Data tables in the Excel download: Excel's data-table formula (`<f t="dataTable">`) on each table's first
 * result cell, which SheetJS cannot write, added to the worksheet markup it wrote with the results' values.
 * As Excel saves one: `ref` the results, `dt2D` for two inputs, `dtr` for values along a row (two inputs
 * included), `r1` the row input when there is one and `r2` the column input of a two-input table. Pure.
 */

import { blockText, cellAddress, resultBlock, type DataTable } from "agentcalc/internal/dataTables";

/** The `<f>` Excel stores for `table`. */
export function dataTableFormulaXml(table: DataTable): string {
  const { rowInput, columnInput } = table;
  const twoInputs = rowInput !== null && columnInput !== null;
  const first = rowInput ?? columnInput;
  const inputs = [first === null ? "" : ` r1="${cellAddress(first)}"`, twoInputs ? ` r2="${cellAddress(columnInput)}"` : ""].join("");
  return `<f t="dataTable" ref="${blockText(resultBlock(table.block))}" dt2D="${twoInputs ? 1 : 0}" dtr="${rowInput === null ? 0 : 1}"${inputs}/>`;
}

const escapedForPattern = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `sheetXml` with `table`'s formula in its first result cell; unchanged when that cell was not written. */
function withTableXml(sheetXml: string, table: DataTable): string {
  const address = cellAddress({ row: table.block.top + 1, col: table.block.left + 1 });
  const cell = new RegExp(`<c r="${escapedForPattern(address)}"([^>]*?)(/?)>`);
  return sheetXml.replace(cell, (_, attributes: string, closed: string) =>
    closed === "/" ? `<c r="${address}"${attributes}>${dataTableFormulaXml(table)}</c>` : `<c r="${address}"${attributes}>${dataTableFormulaXml(table)}`,
  );
}

/** A worksheet's markup with each of its drawn tables' formulas. */
export const withDataTablesXml = (sheetXml: string, tables: readonly DataTable[]): string => tables.reduce(withTableXml, sheetXml);
