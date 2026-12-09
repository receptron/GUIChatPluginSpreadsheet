// A workbook downloaded as .xlsx and opened again through the tool call, as a user's file would be.

import assert from "node:assert/strict";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { bytesFiles, filesContext } from "../core/xlsxBooks.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

/** The sheets the tool call saves after opening `sheets`' download. */
export async function downloadedAndOpened(sheets: SpreadsheetSheet[]): Promise<SpreadsheetSheet[]> {
  const bytes = xlsxBytes(sheets, { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false });
  const files = bytesFiles({ "book.xlsx": bytes });
  await executeSpreadsheet(filesContext(files), { title: "t", xlsx: { file: "artifacts/book.xlsx" } });
  const saved = [...files.store].find(([path]) => path.endsWith(".json"))?.[1];
  const opened: unknown = JSON.parse(new TextDecoder().decode(saved));
  assert.ok(Array.isArray(opened));
  return opened;
}
