# feat: table calculated columns fill new rows; appended rows join a table (#1529)

Part of #1522.

## Problem

On a saved workbook, `appendRows` directly below a table leaves the table's range as it was, and the rows a table gains
(by `appendRows` or by `insertRows` inside it) get no calculated-column formula. Excel fills a calculated column into
every cell of the column, and a table grows when data is pasted or typed directly below its last row.

## Ground truth

- Calculated columns: "that formula is instantly applied to all other cells in that table column"
  (https://support.microsoft.com/en-us/office/overview-of-excel-tables-7ab0bb7d-3a9e-4b56-a3c9-6c94334e492c);
  "the formula is automatically filled into all cells of the column"
  (https://support.microsoft.com/en-us/office/use-calculated-columns-in-an-excel-table-873fbac6-7110-4300-8f6f-aafa2ea11ce8).
- Growth: "To add a row by pasting, paste your data in the leftmost cell below the last table row … the table expands
  to include all the cells in the range you pasted"
  (https://support.microsoft.com/en-us/office/resize-a-table-by-adding-or-removing-rows-and-columns-e65ae4bb-e44b-43f4-ad8b-7d68784f1165).

## Rules (pure, `src/core/tableGrowth.ts`)

1. A column's calculated formula: one formula form fills more than half the column's data rows. Forms compare in R1C1
   (`patternKey`) after each structured reference is resolved to its A1 reference, so `[@Price]`,
   `Sales[[#This Row],[Price]]` and `A2` in row 2 are one form. The majority rule is shared with the audit's
   calculated-column exceptions (`calculatedColumns.ts`), whose own keying is unchanged.
2. `appendRows` joins a table when its first appended row is the row right below the table's last row, the table has
   no totals row, and the table starts in column A (the append's leftmost cell). The table grows by the appended rows;
   its columns do not change.
3. Rows a table gains (rule 2, or `insertRows` inside its data or totals rows) get each calculated column's formula,
   copied as Excel copies it, in every cell the edit left blank. A value the edit writes stays (an exception, as in
   Excel). A cell inside an array formula is not filled.
4. The fills are reported as a change line; they are not counted as the call's own writes, so a later edit in the
   same call may still write those cells.

## Out of scope

- `set`/`setRows` typed below a table (Excel's typing AutoExpansion), and columns added right of a table.
- The audit keeping its own keying (structured-reference spellings still compare by text there).

## Verification

- Unit tests for the rule in both directions (normal, blank, mixed forms, totals row, wrong column, array formula).
- Through `executeSpreadsheetEdit` / the tool call: the three edits of the issue, and a rejected edit leaving the file.
- Differential: the shared majority rule old vs new over generated columns.
