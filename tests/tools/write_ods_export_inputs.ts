// The files generate_ods_export_fixtures.py hands LibreOffice and odfpy: the .ods download of the hand-made workbook,
// and the Excel download of a workbook of formulas, which LibreOffice converts to show how it spells each in an .ods.
//   node --import tsx/esm tests/tools/write_ods_export_inputs.ts <folder>

import { writeFileSync } from "node:fs";
import path from "node:path";
import { odsFile } from "../../src/vue/odsDownload";
import { workbookFileBytes } from "../../src/vue/excelDownload";
import { NO_CUSTOM_FUNCTIONS } from "agentcalc/internal/customFunctions";
import { handMadeWorkbook, spellingWorkbook } from "../core/odsWorkbooks";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };

const folder = process.argv[2];
if (folder === undefined) throw new Error("usage: write_ods_export_inputs.ts <folder>");
writeFileSync(path.join(folder, "export-workbook.ods"), odsFile(handMadeWorkbook(), OPTIONS).bytes);
writeFileSync(path.join(folder, "export-formulas.xlsx"), workbookFileBytes(spellingWorkbook(), OPTIONS));
