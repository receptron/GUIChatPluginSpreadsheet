// A sheet's `hidden` field, as a workbook's `<sheet state>` stores it: shown, hidden (Excel's Hide, which Unhide reverses)
// or very hidden (`"veryHidden"`, which only VBA shows again). Excel keeps at least one sheet shown. Pure.

export type SheetVisibility = "visible" | "hidden" | "veryHidden";

/** The `hidden` written for a sheet hidden only from VBA. */
export const VERY_HIDDEN = "veryHidden";

/** SheetJS's `Workbook.Sheets[i].Hidden`: shown, hidden, very hidden. */
type HiddenCode = 0 | 1 | 2;

const HIDDEN_CODES: Readonly<Record<SheetVisibility, HiddenCode>> = { visible: 0, hidden: 1, veryHidden: 2 };

/** How `written` hides a sheet, with a line when it cannot be read (then it is shown). */
export function readSheetVisibility(written: unknown): { visibility: SheetVisibility; problem: string | null } {
  if (written === undefined || written === null || written === false) return { visibility: "visible", problem: null };
  if (written === true) return { visibility: "hidden", problem: null };
  if (written === VERY_HIDDEN) return { visibility: "veryHidden", problem: null };
  return { visibility: "visible", problem: `hidden ${JSON.stringify(written) ?? "missing"} is not true, false or "${VERY_HIDDEN}"` };
}

/** Whether `sheet` is shown. */
export const isShown = (sheet: { hidden?: unknown }): boolean => readSheetVisibility(sheet.hidden).visibility === "visible";

/** The `hidden` field a SheetJS `Hidden` code gives a sheet: none when shown. */
export function hiddenFieldOf(code: unknown): { hidden?: true | typeof VERY_HIDDEN } {
  if (code === HIDDEN_CODES.hidden) return { hidden: true };
  return code === HIDDEN_CODES.veryHidden ? { hidden: VERY_HIDDEN } : {};
}

/** Each sheet's SheetJS `Hidden` code; the first sheet shown when `sheets` would show none, as Excel cannot open such a file. */
export function writtenHiddenCodes(sheets: readonly { hidden?: unknown }[]): HiddenCode[] {
  const codes = sheets.map((sheet) => HIDDEN_CODES[readSheetVisibility(sheet.hidden).visibility]);
  return codes.some((code) => code === HIDDEN_CODES.visible) ? codes : codes.map((code, index) => (index === 0 ? HIDDEN_CODES.visible : code));
}
