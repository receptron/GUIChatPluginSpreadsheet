// What a sheet's `parquet` asks for: the file to read. It is the sheet's only source, and its only key is `file`, a
// string. Each check throws the sentence, naming the sheet, saying what is wrong. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { cutText } from "./cutText";

const OTHER_SOURCES: readonly string[] = ["data", "csv", "json"];
const PARQUET_SHAPE = 'parquet must be {"file": "artifacts/…/x.parquet"}';

/** The file a sheet's `parquet` names, or throws the sentence, naming the sheet, saying what is wrong with it. */
export function parquetFileOf(sheet: Record<string, unknown>, name: string): string {
  const fail = (problem: string): never => {
    throw new Error(`Sheet "${cutText(name)}": ${problem}`);
  };
  if (OTHER_SOURCES.some((key) => sheet[key] !== undefined)) fail("give one of data, csv, json and parquet");
  const parquet = sheet["parquet"];
  if (!isRecord(parquet)) return fail(PARQUET_SHAPE);
  const unknownKey = Object.keys(parquet).find((key) => key !== "file");
  if (unknownKey !== undefined) fail(`parquet takes only file, not ${cutText(unknownKey)}`);
  const file = parquet["file"];
  return typeof file === "string" ? file : fail(PARQUET_SHAPE);
}
