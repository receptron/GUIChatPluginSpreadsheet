// The edits an agent asked for on a saved workbook, read from the tool call with one line for each
// entry that cannot be read: an edit half understood would change cells nobody meant to change.

import type { OutlineAxis } from "./outlineGroup";
import { isRecord } from "agentcalc/internal/guards";
import { describeValue, type Asked } from "./askedRequests";
import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import type { SpreadsheetCellValue } from "./types";
import { sortKeysOf } from "./sortRequest";
import type { SortKey } from "./sortEdit";
import { unknownFieldsProblem } from "./knownFields";
import { isSheetObjectField, sheetObjectChangeOf, type SheetObjectChange } from "./sheetObjectEdit";
import { SHEET_OBJECT_FIELDS } from "./sheetObjectFields";
import { HOUSEKEEPING_SHAPES, housekeepingEditOf, isHousekeepingOp, type HousekeepingEdit, type HousekeepingOp } from "./housekeepingRequests";

/** What one cell is to hold: an omitted `v`, `f` or `s` keeps the cell's own. */
export interface CellWrite {
  v?: SpreadsheetCellValue;
  f?: string;
  /** Style as written, read the way a saved cell's is: an unreadable part is named in the reply, not refused. */
  s?: unknown;
}

/** Rows of cells to write; a null entry leaves its cell as it is. */
export type RowsWrite = (CellWrite | null)[][];

export type WorkbookEdit =
  | { op: "set"; cell: string; write: CellWrite }
  | { op: "setRows"; cell: string; rows: RowsWrite }
  | { op: "clear"; range: string }
  | { op: "fill"; from: string; range: string }
  | { op: "sort"; range: string; by: SortKey[] }
  | { op: "appendRows"; sheet: string; rows: RowsWrite }
  | { op: "addSheet"; name: string; rows: RowsWrite }
  | { op: "renameSheet"; sheet: string; name: string }
  | { op: "deleteSheet"; sheet: string }
  | { op: "setSheet"; sheet: string; change: SheetObjectChange }
  | { op: "pasteValues"; range: string }
  | { op: "move"; range: string; to: string }
  | { op: AxisOp; range: string }
  | { op: GroupOp; range: string }
  | HousekeepingEdit;

export type GroupOp = "groupRows" | "groupColumns";

/** The ops putting rows or columns one outline level deeper, each with its axis. */
const GROUP_OPS: Readonly<Record<GroupOp, OutlineAxis>> = { groupRows: "row", groupColumns: "column" };

export const isGroupOp = (op: string): op is GroupOp => Object.hasOwn(GROUP_OPS, op);

export const groupAxisOf = (op: GroupOp): OutlineAxis => GROUP_OPS[op];

/** The ops that insert or delete rows or columns, each with the axis and kind of change it makes. */
export const AXIS_OPS = {
  insertRows: { axis: "row", kind: "insert" },
  deleteRows: { axis: "row", kind: "delete" },
  insertColumns: { axis: "column", kind: "insert" },
  deleteColumns: { axis: "column", kind: "delete" },
} as const satisfies Record<string, Pick<SheetAxisChange, "axis" | "kind">>;

export type AxisOp = keyof typeof AXIS_OPS;

export const isAxisOp = (op: string): op is AxisOp => Object.hasOwn(AXIS_OPS, op);

type EditOp = WorkbookEdit["op"];

/** The text fields an op needs, whether it takes rows, and the other fields it reads. */
interface OpShape {
  texts: readonly string[];
  rows: "none" | "required" | "optional";
  others?: readonly string[];
}

/** A housekeeping op's shape: its text fields and optional ones, no rows. */
const housekeepingShape = (op: HousekeepingOp): OpShape => ({ ...HOUSEKEEPING_SHAPES[op], rows: "none" });

const OP_SHAPES: Readonly<Record<EditOp, OpShape>> = {
  set: { texts: ["cell"], rows: "none", others: ["v", "f", "s"] },
  setRows: { texts: ["cell"], rows: "required" },
  clear: { texts: ["range"], rows: "none" },
  fill: { texts: ["from", "range"], rows: "none" },
  pasteValues: { texts: ["range"], rows: "none" },
  move: { texts: ["range", "to"], rows: "none" },
  sort: { texts: ["range"], rows: "none", others: ["by"] },
  appendRows: { texts: ["sheet"], rows: "required" },
  addSheet: { texts: ["name"], rows: "optional" },
  renameSheet: { texts: ["sheet", "name"], rows: "none" },
  deleteSheet: { texts: ["sheet"], rows: "none" },
  setSheet: { texts: ["sheet"], rows: "none", others: SHEET_OBJECT_FIELDS },
  insertRows: { texts: ["range"], rows: "none" },
  deleteRows: { texts: ["range"], rows: "none" },
  insertColumns: { texts: ["range"], rows: "none" },
  deleteColumns: { texts: ["range"], rows: "none" },
  groupRows: { texts: ["range"], rows: "none" },
  groupColumns: { texts: ["range"], rows: "none" },
  replace: housekeepingShape("replace"),
  duplicateSheet: housekeepingShape("duplicateSheet"),
  moveSheet: housekeepingShape("moveSheet"),
  removeDuplicates: housekeepingShape("removeDuplicates"),
  splitColumn: housekeepingShape("splitColumn"),
  trimWhitespace: housekeepingShape("trimWhitespace"),
};

const OPS = Object.keys(OP_SHAPES).join(", ");

/** Every field an op reads, "op" first. */
const opFields = (shape: OpShape): string[] => ["op", ...shape.texts, ...(shape.rows === "none" ? [] : ["rows"]), ...(shape.others ?? [])];

/** The fields a cell object of "rows" reads. */
const CELL_FIELDS = ["v", "f", "s"];

/** The line refusing the fields `op` does not read; a sheet's own field points at setSheet ("rows" is also a block of cells, so not it). */
function opFieldsProblem(op: EditOp, entry: Record<string, unknown>): string | null {
  const problem = unknownFieldsProblem(entry, opFields(OP_SHAPES[op]), op);
  if (problem === null || op === "setSheet") return problem;
  const sheetField = Object.keys(entry).find((key) => key !== "rows" && isSheetObjectField(key));
  return sheetField === undefined ? problem : `${problem}; a sheet's ${sheetField} is changed with {"op": "setSheet", "sheet": "Data", "${sheetField}": …}`;
}

const isEditOp = (value: unknown): value is EditOp => typeof value === "string" && Object.hasOwn(OP_SHAPES, value);

const isCellValue = (value: unknown): value is SpreadsheetCellValue =>
  typeof value === "string" || (typeof value === "number" && Number.isFinite(value)) || typeof value === "boolean";

/** The write a cell object asks for, or why it asks for none. */
function cellWriteOf(source: Record<string, unknown>): CellWrite | string {
  const [v, f, s] = [source["v"], source["f"], source["s"]];
  if (v !== undefined && !isCellValue(v)) return `"v" is ${describeValue(v)}, not text, a finite number or true/false (write "" to blank a cell)`;
  if (f !== undefined && typeof f !== "string") return `"f" is ${describeValue(f)}, not a format code`;
  if (v === undefined && f === undefined && s === undefined) return 'it has none of "v", "f" or "s"';
  return { ...(v === undefined ? {} : { v }), ...(f === undefined ? {} : { f }), ...(s === undefined ? {} : { s }) };
}

/** One entry of a row: a cell object, a bare value, or null to leave the cell as it is. */
function rowEntryOf(entry: unknown): CellWrite | null | string {
  if (entry === null || entry === undefined) return null;
  if (isCellValue(entry)) return { v: entry };
  if (!isRecord(entry)) return `it is ${describeValue(entry)}`;
  return unknownFieldsProblem(entry, CELL_FIELDS, "a cell") ?? cellWriteOf(entry);
}

/** One row of "rows", or the reason it cannot be read. */
function readRow(row: unknown, rowIndex: number): (CellWrite | null)[] | string {
  if (!Array.isArray(row)) return `row ${rowIndex + 1} of "rows" is ${describeValue(row)}, not a list of cells`;
  const entries = Array.from(row, rowEntryOf);
  const bad = entries.findIndex((entry) => typeof entry === "string");
  const problem = entries[bad];
  if (typeof problem === "string") return `entry ${bad + 1} of row ${rowIndex + 1} cannot be written: ${problem}`;
  return entries.filter((entry): entry is CellWrite | null => typeof entry !== "string");
}

/** The rows an edit gives, or the first reason they cannot be read. */
function rowsOf(raw: unknown, required: boolean): RowsWrite | string {
  if (!Array.isArray(raw)) return `"rows" is ${describeValue(raw)}, not a list of rows such as [[{"v": 1}, {"v": "=A1*2"}]]`;
  if (required && raw.length === 0) return '"rows" is empty';
  const read = Array.from(raw, readRow);
  const problem = read.find((row): row is string => typeof row === "string");
  return problem ?? read.filter((row): row is (CellWrite | null)[] => typeof row !== "string");
}

/** The fields an entry is missing or has wrong, as phrases. */
function fieldProblems(entry: Record<string, unknown>, shape: OpShape): string[] {
  const texts = shape.texts.flatMap((key) => (typeof entry[key] === "string" ? [] : [`"${key}" is ${describeValue(entry[key])}, not text`]));
  const rows = entry["rows"];
  if (shape.rows === "none" || (shape.rows === "optional" && rows === undefined)) return texts;
  const read = rowsOf(rows, shape.rows === "required");
  return typeof read === "string" ? [...texts, read] : texts;
}

const text = (entry: Record<string, unknown>, key: string): string => String(entry[key]);

const rowsIn = (entry: Record<string, unknown>): RowsWrite => {
  const read = entry["rows"] === undefined ? [] : rowsOf(entry["rows"], false);
  return typeof read === "string" ? [] : read;
};

/** The edit an entry asks for, its fields already checked. */
function editOf(op: Exclude<EditOp, HousekeepingOp | GroupOp>, entry: Record<string, unknown>): WorkbookEdit | string {
  if (op === "set") {
    const write = cellWriteOf(entry);
    return typeof write === "string" ? write : { op, cell: text(entry, "cell"), write };
  }
  if (op === "setRows") return { op, cell: text(entry, "cell"), rows: rowsIn(entry) };
  if (op === "clear" || op === "pasteValues" || isAxisOp(op)) return { op, range: text(entry, "range") };
  if (op === "fill") return { op, from: text(entry, "from"), range: text(entry, "range") };
  if (op === "move") return { op, range: text(entry, "range"), to: text(entry, "to") };
  if (op === "sort") {
    const by = sortKeysOf(entry["by"]);
    return typeof by === "string" ? by : { op, range: text(entry, "range"), by };
  }
  if (op === "appendRows") return { op, sheet: text(entry, "sheet"), rows: rowsIn(entry) };
  if (op === "addSheet") return { op, name: text(entry, "name"), rows: rowsIn(entry) };
  if (op === "renameSheet") return { op, sheet: text(entry, "sheet"), name: text(entry, "name") };
  if (op === "setSheet") {
    const change = sheetObjectChangeOf(entry);
    return typeof change === "string" ? change : { op, sheet: text(entry, "sheet"), change };
  }
  return { op, sheet: text(entry, "sheet") };
}

function editFor(op: EditOp, entry: Record<string, unknown>): WorkbookEdit | string {
  if (isHousekeepingOp(op)) return housekeepingEditOf(op, entry);
  return isGroupOp(op) ? { op, range: text(entry, "range") } : editOf(op, entry);
}

/** The edit one entry asks for, or the line saying why it cannot be read. */
function readEdit(entry: unknown, index: number): WorkbookEdit | string {
  const label = `edit ${index + 1}`;
  if (!isRecord(entry)) return `${label} is ${describeValue(entry)}, not an object such as {"op": "set", "cell": "Data!B2", "v": 5}.`;
  const op = entry["op"];
  if (!isEditOp(op)) return `${label}: "op" is ${describeValue(op)}, not one of ${OPS}.`;
  const unknown = opFieldsProblem(op, entry);
  const problems = [...(unknown === null ? [] : [unknown]), ...fieldProblems(entry, OP_SHAPES[op])];
  const edit = problems.length === 0 ? editFor(op, entry) : problems.join("; ");
  return typeof edit === "string" ? `${label} (${op}): ${edit}.` : edit;
}

/** The most edits one call takes; a block of cells is one setRows edit, so a longer list is a mistake. */
export const EDITS_LIMIT = 10_000;

/** The edits asked for: a list of objects, each with an "op". An empty list is a problem, not a no-op. */
export function readEdits(raw: unknown): Asked<WorkbookEdit> {
  if (raw === undefined || raw === null) return { requests: [], problems: ['"edits" is missing: give the list of changes to make.'] };
  if (!Array.isArray(raw)) return { requests: [], problems: [`"edits" must be a list of edits, not ${describeValue(raw)}.`] };
  if (raw.length === 0) return { requests: [], problems: ['"edits" is empty: there is nothing to change.'] };
  if (raw.length > EDITS_LIMIT)
    return { requests: [], problems: [`"edits" has ${raw.length} edits, more than ${EDITS_LIMIT}: write a block of cells as one setRows.`] };
  const read = Array.from(raw, readEdit);
  return {
    requests: read.filter((edit): edit is WorkbookEdit => typeof edit !== "string"),
    problems: read.filter((edit): edit is string => typeof edit === "string"),
  };
}
