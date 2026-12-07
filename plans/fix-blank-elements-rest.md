# fix #890: INDEX and XLOOKUP answer references; a lifted lookup keeps a blank element

Part of #680 (census refresh row 2, "Blank array elements, rest of #832"), following #832 / #838.

## Rule (from the recordings)

Formulon `h7_blank_projection` and `lookup`, Mac en-US, Mac ja-JP, Windows ja-JP:

- INDEX answers a reference: `COUNT(INDEX(A1:A3,0))` and `COUNTA(INDEX(A1:A3,0))` skip the blank A2.
- XLOOKUP answers a reference: the cell it finds (`COUNTA(XLOOKUP(2,D1:D3,E1:E3))` is 0 when E2 is blank),
  or its if_not_found when nothing matches (`COUNTA(XLOOKUP(99,D1:D3,E1:E3,INDEX(G1:G1,1)))` is 0, G1 blank).
- XLOOKUP over an array of lookup values answers values, and a blank cell it lands on is a blank element
  (#838): `COUNT(XLOOKUP(SEQUENCE(3),D1:D3,E1:E3))` skips it, `ISBLANK(INDEX(…,2,1))` is TRUE, COUNTA counts it.
- INDEX with a row or column written as an array answers values, not a reference:
  `ISREF(INDEX(D3:G5,{0},2))` is FALSE (`TYPE` of it is already 64).
- A choosing call whose selector is a one-cell array from a call (`CHOOSE(SEQUENCE(1),A1:A3)`) answers
  element by element, as with a written `{1}`: COUNTA counts the blank (3).

## Where it goes (extending what exists)

1. **Hand-over as a reference.** `argumentsAsReferences` (evaluator.ts) already hands a function an argument
   that is a choosing call or LET answering a cell or range as that reference (`chosenReferenceBy`, which
   follows `referenceNamedBy`). It now also does so for a whole INDEX or XLOOKUP call. `referenceNamedBy`
   already follows INDEX (`indexCallReference`); XLOOKUP is followed through `chosenOf`, as a choosing call
   one value decides.
2. **XLOOKUP's chosen argument.** A new optional registry hook `chosenArgument(args, context)` on a
   function definition; XLOOKUP registers one. It runs the same search as the handler (one shared
   `xlookupSearch`), and answers the reference of the cell or line found, or its if_not_found as written.
   It answers null (the call is evaluated as before) for an array of lookup values, a lookup or return
   array that is not one written reference, any error on the way, and a found position past the return
   range's end. Only a call that evaluates alike is followed (no volatile function evaluated twice).
   The pure part, which cell or line a position picks, is `src/engine/lookedUpReference.ts`.
3. **INDEX with an array position.** `indexReference` (referenceCalls.ts) answers null when the row or
   column argument answers a table (`answersTable`), so the call is evaluated element by element as before.
4. **Blank elements from a lifted lookup.** `evaluateCallOverArrays` takes an optional `BlankAnswer`; for
   the functions answering a reference (INDEX, XLOOKUP and the choosing calls) the evaluator passes one that tells whether an element formula answers a reference to
   one blank cell (`chosenReferenceBy` + `isCellEmpty`). Such an element is `BLANK_ELEMENT`. The boundary
   of #838 still reads it as 0 for every reader that does not opt in, and every spill.
5. **One-cell array selector.** `chosenOf` evaluates the deciding arguments with `evaluateTable` (keeps a
   one-cell array), so `SEQUENCE(1)` decides element by element like `{1}`.

## Left out

- `&`, TEXTJOIN and CONCAT do not opt in to blank elements (the gap #838 left): a blank element they read
  is still 0, so `INDEX(A1:B5,SEQUENCE(1),1)&"x"` over a blank reads `0x` where Excel reads `x`.
- `ROW` / `COLUMN` of INDEX with an array position answer `#REF!` rather than `#VALUE!`; no recording.
- XLOOKUP over a lookup or return array that is a call or an array constant answers values, as before.
- The other functions answering a reference (OFFSET, INDIRECT) are already resolved before evaluation.

## Verification

- Pure tests of `lookedUpReference.ts` both ways (in range, past the end, negative, rows and columns).
- Recorded cases newly matching kept as a fixture test.
- Census old (origin/main) vs new over every golden of the four targets: no case that matched fails.
- Old-vs-new differential over generated sheets through INDEX/XLOOKUP/CHOOSE inside aggregates and
  information functions; each changed answer explained by the rule; generator and property kept as a
  permanent test.
