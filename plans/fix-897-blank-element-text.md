# fix: a blank array element reads as "" where text is read (#897)

Part of #680. Follows #838 (blank elements) and #892 (lifted lookups keep them).

## Rule

A blank element reads as a blank cell reads: "" where text is read, 0 where a number is read.
One pure function in `src/engine/blankElement.ts` (`blankElementRead(value, reading)`) decides it; the
existing `blankElementsAsZero` becomes its number reading.

## Where text is read

| Place | Today | Change |
|---|---|---|
| `&`, an operand that is a call answering a blank element (`INDEX(SORT(A1:A3),3)&"x"`) | 0 | "" when the call stands alone in the join (`concatOperand.ts`, the rule a blank reference already follows); 0 inside arithmetic (`-INDEX(…)&"x"`) |
| `&` over arrays, a call operand holding blank elements (`INDEX(A1:A3,{2})&"x"`) | written `(0)` | the element is written as the engine call `ARRAY.BLANK()`, read by the row above |
| A lifted call over such an operand (`LEN(SORT(A1:A3))`) | `LEN((0))` | `LEN(ARRAY.BLANK())`: every reader reads it as it reads a blank element |
| A reference-answering call over a one-cell array (`INDEX(A1:B5,SEQUENCE(1),1)`, `INDEX(A1:A3,{2})`) | handed to INDEX, which read the blank cell as 0 | its one element landing on a blank cell is a blank element, as #892 already does for several elements |
| CONCAT / TEXTJOIN over a table (`textsOf`) | 0 | "" (TEXTJOIN with ignore_empty TRUE skips it) |
| Text argument readers that read a blank reference as "" (text.ts `textOf`, text-characters `textArg`, numerals, hyperlink, REGEXMATCH, engineering `argumentValue`) | 0 | "" through one shared reader in registry.ts |

`ARRAY.BLANK()` is an internal engine call (like `LET.VALUE`), answering the blank element. Readers that
evaluate it as any value get 0 at the `evaluateFormula` boundary, exactly as the written `(0)` read
before; readers that ask for blank elements (information functions, COUNT, AND, the text readers above)
see the blank element.

## Left out (costed)

- Comparisons: `INDEX(A1:A3,{2})=""` stays FALSE (Excel TRUE). Needs the blank-side marking in
  `blankComparisonSides` to learn blank elements; unchanged by this PR.
- VALUETOTEXT / ARRAYTOTEXT read a blank cell as nothing or #VALUE!, not as ""; not touched.
- A LET binding still reads a held array's blank elements as 0 (#838's note).
- EXPAND over a range (`EXPAND(A1:A2,3,2,)`) still reads the range's own blank cell as 0; only its pad is a
  blank element (#838). A producer change, not a text reading.
- Sheets' JOIN reads a table through `tableArg`, which still has blank elements as 0.
- TEXT already reads a blank cell as 0 (`TEXT(A2,"0.0")` is "0.0"); a blank element does the same, unchanged.

## Verification

- Census old (origin/main) vs new over every golden of the four targets: none lost.
- Old-vs-new differential over generated sheets: producers (SORT, EXPAND pad, lifted INDEX/XLOOKUP)
  under text readers, `&` and numeric readers; every changed answer explained by the rule.
- Permanent property test: a reader over a blank element answers as the same reader over a reference
  to a blank cell.
