// The rows a copy of the selection leaves out, as Excel decides it. Excel keeps one hidden flag per row, whatever hid it, and
// copies only the rows that show while the sheet is filtered; with no filter on, it copies the rows hidden by hand too.

const NO_ROWS: ReadonlySet<number> = new Set();

/** The rows of `hiddenRows` (every row the card hides: the filter's and the layout's) that a copy leaves out. */
export const rowsACopyLeavesOut = (filterOn: boolean, hiddenRows: ReadonlySet<number>): ReadonlySet<number> => (filterOn ? hiddenRows : NO_ROWS);
