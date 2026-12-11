// The reply's sentence about the files a call's `export` wrote, so the agent can name them to the user. Pure.

import { cutText } from "./cutText";

export interface WrittenExport {
  file: string;
  /** The sheet a .csv holds; null for an .xlsx of the whole workbook. */
  sheetName: string | null;
  /** Whether a file was already at that path and was written over. */
  replaced: boolean;
}

const contentOf = ({ sheetName }: WrittenExport): string => (sheetName === null ? "the whole workbook" : `sheet "${cutText(sheetName)}"`);

const described = (written: WrittenExport): string => `${written.file} (${contentOf(written)}${written.replaced ? ", replacing the file that was there" : ""})`;

/** " Wrote …." naming each file written and what it holds; "" for none. */
export const exportNote = (written: readonly WrittenExport[]): string => (written.length === 0 ? "" : ` Wrote ${written.map(described).join("; ")}.`);
