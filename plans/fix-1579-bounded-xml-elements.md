# Fix #1579: xlsx part readers read every element before applying their limits

## Problem

`elementsOf` / `xmlElements` (`src/core/xmlElements.ts`) build one object for every matching element, and `closingFinder` first indexes every closing tag of the text. The capped readers then `.slice(0, LIMIT)`. A limit therefore bounds what is kept, not what is read. A part made of many small elements, within the unpacked limit, is read whole.

## Change

1. `xmlElements(text, names, meter, most)` and `elementsOf(markup, name, meter, most)` take an optional most-matches argument. The default is no limit. The scan stops once `most` elements are found.
2. `closingFinder` scans closing tags lazily. It reads them only as far as a look asks, instead of indexing all of them first. The meter is told the characters that pass actually moves over, not the whole text up front. A limited call is therefore told less, and an unlimited call is never told more than before.
3. Each reader that slices an element list to a limit asks for `limit + 1`, keeping its slice. The single container element each reader takes `[0]` of is asked for with `most = 1`. Readers routed:
   - `differentialFormats` (`MAX_XLSX_DXFS`)
   - `listOf` in `xlsxStyleImport.ts` (`MAX_STYLE_ENTRIES`, the item declined to here from #1567's round 7)
   - the pivot readers in `xlsxPivotParts.ts`: cache fields, axis fields, pivot fields and their items, page fields and data fields (`MAX_PIVOT_FIELDS`, `MAX_PIVOT_ITEMS`)
   - `sharedItemsOf`, whose tags come from a regex, stops at `MAX_PIVOT_ITEMS` too.

## Not routed (costed no)

- **`worksheetConditionalFormats` (`MAX_XLSX_CONDITIONAL_FORMATS`):**
  - It sorts every rule of the sheet by priority before the limit applies, so a rule written late can be kept ahead of one written early.
  - The reply names each rule past the limit by its range.
  - Stopping the read changes which rules are kept and what the reply names.
- **`worksheetValidations` (`MAX_XLSX_VALIDATIONS`):**
  - The limit counts rules after each element is split per range, with refused rules not counted.
  - The reply names each rule past the limit.
  - Stopping the read changes the reply.
- Bounding these would need a separate read limit with a coarser report, as defined names have with `MAX_XLSX_NAMES_READ`. That is a behaviour change to decide on its own, not part of a change that keeps behaviour.

## Verification

- **Differential run.** The old `xmlElements` and the old readers are copied verbatim into a throwaway harness. They run beside the new ones over generated parts, both within the limits and past them, and the whole results are compared. The harness also checks that the new meter total never exceeds the old one.
- **Kept as a permanent test:**
  - The generator: random element soup with nesting, self-closing tags, unclosed openers, stray closings and prefixes.
  - The property: for any `most`, `xmlElements(text, names, meter, most)` equals the first `most` elements of the unlimited call.
  - A work-budget test: a limited read of a long part stays within a budget set by the elements it keeps, a budget the unlimited read exceeds.
- Each routed reader gets a test with a part past its limit, checking that it is cut at the limit and that only the first list is read.
