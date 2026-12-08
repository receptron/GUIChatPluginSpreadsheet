// A sheet's merged blocks (mergedCells.ts) given to a SheetJS worksheet, which draws them as
// `rowspan`/`colspan` and writes them into an .xlsx file. Pure.

import * as XLSX from "xlsx";
import { readMerges, type MergeBlock } from "../core/mergedCells";

const rangeOf = (block: MergeBlock): XLSX.Range => ({ s: { r: block.top, c: block.left }, e: { r: block.bottom, c: block.right } });

/** `worksheet` with the blocks `merges` makes, its range grown to hold them; as it is when there are none. */
export function withMerges(worksheet: XLSX.WorkSheet, merges: unknown): XLSX.WorkSheet {
  const { blocks } = readMerges(merges);
  if (blocks.length === 0) return worksheet;
  const range = XLSX.utils.decode_range(worksheet["!ref"] ?? "A1");
  const end = blocks.reduce((far, block) => ({ r: Math.max(far.r, block.bottom), c: Math.max(far.c, block.right) }), range.e);
  return { ...worksheet, "!merges": blocks.map(rangeOf), "!ref": XLSX.utils.encode_range({ s: range.s, e: end }) };
}
