# .xlsx pivot cache: a shared item's nested tags read as shared items (#1806)

## Problem

`sharedItemsOf` in `src/core/xlsxPivotParts.ts` took every opening tag in a `<sharedItems>` body as a shared item. ECMA-376 lets a shared item (`CT_String`, `CT_Number`, `CT_Error`, `CT_Missing`, and `x` alone in `CT_Boolean` and `CT_DateTime`) hold `tpls` (with its `tpl`s) and `x` children, so `<s v="A"><x v="0"/></s><s v="B"/>` read as `["A", null, "B"]`. Every later item shifts, so a field item, a filter's kept items and a base item name the wrong value. Reproduced by opening a LibreOffice-written fixture with `<x v="0"/>` added to a Year item: the filtered pivot is dropped ("a report filter keeps a blank …"); LibreOffice opens the same file with the filter it had.

The same tag scan also read a prefixed item (`<x:s v="A"/>`) as a blank, cut an attribute value holding `>` short, and looked item names up on a plain object, so `<constructor/>` read as `Object.prototype.constructor`'s answer.

## Approach

- `src/core/xmlChildTags.ts` (new, pure): the opening tags directly inside an element's content, in one pass, at most a given number. Tags nested deeper are skipped; a closing tag closes the innermost open element of its name and any left open inside it, and one with no open element of its name is ignored. Each child is its local name (prefix dropped) and its attribute text, read with the opening-tag pattern `xmlElements.ts` already uses (a quoted value may hold `>`).
- `sharedItemsOf` reads `childTagsUpTo(content, MAX_PIVOT_ITEMS)` and looks each name up in a `Map`. A direct child of no item kind still counts as a blank, as before.

## Scope

Only `sharedItemsOf` scans tags this way. The other pivot readers (`cacheField`, `pivotField`, `items`, axis and data fields) find named elements with `xmlElements`, whose names do not nest in the schema. `fieldGroup` is only tested for being present (a grouped field is not kept), and `rangePr`, `groupItems` and the records part are not read, so none of them is changed.

## Verification

- `tests/core/test_xmlChildTags.ts`: each item kind with and without `tpls` / `x` children, prefixes, `>` in a value, empty and malformed input, the cap.
- `tests/core/test_xlsxPivotImport.ts`: the issue's cache, and the fixture with a nested `<x>` opened whole.
- Each decision inverted, and a test fails.
