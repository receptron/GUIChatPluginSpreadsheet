# Information and text functions that help an agent read a workbook (part of #468)

## Goal

Add FORMULATEXT, ISFORMULA, ISREF, SHEET, SHEETS, ARRAYTOTEXT, VALUETOTEXT and ENCODEURL, following Microsoft's pages. Each answered `#NAME?` before.

## Design

- **Reading a reference.** FORMULATEXT, ISFORMULA, ISREF and SHEETS look at the argument's text, as AREAS does (`unionPieces`): references reach a handler as written, after OFFSET, INDIRECT and LET are resolved. Nothing reads the referenced cell's value, so `=FORMULATEXT(A1)` in A1 is no loop.
- **The formula text** comes from the existing `cellFormula` on the function context: the formula as written, with its `=`. A cell holding a value or nothing is `#N/A`. A range answers for its top-left cell.
- **Sheet order.** SHEET and SHEETS need the workbook's sheets in order. The evaluator context gains `sheetNames`, filled by the calculator from the sheets it calculates (the one sheet alone when there are no others).
- **Rendering values.** A pure `valueText(value, format)` gives VALUETOTEXT's text, and ARRAYTOTEXT joins it over a table: concise joins every element with `, `; strict writes `{…}` with `,` between columns and `;` between rows and quotes text with `"` doubled. A number is written as General writes it (`generalNumberText`, #472).
- **ENCODEURL** percent-encodes the UTF-8 bytes of everything but the unreserved characters `A–Z a–z 0–9 - _ . ~`.
- VALUETOTEXT and ENCODEURL go element by element over an array. VALUETOTEXT reads an error element (it writes it as text).
- CELL and INFO are left out: CELL has a dozen info types, most about display and file state the engine does not hold, and INFO answers about the host system. Each is its own change.

## Tests

`tests/engine/test_infoTextFunctions.ts`: Microsoft's examples, the error cases, and generated properties:

- VALUETOTEXT(x,1) of text, read back as a formula literal, is x.
- For a reference, ISFORMULA agrees with whether FORMULATEXT is an error.
- ARRAYTOTEXT concise is the elements' VALUETOTEXT joined by `, `.
- ENCODEURL decodes back to its text.
