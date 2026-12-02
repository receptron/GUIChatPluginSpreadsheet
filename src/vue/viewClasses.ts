// Tailwind classes for View.vue that are repeated or too long to read inline. The values are the ones
// its scoped stylesheet had, so the look does not change.

const FOCUS_RING = "focus:outline-none focus:border-[var(--ss-focus)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--ss-focus)_25%,transparent)]";
const MONOSPACE = "font-[family-name:ui-monospace,SFMono-Regular,Consolas,'BIZ_UDGothic',monospace]";

/** The table XLSX renders into the container: its cells, the header row, alternate rows, hover, number
 *  alignment (numericCell.ts marks `.ss-num`), and the editing and referenced highlights
 *  cellHighlights.ts puts on a cell. The first row is the sheet's header and stays in view while the
 *  table scrolls. */
export const TABLE_CLASSES = [
  "overflow-auto max-h-[70vh] rounded-lg border border-[var(--ss-border)] bg-[var(--ss-bg)]",
  "[&_table]:w-full [&_table]:border-separate [&_table]:border-spacing-0 [&_table]:text-[13px] [&_table]:leading-5",
  "[&_td]:border-b [&_td]:border-r [&_td]:border-[var(--ss-grid)] [&_td]:px-3 [&_td]:py-1.5 [&_td]:text-left [&_td]:whitespace-nowrap [&_td]:text-[var(--ss-text-2)]",
  "[&_td:last-child]:border-r-0 [&_tr:last-child_td]:border-b-0",
  "[&_tr:first-child_td]:sticky [&_tr:first-child_td]:top-0 [&_tr:first-child_td]:z-[1] [&_tr:first-child_td]:bg-[var(--ss-bg-header)] [&_tr:first-child_td]:font-semibold [&_tr:first-child_td]:text-[var(--ss-text)] [&_tr:first-child_td]:border-b-[var(--ss-border)]",
  "[&_td.ss-num]:text-right [&_td.ss-num]:tabular-nums",
  // Hover is marked important so it wins over the alternate-row colour whichever Tailwind emits first.
  "[&_tr:nth-child(odd):not(:first-child)]:bg-[var(--ss-bg-zebra)] [&_tr:not(:first-child):hover]:bg-[var(--ss-bg-hover)]!",
  "[&_.cell-editing]:bg-[var(--ss-editing-bg)]! [&_.cell-editing]:outline-2! [&_.cell-editing]:outline-[var(--ss-accent)]! [&_.cell-editing]:-outline-offset-2",
  "[&_.cell-referenced]:bg-[var(--ss-referenced-bg)]! [&_.cell-referenced]:outline-2! [&_.cell-referenced]:outline-[var(--ss-referenced)]! [&_.cell-referenced]:-outline-offset-2",
].join(" ");

const SHEET_TAB = "h-7 px-3 rounded-md cursor-pointer text-[13px] font-medium transition-colors duration-150 border-none";

/** A sheet tab in the segmented control above the table. */
export const sheetTabClasses = (active: boolean): string =>
  active
    ? `${SHEET_TAB} bg-[var(--ss-bg)] text-[var(--ss-text)] shadow-[var(--ss-tab-shadow),0_0_0_1px_var(--ss-border)]`
    : `${SHEET_TAB} bg-transparent text-[var(--ss-muted)] hover:text-[var(--ss-text)]`;

export const SOURCE_CLASSES = `group shrink-0 border-t border-t-[var(--ss-border)] bg-[var(--ss-bg-subtle)] px-3 py-2 text-[13px]`;

export const SOURCE_SUMMARY_CLASSES =
  "flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1 font-medium text-[var(--ss-muted)] hover:bg-[var(--ss-bg-hover)] hover:text-[var(--ss-text)] group-open:mb-2";

export const EDITOR_CLASSES = `w-full h-[40vh] p-3 bg-[var(--ss-bg)] border border-[var(--ss-border)] rounded-lg text-[var(--ss-text)] ${MONOSPACE} text-[12.5px] resize-y mb-2 leading-normal ${FOCUS_RING}`;

export const APPLY_BUTTON_CLASSES =
  "h-8 px-4 border-none bg-[var(--ss-button-bg)] text-[var(--ss-on-accent)] rounded-md cursor-pointer text-[13px] font-semibold transition-colors duration-150 hover:bg-[var(--ss-button-bg-hover)] disabled:cursor-not-allowed disabled:opacity-45";

export const CELL_REF_CLASSES = `${MONOSPACE} font-semibold text-[var(--ss-accent)] text-[13px] min-w-8`;

export const RADIO_OPTION_CLASSES = "flex items-center gap-1 cursor-pointer text-[13px] text-[var(--ss-text-2)]";

export const RADIO_INPUT_CLASSES = "cursor-pointer w-[0.9rem] h-[0.9rem] accent-[var(--ss-accent)]";

export const FORM_INPUT_CLASSES = `flex-1 min-w-[120px] h-8 px-2.5 border border-[var(--ss-border)] rounded-md bg-[var(--ss-bg)] text-[var(--ss-text)] text-[13px] transition-[border-color] duration-150 placeholder:text-[var(--ss-muted)] ${FOCUS_RING}`;

const MINI_BUTTON = "border-none rounded-md cursor-pointer font-medium transition-colors duration-150";

export const SAVE_BUTTON_CLASSES = `${MINI_BUTTON} h-8 px-3 text-[13px] bg-[var(--ss-button-bg)] text-[var(--ss-on-accent)] hover:bg-[var(--ss-button-bg-hover)]`;

export const CANCEL_BUTTON_CLASSES = `${MINI_BUTTON} h-8 w-8 text-[1.1rem] leading-none bg-transparent text-[var(--ss-muted)] hover:text-[var(--ss-text)] hover:bg-[var(--ss-bg-hover)]`;
