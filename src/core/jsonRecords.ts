// JSON text as the records a sheet loads: a JSON document holding a list of objects (or one object, one record), or
// JSON Lines, one JSON value per line with blank lines skipped, as pandas `read_json(lines=True)` reads them. Pure.

import { errorMessage } from "agentcalc/internal/guards";
import { cutText } from "./cutText";
import { orderedJson, type JsonValue } from "./orderedJson";

const BOM = "﻿";
const LINE_BREAK = /\r\n|\n|\r/;

const withoutBom = (text: string): string => (text.startsWith(BOM) ? text.slice(BOM.length) : text);

/** One JSON value, or throws the sentence naming `where` and the parser's complaint. */
function parsed(text: string, where: string): JsonValue {
  try {
    return orderedJson(text);
  } catch (error) {
    throw new Error(`${where} is not valid JSON (${cutText(errorMessage(error, "unreadable"))})`, { cause: error });
  }
}

/** The records of a JSON document: its list, or the one object it holds. */
function documentRecords(text: string): JsonValue[] {
  if (text.trim() === "") return [];
  const value = parsed(text, "The JSON");
  if (Array.isArray(value)) return value;
  if (value instanceof Map) return [value];
  throw new Error("The JSON must hold a list of records (objects), or one object; give lines: true for JSON Lines");
}

/** The records of JSON Lines text, one per line that is not blank. */
const lineRecords = (text: string): JsonValue[] =>
  text.split(LINE_BREAK).flatMap((line, index) => (line.trim() === "" ? [] : [parsed(line, `Line ${index + 1}`)]));

/** The records `text` holds, read as JSON Lines when `lines`; throws the sentence saying where it is not JSON. */
export const jsonRecords = (text: string, lines: boolean): JsonValue[] => (lines ? lineRecords(withoutBom(text)) : documentRecords(withoutBom(text)));
