// What the mini editor shows for a stored cell. A bare value (`"=A1+1"`, `5`) is read as the
// `{ v }` it stands for, as the calculation reads it, so the editor shows it the same way.

import { extractCellReferences } from "agentcalc/internal/index";
import type { StorableCell } from "../core/types";
import { isRecord } from "agentcalc/internal/guards";

export interface EditorFields {
  type: "number" | "string" | "object";
  value: string;
  formula: string;
  format: string;
  referencedCells: { row: number; col: number }[];
}

const asText = (value: string): EditorFields => ({ type: "string", value, formula: "", format: "", referencedCells: [] });

const isFormulaText = (value: unknown): value is string => typeof value === "string" && value.startsWith("=");

function fieldsOfValue(value: unknown, format: string): EditorFields {
  if (isFormulaText(value)) {
    return { type: "object", value: "", formula: value.substring(1), format, referencedCells: extractCellReferences(value) };
  }
  if (typeof value === "number") return { type: "object", value: "", formula: String(value), format, referencedCells: [] };
  return asText(String(value));
}

/** The editor's fields for `cell`: a formula or number as the object form, anything else as text. */
export function editorFieldsFor(cell: StorableCell): EditorFields {
  if (!isRecord(cell)) return cell === null ? asText("") : fieldsOfValue(cell, "");
  // A cell without a value (`{}`, `{ f }`) reads as empty, not "[object Object]".
  if (cell["v"] === undefined || cell["v"] === null) return asText("");
  return fieldsOfValue(cell["v"], typeof cell["f"] === "string" ? cell["f"] : "");
}

/** `edited` keeping the style of the cell it replaces, as Excel keeps a cell's formatting when its value is typed over. */
export function withStyleOf<Cell extends object>(replaced: unknown, edited: Cell): Cell | (Cell & { s: unknown }) {
  return isRecord(replaced) && replaced["s"] !== undefined ? { ...edited, s: replaced["s"] } : edited;
}
