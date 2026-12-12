# Fix #1684: a read limit for xlsx conditional formats and data validation

## Problem

`worksheetConditionalFormats` and `worksheetValidations` read every element of a sheet part before applying `MAX_XLSX_CONDITIONAL_FORMATS` / `MAX_XLSX_VALIDATIONS`, so a part of many small rules is read whole. #1579 could not stop them at their limits, for three reasons:
- conditional formats are sorted by priority before the limit applies;
- validations are split by range before they are counted;
- both name every rule past the limit.

## Decision (taken on #1684)

Use a separate, coarser read limit, as defined names do with `MAX_XLSX_NAMES_READ`:
- **Below it:** the same rules are kept and the reply is the same.
- **Past it:** the read stops, the sheet keeps none of that kind, and the reply says once that the sheet holds more than the limit, without naming each rule.

## Change

1. **Conditional formats.** `MAX_XLSX_CONDITIONAL_FORMATS_READ = 4 × MAX_XLSX_CONDITIONAL_FORMATS`, limiting the `<conditionalFormatting>` blocks and, separately, the `<cfRule>` elements across all blocks. The two are not added together: each bounds its own scan, so the work stays within a few passes over the part either way.
   - The blocks are read through `elementsOf(..., most)` up to one past the limit.
   - Each block's rules are read up to one past what is left of the limit.
   - Past the limit, the result is `{ conditionalFormats: [], notKept: [], readLimit }`, keeping none. Priority order is not known without every rule, so keeping a part could keep the wrong rules.
2. **Data validation.** `MAX_XLSX_VALIDATIONS_READ = 4 × MAX_XLSX_VALIDATIONS`, counting `<dataValidation>` elements, read up to one past the limit. Past it, the result is `{ validations: [], notKept: [], readLimit }`.
3. **`readLimit` appears only when the limit is passed**, so a result below the limit is unchanged.
4. **Reporting.** `withImportedRules` collects the sheets past a read limit in the report's `unread` list. `xlsxRulesNote` names them in one sentence, giving the sheet, the kind and the limit.

## Verification

- **Differential run.** The old readers and note are copied verbatim into a throwaway harness. They run beside the new ones over generated sheet parts below the read limits, including parts past the keep limits, which still name each rule. Whole results are compared.
- **Past the read limit:** the coarse result and the note sentence.
- **Kept as permanent tests:**
  - the generator and the property that below the read limit the result keeps nothing new (no `readLimit`) and is cut at the keep limit as before;
  - a work-budget test: a part far past the read limit is read within a budget that the full read exceeds.
