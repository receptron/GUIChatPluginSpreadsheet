// An .xls workbook (Excel 97–2003) prepared for SheetJS: its workbook stream taken out of the compound file and
// made safe to read (xlsStream.ts), with what the file holds that is not kept. Pure.

import { cfbRoot } from "./cfbStreams";
import { xlsDroppedFeatures } from "./xlsDropped";
import { EXCEL_95_REFUSAL, readableXlsStream } from "./xlsStream";

export interface XlsWorkbookStream {
  /** The workbook stream SheetJS is given. */
  readable: Uint8Array;
  dropped: string[];
}

/** The stream SheetJS reads and the features not kept, or throws why the compound file `bytes` cannot be read. */
export function xlsWorkbookStream(bytes: Uint8Array): XlsWorkbookStream {
  const root = cfbRoot(bytes);
  if (root === null) throw new Error("its compound file directory is missing or damaged");
  const stream = root.stream("Workbook");
  if (stream === null) throw new Error(root.stream("Book") === null ? "it has no workbook stream" : EXCEL_95_REFUSAL);
  const result = readableXlsStream(stream);
  if ("refusal" in result) throw new Error(result.refusal);
  return { readable: result.readable, dropped: xlsDroppedFeatures(stream, root.names) };
}
