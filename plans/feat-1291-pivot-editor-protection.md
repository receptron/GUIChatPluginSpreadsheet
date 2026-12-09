# Pivot field editor obeys sheet protection (#1291)

Part of #680. Follow-up from #1178 (#1106).

## Problem

On a protected sheet the View's pivot field editor (#1204) still moves fields and changes value functions. Excel
refuses to change a PivotTable on a protected sheet unless Protect Sheet's "Use PivotTable & PivotChart" option is
ticked (OOXML `pivotTables="0"`).

## Approach

- `protection.allow` gains `"pivotTables"` (`PROTECTED_ACTIONS` in `src/core/sheetProtection.ts`); the schema enum,
  the reply's problem lines and the download (`sheetProtect` writes `pivotTables="0"`) follow from that list.
- `src/core/pivotChangeRefusal.ts` (pure): why a sheet's pivots may not be changed, or null.
- `src/vue/usePivotEditor.ts`: the editor shows the reason as soon as the pivot is opened on such a sheet, and
  refuses a change, checked against the sheets as last sent, so a sheet protected after opening is refused too.

## Decisions

- Tool calls stay unrestricted, as for cell writes (#1178): protection guards the person in the View.
- The permission is the pivot's own sheet's, as in Excel; the source sheet's protection does not matter.

## Tests

- `tests/core/test_pivotChangeRefusal.ts`: unprotected, protected, allowed, unknown entries.
- `tests/vue/test_pivotEditorProtection.ts`: the editor refuses on a protected sheet and saves nothing; saves when
  allowed or unprotected; refuses when the sheet became protected after opening.
- `tests/vue/test_xlsxProtection.ts`: `allow: ["pivotTables"]` writes `pivotTables="0"`.
