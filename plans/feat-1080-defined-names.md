# Defined names (Name Manager) and named LAMBDA functions (#1080)

Part 1 (#1127): the engine resolves names, the tool writes and lists them. Part 2: the xlsx export writes them as Excel defined names.

## Storage

A sheet's `names` list, next to its `functions`: `{ name, refersTo, scope?, comment? }`. `scope` is `"workbook"` (the default:
every sheet's formulas see it) or `"sheet"` (only the formulas of the sheet holding it). The workbook file is the sheets array, so
names are saved and loaded with it unchanged.

## Rules (Excel's, from Microsoft's "Define and use names in formulas")

- Spelling: a letter or `_` first, then letters, digits, `.` and `_`; at most 255 characters; case-insensitive.
- Refused: a name that reads as a cell reference (A1 notation on the grid, R1C1 notation), `R` and `C` alone, TRUE and FALSE, and the
  calls the engine writes for itself. A name twice in one scope keeps its first definition; the second is reported.
- A name refused is reported in the reply, and a formula using it answers `#NAME?`, as an undefined name does.
- Scope: a sheet-scoped name on the formula's sheet wins over a workbook name of the same spelling. `Sheet!Name` reaches the name
  that sheet scopes.
- A reference written without a sheet in a name's `refersTo` is on the sheet holding the name, as Excel's Name Manager qualifies
  a reference with the sheet it was defined on.
- A LET name or LAMBDA parameter shadows a defined name of the same spelling.
- A name spelled as a built-in function is still a name where it is not called; a call of it calls the function, as in Excel.
  A LAMBDA bound to a built-in function's spelling could never be called, so it is refused and reported.
- A name's definition reads names in its own scope: a workbook name sees workbook names, a sheet name its sheet's and the
  workbook's, wherever the formula using it is. A name only another scope defines is undefined in the definition (`#NAME?`),
  and a sheet's own LAMBDA calling itself is written `Sheet!Name(…)`, so the later call reads that sheet's name.

## How

Reuse the LET / LAMBDA binding of `nameBinding.ts`: each visible name is a `Binding` — `text` for a reference, constant or
formula, `lambda` for a LAMBDA — written into a cell's formula before Excel's reading of it (so a name holding an intersection or a
union is read as written), and again at each evaluation of a part of a formula, which is where a named LAMBDA's call of itself is
met: its body is inlined one level per call, and IF evaluates only the branch it takes, so the recursion stops at its base case.
A named LAMBDA that never reaches a base case stops at a fixed depth with `#NUM!`, which IFERROR catches. (Recorded on #680.)

A non-LAMBDA name that reaches itself through its own definition is a circular name: it answers `#REF!`, as a cell on a circular
reference does in this engine, and the reply reports it. (Recorded on #680.)

An error literal (`#N/A`, `#REF!`) is skipped whole by the binding, so its letters are never read as a name: before this,
`=LET(N, 1, ISNA(#N/A))` was FALSE. This is the one change a workbook without names can see.

## Where

- `src/engine/definedNames.ts` — pure: the spec shape, the name rules, the visible table for a sheet, the problems.
- `src/engine/definedNameExpansion.ts` — pure: a formula's text with the visible names written in.
- `calculator.ts` / `evaluator.ts` / `evaluatorContext.ts` / `sheetEvaluation.ts`: the two hooks.
- `src/core`: the schema and system prompt, the reply's list of names and problems, `explain` / `dependents` reading through names,
  and one `toEngineSheet` carrying names for every calculation.
- `src/core/formulaRewrite.ts`: every structural edit (rows or columns inserted or deleted, a sheet renamed or deleted) rewrites a
  name's definition written as a formula, as it rewrites formulas. `src/core/sheetEdit.ts`: a deleted sheet's workbook names pass to
  the sheet before it (its references to the deleted sheet `#REF!`), as its functions do; its sheet names go with it, as in Excel.

## Verification

- formulon `name_union` cases as a fixture test.
- Generated pairs: each formula with a name answers what it answers with the reference written out.
- Table-driven valid / invalid names; shadowing, scope, deleted names, recursion, circular names.
- Old vs new over generated workbooks without names: identical answers apart from the error-literal rule, and identical with that rule reverted. Census before / after over every golden: none lost.
- Mutation check on the new rules.

## Left out

- A conditional-format rule formula reads the workbook's names but not the sheet's own (sheet-scoped) ones: the rule is
  calculated on a scratch sheet, which sees workbook names only.
- A union across sheets (`(Sheet1!A1,Sheet2!A1)`) answers differently from Excel whether written out or through a name; a name
  answers as its written-out text does, and the union rule is separate work.
- A workbook LAMBDA calling itself, used on a sheet whose own name has the same spelling, calls the sheet's name at the
  recursive call: there is no way to write a workbook-scope reference in a formula.
