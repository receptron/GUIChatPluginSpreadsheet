// What a sheet's `json` asks for: a file or text, whether it is JSON Lines, and how records are flattened (pandas
// `json_normalize`'s `sep` and `max_level`). Each check throws the sentence saying what is wrong. Pure.

import { isRecord } from "../engine/guards";
import { cutText } from "./cutText";
import type { NormalizeOptions } from "./jsonNormalize";

export interface JsonRequest {
  sheet: string;
  file: string | null;
  text: string | null;
  /** Whether the text is JSON Lines, one record per line. */
  lines: boolean;
  options: NormalizeOptions;
}

const JSON_KEYS: ReadonlySet<string> = new Set(["file", "text", "lines", "sep", "maxLevel"]);
const LINES_FILE = /\.(?:jsonl|ndjson)$/i;
const DEFAULT_SEP = ".";

const isLevel = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** The problem with `json`'s keys and values, or null. */
function jsonProblem(json: Record<string, unknown>): string | null {
  const unknownKey = Object.keys(json).find((key) => !JSON_KEYS.has(key));
  if (unknownKey !== undefined) return `json takes file or text, lines, sep and maxLevel, not ${cutText(unknownKey)}`;
  const given = [json["file"], json["text"]].filter((value) => value !== undefined);
  if (given.length !== 1 || typeof given[0] !== "string") return "json takes exactly one of file and text, as a string";
  if (json["lines"] !== undefined && typeof json["lines"] !== "boolean") return "json.lines must be true (JSON Lines, a record per line) or false";
  if (json["sep"] !== undefined && (typeof json["sep"] !== "string" || json["sep"] === "")) return 'json.sep must be a non-empty text, such as "." or "_"';
  if (json["maxLevel"] !== undefined && !isLevel(json["maxLevel"])) return "json.maxLevel must be a whole number of at least 0";
  return null;
}

/** What a sheet's `json` asks for, or throws the sentence, naming the sheet, saying what is wrong with it. */
export function jsonRequestOf(sheet: Record<string, unknown>, name: string): JsonRequest {
  const json = sheet["json"];
  const fail = (problem: string): never => {
    throw new Error(`Sheet "${cutText(name)}": ${problem}`);
  };
  if (sheet["data"] !== undefined || sheet["csv"] !== undefined) fail("give one of data, csv and json");
  if (!isRecord(json)) return fail('json must be {"file": "artifacts/…/x.jsonl"} or {"text": "…"}, with optional lines, sep and maxLevel');
  const problem = jsonProblem(json);
  if (problem !== null) fail(problem);
  const [file, text, lines, sep, maxLevel] = [json["file"], json["text"], json["lines"], json["sep"], json["maxLevel"]];
  return {
    sheet: name,
    file: typeof file === "string" ? file : null,
    text: typeof text === "string" ? text : null,
    lines: typeof lines === "boolean" ? lines : typeof file === "string" && LINES_FILE.test(file),
    options: { sep: typeof sep === "string" ? sep : DEFAULT_SEP, maxLevel: isLevel(maxLevel) ? maxLevel : null },
  };
}
