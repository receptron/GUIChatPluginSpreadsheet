// Tailwind classes for View.vue that are repeated or too long to read inline. The values are the ones
// its scoped stylesheet had, so the look does not change.

const FOCUS_RING = "focus:outline-2 focus:outline-offset-0 focus:outline-[var(--ss-focus)] focus:border-[var(--ss-focus)]";
const MONOSPACE = "font-[family-name:ui-monospace,SFMono-Regular,Consolas,'BIZ_UDGothic',monospace]";

/** The table XLSX renders into the container: its cells, the column letters and row numbers
 *  (sheetHeadings.ts), the header row, alternate rows, hover, number alignment (numericCell.ts marks
 *  `.ss-num`), and the highlights cellHighlights.ts puts on cells and headings. The letters, the row
 *  numbers, the sheet's first row and the rows and columns it freezes stay in view while the table scrolls. */
export const TABLE_CLASSES = [
  "overflow-auto max-h-[70vh] rounded-lg border border-[var(--ss-border)] bg-[var(--ss-bg)]",
  "[&_table]:w-full [&_table]:border-separate [&_table]:border-spacing-0 [&_table]:text-[13px] [&_table]:leading-5",
  "[&_td]:border-b [&_td]:border-r [&_td]:border-[var(--ss-grid)] [&_td]:px-3 [&_td]:py-1.5 [&_td]:text-left [&_td]:whitespace-nowrap [&_td]:text-[var(--ss-text-2)]",
  "[&_td:last-child]:border-r-0 [&_tr:last-child_td]:border-b-0",
  "[&_tbody_tr:first-child_td]:sticky [&_tbody_tr:first-child_td]:top-6 [&_tbody_tr:first-child_td]:z-[2] [&_tbody_tr:first-child_td]:bg-[var(--ss-bg-header)] [&_tbody_tr:first-child_td]:font-semibold [&_tbody_tr:first-child_td]:text-[var(--ss-text)] [&_tbody_tr:first-child_td]:border-b-[var(--ss-border)]",
  // Column letters stay at the top, row numbers at the left, the corner in both; each heading is opaque so cells scroll under it.
  // The rows and columns a sheet freezes are pinned too (frozenPanes.ts), opaque, between the cells and the headings.
  "[&_td.ss-pinned-row]:bg-[var(--ss-bg)] [&_td.ss-pinned-col]:bg-[var(--ss-bg)]",
  "[&_th]:sticky [&_th]:bg-[var(--ss-bg-header)] [&_th]:border-[var(--ss-grid)] [&_th]:text-center [&_th]:text-[11px] [&_th]:font-medium [&_th]:tabular-nums [&_th]:text-[var(--ss-muted)] [&_th]:select-none",
  "[&_thead_th]:top-0 [&_thead_th]:z-[5] [&_thead_th]:h-6 [&_thead_th]:border-b [&_thead_th]:border-r [&_thead_th]:border-b-[var(--ss-border)]",
  "[&_tbody_th]:left-0 [&_tbody_th]:z-[4] [&_tbody_tr:first-child_th]:top-6 [&_tbody_tr:first-child_th]:z-[5] [&_tbody_th]:w-px [&_tbody_th]:min-w-9 [&_tbody_th]:px-2 [&_tbody_th]:border-b [&_tbody_th]:border-r [&_tbody_th]:border-r-[var(--ss-border)] [&_tbody_tr:last-child_th]:border-b-0",
  "[&_th.ss-corner]:left-0 [&_th.ss-corner]:z-[7] [&_th.ss-corner]:w-px [&_th.ss-corner]:min-w-9 [&_th:last-child]:border-r-0",
  // A column letter sorts the view on click (sortView.ts); the sorted one shows its direction.
  "[&_thead_th[id]]:cursor-pointer [&_thead_th[id]:hover]:text-[var(--ss-text)] [&_th.ss-sorted]:text-[var(--ss-accent)] [&_th.ss-sorted]:font-semibold [&_th.ss-sorted-ascending]:after:content-['_▲'] [&_th.ss-sorted-descending]:after:content-['_▼']",
  // Each column letter carries a filter button at its right (filterView.ts); a filtered column's shows a funnel in the accent.
  "[&_thead_th[id]]:px-6 [&_.ss-filter-button]:absolute [&_.ss-filter-button]:right-1.5 [&_.ss-filter-button]:top-1/2 [&_.ss-filter-button]:-translate-y-1/2 [&_.ss-filter-button]:flex [&_.ss-filter-button]:h-4 [&_.ss-filter-button]:w-4 [&_.ss-filter-button]:items-center [&_.ss-filter-button]:justify-center [&_.ss-filter-button]:rounded-sm [&_.ss-filter-button]:border-none [&_.ss-filter-button]:bg-transparent [&_.ss-filter-button]:p-0 [&_.ss-filter-button]:text-[var(--ss-muted)] [&_.ss-filter-button]:cursor-pointer [&_.ss-filter-button_.material-icons]:text-[13px] [&_.ss-filter-button:hover]:bg-[var(--ss-bg-hover)] [&_.ss-filter-button:hover]:text-[var(--ss-text)]",
  "[&_.ss-filter-button.ss-filtered]:text-[var(--ss-accent)] [&_.ss-filter-button.ss-filtered:hover]:text-[var(--ss-accent)]",
  // A column letter's right edge is a drag handle (columnWidths.ts); once a column is resized the table is laid out fixed and long text is cut with an ellipsis.
  "[&_.ss-col-resize]:absolute [&_.ss-col-resize]:right-0 [&_.ss-col-resize]:top-0 [&_.ss-col-resize]:z-[1] [&_.ss-col-resize]:h-full [&_.ss-col-resize]:w-1.5 [&_.ss-col-resize]:cursor-col-resize [&_.ss-col-resize:hover]:bg-[var(--ss-accent)]",
  "[&_table.ss-fixed]:table-fixed [&_table.ss-fixed_td]:overflow-hidden [&_table.ss-fixed_td]:text-ellipsis [&_table.ss-fixed_th]:overflow-hidden",
  "[&_th.heading-active]:font-semibold [&_th.heading-active]:text-[var(--ss-accent)] [&_thead_th.heading-active]:shadow-[inset_0_-2px_0_var(--ss-accent)] [&_tbody_th.heading-active]:shadow-[inset_-2px_0_0_var(--ss-accent)]",
  // A row stored shorter than its cells need (rowFit.ts) draws at its height: padding and line give way and the text is cut.
  "[&_tr.ss-short-row>*]:py-[var(--ss-row-pad)] [&_tr.ss-short-row>*]:leading-[var(--ss-row-line)] [&_tr.ss-short-row>*]:overflow-hidden",
  // A row at a stored height cuts text larger than it holds (cellStyleCss.ts keeps the line to its room), as Excel does.
  "[&_tr.ss-set-row>*]:overflow-hidden",
  // Its cells' content keeps to the row's room less what the cell's own top and bottom borders take past the grid line
  // (rowBound.ts), so wrapped text, vertical text and thick borders are cut too; a cut line ends in an ellipsis as the cell's would.
  // The padding above and below is set by side, since a cell's padding is by writing mode and vertical text would take the sides' padding.
  "[&_tr.ss-set-row>td:not([data-sparkline])]:pt-[var(--ss-row-pad,6px)] [&_tr.ss-set-row>td:not([data-sparkline])]:pb-[var(--ss-row-pad,6px)]",
  // The last row draws no grid line under its cells.
  "[&_.ss-row-bound]:max-h-[max(0px,calc(var(--ss-row-inner)_-_var(--ss-cell-border-top,0px)_-_var(--ss-cell-border-bottom,1px)))]",
  "[&_tr:last-child_.ss-row-bound]:max-h-[max(0px,calc(var(--ss-row-inner)_-_var(--ss-cell-border-top,0px)_-_var(--ss-cell-border-bottom,0px)))]",
  "[&_.ss-row-bound]:overflow-hidden [&_table.ss-fixed_.ss-row-bound]:text-ellipsis",
  // Cut content keeps the end its cell's vertical alignment names (rowBound.ts), its first lines without one.
  "[&_.ss-row-bound]:[align-content:unsafe_var(--ss-cell-cut,start)]",
  // Vertical text is cut along its lines, where align-content does not reach: its wrapper (turnedCells.ts) is the one flex
  // item of its block, laid along the text so it overflows away from the end the cell keeps, and its shorter lines keep that end too.
  // Its ends are mapped for text running left to right (rowBound.ts), so a right-to-left page does not swap top and bottom.
  "[&_.ss-row-bound:has(>.ss-cut-along)]:flex [&_.ss-row-bound:has(>.ss-cut-along)]:[direction:ltr] [&_.ss-row-bound:has(>.ss-cut-along)]:[justify-content:unsafe_var(--ss-cell-cut-along,start)]",
  "[&_.ss-row-bound>.ss-cut-along]:[text-align:var(--ss-cell-cut-along,start)]",
  // Turned text (turnedCells.ts) is drawn past its layout box, so its block lets it show to the cell's edge, which cuts it;
  // the turned block takes its lines from its parent, so the block passes on the cell's.
  "[&_.ss-row-bound:has(>.ss-turned)]:overflow-visible [&_.ss-row-bound:has(>.ss-turned)]:[text-decoration:inherit]",
  "[&_td.ss-num]:text-right [&_td.ss-num]:tabular-nums",
  // A SPARKLINE chart (sparklineSvg.ts) fills its cell; its default colours follow the theme.
  // Its writing mode stays across, whatever rotation its cell's style gives the text (cellStyleCss.ts).
  "[&_td[data-sparkline]]:![writing-mode:horizontal-tb] [&_td[data-sparkline]]:py-1 [&_svg.ss-sparkline]:block [&_svg.ss-sparkline]:h-5 [&_svg.ss-sparkline]:w-full [&_svg.ss-sparkline]:min-w-24 [&_svg.ss-sparkline]:overflow-hidden",
  // In a short row the chart gives way with the text; the selectors outweigh the two above, which equal the short row's.
  "[&_tr.ss-short-row>td[data-sparkline]]:py-[var(--ss-row-pad)] [&_tr.ss-short-row_svg.ss-sparkline]:h-[var(--ss-row-line)]",
  "[&_.ss-spark-line]:stroke-[var(--ss-spark)] [&_.ss-spark-column]:fill-[var(--ss-spark)] [&_.ss-spark-bar1]:fill-[var(--ss-spark)] [&_.ss-spark-bar2]:fill-[var(--ss-spark-2)] [&_.ss-spark-axis]:stroke-[var(--ss-muted)]",
  // An error value (errorCells.ts) reads as one, with its reason on hover; the editing and referenced highlights still win.
  "[&_td.ss-error]:bg-[var(--ss-error-bg)] [&_td.ss-error]:text-[var(--ss-error-text)] [&_td.ss-error]:font-medium [&_td.ss-error]:cursor-help",
  // A noted cell (noteCells.ts) has Excel's corner triangle; relative only where the first row's sticky does not already position it.
  "[&_td[data-note]]:relative [&_td[data-note]]:after:absolute [&_td[data-note]]:after:top-0 [&_td[data-note]]:after:right-0 [&_td[data-note]]:after:content-[''] [&_td[data-note]]:after:border-t-[7px] [&_td[data-note]]:after:border-l-[7px] [&_td[data-note]]:after:border-t-[var(--ss-note)] [&_td[data-note]]:after:border-l-transparent",
  // A cell whose value breaks its data validation (useValidation.ts) is circled, as Excel's Circle Invalid Data does.
  "[&_td[data-invalid]]:outline-2 [&_td[data-invalid]]:outline-dashed [&_td[data-invalid]]:outline-[var(--ss-error-text)] [&_td[data-invalid]]:-outline-offset-2",
  // Hover is marked important so it wins over the alternate-row colour whichever Tailwind emits first.
  "[&_tr:nth-child(odd):not(:first-child)]:bg-[var(--ss-bg-zebra)] [&_tr:not(:first-child):hover]:bg-[var(--ss-bg-hover)]!",
  // Find marks every match and rings the current one.
  "[&_td.cell-found]:bg-[var(--ss-found-bg)]! [&_td.cell-found-current]:outline-2! [&_td.cell-found-current]:outline-[var(--ss-found)]! [&_td.cell-found-current]:-outline-offset-2",
  // A selected cell is tinted under the editing outline; the anchor keeps the outline.
  "[&_td.cell-selected]:bg-[var(--ss-selected-bg)]! [&_td.cell-selected]:text-[var(--ss-text)]",
  "[&_.cell-editing]:bg-[var(--ss-editing-bg)]! [&_.cell-editing]:outline-2! [&_.cell-editing]:outline-[var(--ss-accent)]! [&_.cell-editing]:-outline-offset-2",
  "[&_.cell-referenced]:bg-[var(--ss-referenced-bg)]! [&_.cell-referenced]:outline-2! [&_.cell-referenced]:outline-[var(--ss-referenced)]! [&_.cell-referenced]:-outline-offset-2",
].join(" ");

/** The line under the table that sums up a selection of several cells. */
export const SELECTION_STATUS_CLASSES = "flex flex-wrap justify-end gap-x-4 gap-y-0.5 px-1 pt-1.5 text-[12px] tabular-nums text-[var(--ss-muted)]";

export const SELECTION_VALUE_CLASSES = "font-semibold text-[var(--ss-text)]";

/** The fill buttons at the start of the selection's status line. */
export const FILL_ACTIONS_CLASSES = "mr-auto flex gap-1";

export const FILL_BUTTON_CLASSES = `h-6 rounded border border-[var(--ss-border)] bg-[var(--ss-bg)] px-2 text-[var(--ss-text)] hover:bg-[var(--ss-bg-hover)] ${FOCUS_RING}`;

/** The find box in the title row. */
export const FIND_CLASSES = "ml-auto flex shrink items-center gap-2 min-w-0";

export const FIND_INPUT_CLASSES = `h-8 w-44 min-w-0 px-2.5 border border-[var(--ss-border)] rounded-md bg-[var(--ss-bg)] text-[var(--ss-text)] text-[13px] placeholder:text-[var(--ss-muted)] ${FOCUS_RING}`;

/** The icon buttons beside the find box: undo, redo, and the replace bar's toggle, drawn pressed while the bar shows. */
export const ICON_BUTTON_CLASSES = `flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg-subtle)] text-[var(--ss-text)] transition-colors enabled:hover:border-[var(--ss-accent)] enabled:hover:text-[var(--ss-accent)] disabled:opacity-40 aria-pressed:border-[var(--ss-accent)] aria-pressed:text-[var(--ss-accent)] ${FOCUS_RING}`;

/** The replace bar under the find box, its buttons and its option boxes. */
export const REPLACE_BAR_CLASSES = "mb-3 flex flex-wrap items-center justify-end gap-2 text-[13px] text-[var(--ss-text)]";

export const REPLACE_BUTTON_CLASSES = `h-8 shrink-0 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg)] px-2.5 text-[var(--ss-text)] enabled:hover:bg-[var(--ss-bg-hover)] disabled:opacity-40 ${FOCUS_RING}`;

export const REPLACE_OPTION_CLASSES = "flex shrink-0 items-center gap-1 select-none";

export const FIND_COUNT_CLASSES = "shrink-0 text-[12px] tabular-nums text-[var(--ss-muted)]";

/** The notice over a sorted view, with its button back to the stored order. */
export const SORT_NOTICE_CLASSES =
  "mb-2 flex flex-wrap items-center gap-2 rounded-md bg-[var(--ss-notice-bg)] px-3 py-2 text-[13px] text-[var(--ss-notice-text)]";

export const SORT_RESET_CLASSES = "h-7 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg)] px-2 text-[var(--ss-text)] hover:bg-[var(--ss-bg-hover)]";

/** A column's filter menu (FilterMenu.vue), shown above the table. */
export const FILTER_PANEL_CLASSES =
  "mb-2 flex flex-col gap-1.5 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg-subtle)] px-3 py-2 text-[13px] text-[var(--ss-text-2)]";

export const FILTER_SEARCH_CLASSES = `h-7 w-44 min-w-0 flex-1 px-2 border border-[var(--ss-border)] rounded-md bg-[var(--ss-bg)] text-[var(--ss-text)] text-[13px] placeholder:text-[var(--ss-muted)] ${FOCUS_RING}`;

export const FILTER_DONE_CLASSES = "h-7 rounded-md bg-[var(--ss-button-bg)] px-3 font-medium text-[var(--ss-on-accent)] hover:bg-[var(--ss-button-bg-hover)]";

export const FILTER_LIST_CLASSES = "flex max-h-48 flex-col overflow-y-auto rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg)] px-2 py-1";

export const FILTER_OPTION_CLASSES = "flex min-w-0 cursor-pointer items-center gap-2 py-0.5";

export const FILTER_CHECKBOX_CLASSES = "h-[0.9rem] w-[0.9rem] shrink-0 cursor-pointer accent-[var(--ss-accent)]";

/** The filter menu's condition editor: a row of operator pickers, values and buttons. */
export const FILTER_CONDITION_CLASSES = "flex flex-wrap items-center gap-1.5";

export const FILTER_CONDITION_FIELD_CLASSES = `h-7 min-w-0 px-1.5 border border-[var(--ss-border)] rounded-md bg-[var(--ss-bg)] text-[var(--ss-text)] text-[13px] ${FOCUS_RING}`;

export const FILTER_CONDITION_VALUE_CLASSES = `${FILTER_CONDITION_FIELD_CLASSES} w-24`;

/** The saved filter views' bar (FilterViewBar.vue): a picker, a name to save under, and its buttons. */
export const VIEW_BAR_CLASSES = "mb-2 flex flex-wrap items-center gap-2 text-[13px] text-[var(--ss-text-2)]";

export const VIEW_SELECT_CLASSES = `h-7 min-w-0 max-w-56 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg)] px-2 text-[13px] text-[var(--ss-text)] ${FOCUS_RING}`;

export const VIEW_NAME_CLASSES = `h-7 w-40 min-w-0 px-2 border border-[var(--ss-border)] rounded-md bg-[var(--ss-bg)] text-[var(--ss-text)] text-[13px] placeholder:text-[var(--ss-muted)] ${FOCUS_RING}`;

/** A slicer (SlicerBar.vue): its title, and a button per value, pressed while the value shows. */
export const SLICER_CLASSES =
  "mb-2 flex flex-wrap items-center gap-1.5 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg-subtle)] px-3 py-2 text-[13px]";

export const SLICER_TITLE_CLASSES = "mr-1 font-semibold text-[var(--ss-text)]";

export const SLICER_BUTTON_CLASSES = "h-7 max-w-48 truncate rounded-md border px-2 transition-colors disabled:cursor-default disabled:opacity-70";

export const SLICER_SHOWN_CLASSES = "border-[var(--ss-accent)] bg-[var(--ss-button-bg)] text-[var(--ss-on-accent)]";

export const SLICER_HIDDEN_CLASSES = "border-[var(--ss-border)] bg-[var(--ss-bg)] text-[var(--ss-muted)] hover:border-[var(--ss-accent)]";

const SHEET_TAB = "h-7 px-3 rounded-md cursor-pointer text-[13px] font-medium transition-colors duration-150 border-none";

/** A sheet tab in the segmented control above the table. */
export const sheetTabClasses = (active: boolean): string =>
  active
    ? `${SHEET_TAB} bg-[var(--ss-bg)] text-[var(--ss-text)] shadow-[var(--ss-tab-shadow),0_0_0_1px_var(--ss-border)]`
    : `${SHEET_TAB} bg-transparent text-[var(--ss-muted)] hover:text-[var(--ss-text)]`;

/** The add-sheet and sheet-menu buttons beside the tabs. */
export const SHEET_TAB_ICON_CLASSES =
  "flex h-7 w-7 items-center justify-center rounded-md border-none bg-transparent text-[var(--ss-muted)] hover:bg-[var(--ss-bg-hover)] hover:text-[var(--ss-text)] disabled:cursor-default disabled:opacity-50";

/** A tab being renamed: the box takes the tab's place. */
export const SHEET_RENAME_INPUT_CLASSES =
  "h-7 w-32 rounded-md border border-[var(--ss-accent)] bg-[var(--ss-bg)] px-2 text-[13px] font-medium text-[var(--ss-text)] outline-none";

/** A sheet tab's menu: rename, delete, move. */
export const SHEET_MENU_CLASSES = "fixed z-20 flex min-w-36 flex-col rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg)] py-1 text-[13px] shadow-lg";

export const SHEET_MENU_ITEM_CLASSES =
  "border-none bg-transparent px-3 py-1.5 text-left text-[var(--ss-text)] hover:bg-[var(--ss-bg-hover)] disabled:cursor-default disabled:text-[var(--ss-muted)] disabled:hover:bg-transparent";

export const SOURCE_CLASSES = `group shrink-0 border-t border-t-[var(--ss-border)] bg-[var(--ss-bg-subtle)] px-3 py-2 text-[13px]`;

export const SOURCE_SUMMARY_CLASSES =
  "flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1 font-medium text-[var(--ss-muted)] hover:bg-[var(--ss-bg-hover)] hover:text-[var(--ss-text)] group-open:mb-2";

export const EDITOR_CLASSES = `w-full h-[40vh] p-3 bg-[var(--ss-bg)] border border-[var(--ss-border)] rounded-lg text-[var(--ss-text)] ${MONOSPACE} text-[12.5px] resize-y mb-2 leading-normal ${FOCUS_RING}`;

export const APPLY_BUTTON_CLASSES =
  "h-8 px-4 border-none bg-[var(--ss-button-bg)] text-[var(--ss-on-accent)] rounded-md cursor-pointer text-[13px] font-semibold transition-colors duration-150 hover:bg-[var(--ss-button-bg-hover)] disabled:cursor-not-allowed disabled:opacity-45";

export const CELL_ASIDE_CLASSES = "m-0 px-4 pb-2 text-[13px] text-[var(--ss-text-2)] whitespace-pre-wrap break-words";
export const CELL_VERDICT_CLASSES = "m-0 px-4 pb-2 text-[13px] text-[var(--ss-error-text)] whitespace-pre-wrap break-words";
export const CELL_REF_CLASSES = `${MONOSPACE} font-semibold text-[var(--ss-accent)] text-[13px] min-w-8`;

export const RADIO_OPTION_CLASSES = "flex items-center gap-1 cursor-pointer text-[13px] text-[var(--ss-text-2)]";

export const RADIO_INPUT_CLASSES = "cursor-pointer w-[0.9rem] h-[0.9rem] accent-[var(--ss-accent)]";

export const FORM_INPUT_CLASSES = `flex-1 min-w-[120px] h-8 px-2.5 border border-[var(--ss-border)] rounded-md bg-[var(--ss-bg)] text-[var(--ss-text)] text-[13px] transition-[border-color] duration-150 placeholder:text-[var(--ss-muted)] ${FOCUS_RING}`;

const MINI_BUTTON = "border-none rounded-md cursor-pointer font-medium transition-colors duration-150";

export const SAVE_BUTTON_CLASSES = `${MINI_BUTTON} h-8 px-3 text-[13px] bg-[var(--ss-button-bg)] text-[var(--ss-on-accent)] hover:bg-[var(--ss-button-bg-hover)]`;

export const LOCKED_NOTICE_CLASSES = "m-0 flex items-center gap-1.5 px-4 pb-2 text-[13px] text-[var(--ss-notice-text)]";

export const CANCEL_BUTTON_CLASSES = `${MINI_BUTTON} h-8 w-8 text-[1.1rem] leading-none bg-transparent text-[var(--ss-muted)] hover:text-[var(--ss-text)] hover:bg-[var(--ss-bg-hover)]`;

/** A pivot's field editor (PivotFieldEditor.vue), below the table. */
export const PIVOT_PANEL_CLASSES =
  "mt-2 flex flex-col gap-2 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg-subtle)] px-3 py-2 text-[13px] text-[var(--ss-text-2)]";

export const PIVOT_ZONE_TITLE_CLASSES = "w-full text-[11px] font-semibold uppercase tracking-wide text-[var(--ss-muted)]";

export const PIVOT_CHIP_CLASSES =
  "flex cursor-grab items-center gap-1 rounded-md border border-[var(--ss-border)] bg-[var(--ss-bg)] px-2 py-0.5 text-[var(--ss-text)] active:cursor-grabbing";

export const PIVOT_FUNCTION_CLASSES = `h-6 rounded border border-[var(--ss-border)] bg-[var(--ss-bg)] px-1 text-[12px] text-[var(--ss-text)] ${FOCUS_RING}`;

const PIVOT_ZONE = "flex min-h-16 flex-wrap content-start items-start gap-1.5 rounded-md border border-dashed p-2";

/** An area fields are dropped into; the one a field is dragged over is marked. */
export const pivotZoneClasses = (over: boolean): string =>
  over ? `${PIVOT_ZONE} border-[var(--ss-accent)] bg-[var(--ss-bg-hover)]` : `${PIVOT_ZONE} border-[var(--ss-border)] bg-[var(--ss-bg)]`;
