# fix #1801: a plain text cell that reads as an Excel character code

## Observed

The Download writes a plain text cell as SheetJS writes it: `<c t="str"><v>test_x0041_</v></c>`. OOXML text is
ST_Xstring, where `_xHHHH_` codes a character and a literal `_x` is written `_x005F_x`. SheetJS (and Excel) read the
`<v>` back as `testA`. Reproduced through `workbookFileBytes`, with and without a cell style.

## Ground truth

- ECMA-376 ST_Xstring: `_xHHHH_` escapes; an underscore that starts such a sequence is written `_x005F_`.
- LibreOffice, saving `test_x0041_` as .xlsx, writes `test_x005F_x0041_` (a shared string) and leaves `a_x00zz_` alone.
- LibreOffice reads a `t="str"` `<v>` without decoding it, while SheetJS decodes it. Coding the `<v>` would fix one
  reader and break the other. An inline string's `<t>` is decoded by both, which is how rich text cells (#1741) are
  written.

## Rule

A plain text cell (a string, no formula) whose text holds `_xHHHH_` (either case of `x`) is written as an inline
string, `<is><t xml:space="preserve">…</t></is>`, its text coded by `encodedCharacters`. Other cells keep SheetJS's
markup. The rule lives in a pure file (`src/vue/xlsxCodedText.ts`) and rides the rich text patch, sharing its
worksheet bound: past the bound a cell keeps SheetJS's markup, as a rich text cell does.

## Scope

In: plain text cells, styled or not, including the workbook that SheetJS writes alone today: `workbookFileBytes` checks the
worksheets SheetJS would write, so a formula written as its answer counts too. A cell whose markup an earlier patch
gave a formula (a data table's first result cell) keeps it.

Left out, with the reason:
- Formulas (`<f>`) and a formula's cached string (`t="str"` `<v>`): readers disagree on whether `<f>` is decoded
  (SheetJS decodes it, LibreOffice does not), so either choice breaks one reader.
- Sheet names, defined names and notes: written by SheetJS in other parts; a sheet name also appears inside
  formulas, which carries the formula disagreement with it.
- Table column names: a table whose column name holds a code is already not written as a table (`isPartText`).
- ODS: `workbookForExcel` feeds the ODS writer, so the coding happens on the written .xlsx part only.

## Tests

- `tests/vue/test_xlsxCodedText.ts`: the rule in both directions (valid and invalid codes, `_X`, empty, non-strings,
  boundaries), and the Download round trip through `workbookFileBytes` read back by SheetJS and by the tool call.
