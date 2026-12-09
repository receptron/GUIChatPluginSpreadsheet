// What an .xls file holds that a workbook here cannot: found from the records of its workbook stream and the
// names at the root of its compound file, so the reply can tell the agent what opening the file left behind.
// Pure; the order and the wording follow the .xlsx list (xlsxDropped.ts).

import { forEachBiffRecord, type BiffRecord } from "./biffRecords";

const BOF = 0x0809;
const BYTE_BITS = 8;
// A substream's kind, in its BOF record ([MS-XLS] 2.4.21).
const BOF_KIND = 2;
const WORKSHEET = 0x0010;
const CHART_SHEET = 0x0020;
const MACRO_SHEET = 0x0040;
// An object's kind, in the common data that starts its OBJ record ([MS-XLS] 2.5.143).
const OBJ = 0x005d;
const OBJECT_KIND = 4;
const COMMON_DATA = 0x0015;
const CHART_OBJECT = 0x0005;
const PICTURE_OBJECT = 0x0008;
const NOTE_OBJECT = 0x0019;
// A SupBook naming this workbook or its add-in functions, rather than another workbook ([MS-XLS] 2.4.271).
const SUPBOOK = 0x01ae;
const SUPBOOK_KIND = 2;
const SELF_MARKS: ReadonlySet<number> = new Set([0x0401, 0x3a01]);
const PROTECT = 0x0012;
const MERGE_CELLS = 0x00e5;

const wordAt = (body: Uint8Array, at: number): number => (body[at] ?? 0) | ((body[at + 1] ?? 0) << BYTE_BITS);

/** The feature an OBJ record's object is, or null for a note's box (its NOTE record says so). */
function objectFeature(body: Uint8Array): string | null {
  if (wordAt(body, 0) !== COMMON_DATA) return "shapes and form controls";
  const kind = wordAt(body, OBJECT_KIND);
  if (kind === NOTE_OBJECT) return null;
  if (kind === CHART_OBJECT) return "charts";
  return kind === PICTURE_OBJECT ? "images" : "shapes and form controls";
}

/** The feature a substream's BOF record starts, or null. */
function substreamFeature(body: Uint8Array): string | null {
  const kind = wordAt(body, BOF_KIND);
  if (kind === CHART_SHEET) return "charts";
  return kind === MACRO_SHEET ? "macros" : null;
}

/** Features recognised by a record whatever it holds. */
const RECORD_FEATURES: ReadonlyMap<number, string> = new Map([
  [0x00b0, "pivot tables"], // SxView
  [0x001c, "comments and notes"], // Note
  [0x01b0, "conditional formatting"], // CondFmt
  [0x0879, "conditional formatting"], // CondFmt12
  [0x01be, "data validation"], // Dv
]);

/** The feature `record` shows, or null. `inWorksheet` says whether it is in a worksheet's substream. */
function recordFeature(record: BiffRecord, inWorksheet: boolean): string | null {
  const { type, body } = record;
  if (type === BOF) return substreamFeature(body);
  if (type === OBJ) return objectFeature(body);
  if (type === SUPBOOK) return SELF_MARKS.has(wordAt(body, SUPBOOK_KIND)) ? null : "links to other workbooks";
  if (type === MERGE_CELLS) return wordAt(body, 0) > 0 ? "merged cells" : null;
  if (type === PROTECT) return inWorksheet && wordAt(body, 0) !== 0 ? "sheet protection" : null;
  return RECORD_FEATURES.get(type) ?? null;
}

/** Features recognised by an entry at the root of the compound file. */
const STORAGE_FEATURES: readonly { feature: string; name: RegExp }[] = [
  { feature: "pivot tables", name: /^_SX_DB_CUR$/i },
  { feature: "macros", name: /^_VBA_PROJECT_CUR$/i },
];

const ORDER = [
  "charts",
  "pivot tables",
  "images",
  "shapes and form controls",
  "comments and notes",
  "macros",
  "links to other workbooks",
  "merged cells",
  "conditional formatting",
  "data validation",
  "sheet protection",
];

/** The features the workbook holds that a workbook here does not keep, in a fixed order. `stream` is its
 *  workbook stream; `rootNames` are the names at the root of its compound file. */
export function xlsDroppedFeatures(stream: Uint8Array, rootNames: readonly string[]): string[] {
  const found = new Set(STORAGE_FEATURES.filter(({ name }) => rootNames.some((entry) => name.test(entry))).map(({ feature }) => feature));
  let inWorksheet = false;
  forEachBiffRecord(stream, (record) => {
    if (record.type === BOF) inWorksheet = wordAt(record.body, BOF_KIND) === WORKSHEET;
    const feature = recordFeature(record, inWorksheet);
    if (feature !== null) found.add(feature);
  });
  return ORDER.filter((feature) => found.has(feature));
}
