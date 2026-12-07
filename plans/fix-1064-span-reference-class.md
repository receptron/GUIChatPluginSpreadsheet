# 3-D spans by the class of the place they stand in (#1064)

Part of #680. Follows #1055.

## Problem

Outside a function Microsoft lists for 3-D references, a lone span (`Sa:Sb!A1`) was `#VALUE!` as any argument.
Excel answers `#REF!` for `ABS(span)` and `SUMPRODUCT(span)`, and reads a span IF or CHOOSE chooses, a LET binding
or a LAMBDA argument when it ends in a listed function (`SUM(IF(TRUE,Sa:Sb!A1))` = 7). The recorded cases are in
the `selected_arm_3d` goldens.

## Rule

Excel compiles every operand with a class. A built-in's parameter takes a reference (`R`, `S`, `X`; `Y` for one
cell) or a value or array (`V`, `F`, `I`); an operator's operand and the formula's own value are values. The table
is Formulon's `kParameterClasses`, harvested from Excel 365.

- A span read as a value or an array is `#REF!`.
- A span passed as a reference reaches the function. A listed function reads its areas. IF's and CHOOSE's chosen
  arguments, a LET binding and a LAMBDA argument pass it on, to where the call stands or to every use of the name.
  Anywhere else it is `#VALUE!`: a function that takes a reference but reads no span (`ROWS`, `COUNTIF`, `IFS`,
  `SWITCH`), or a span passed on that ends anywhere but in a listed function's reference parameter.
- In brackets that are no call's argument list: `#NAME?` (unchanged). An end naming no sheet: `#REF!` (unchanged).

## Approach

- `parameterClasses.ts` (new, pure): whether argument `index` of a built-in takes a reference, from the harvested
  letters.
- `spanReach.ts` (new, pure): over the formula's tokens, follows a span (or a bound name) outward through the
  passing places and says what it ends as: read, `#REF!`, `#VALUE!` or `#NAME?`.
- `threeDReferences.ts` writes each lone span by that answer. The areas it writes inside IF / CHOOSE / LET /
  LAMBDA are read by the existing reading of a union there (`unionCalls.ts`, `chosenReading.ts`).

## Decisions where no golden records the answer

- A LET name or LAMBDA parameter holding a span reads it only when every use of the name ends in a listed function;
  otherwise the span is `#VALUE!`.
- IFERROR / IFNA are not passing places (the engine answers their union as an error either way).
- A call to a name bound by LET or a LAMBDA parameter is no built-in: a span given to it is `#VALUE!` (as before).

## Proof

Old/new differential over generated spans and places; multi-sheet census (Mac en-US, Mac ja-JP, Win ja-JP goldens
with `Sheet!` setup keys) and single-sheet census old vs new; mutation check; `yarn bench` old vs new.
