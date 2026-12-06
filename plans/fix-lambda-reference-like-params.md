# LET/LAMBDA names that look like references (#807)

Part of #680.

## Problem

`isValidName` (#531) refuses `r` and `c` as LET names and LAMBDA parameters, following Name Manager's rule for defined names. Excel's recordings bind them: `LAMBDA(r, ROW(r))(B5)` is 5, `MAKEARRAY(3,3,LAMBDA(r,c,r*c))` is the product table. The engine answers `#NAME?`.

## Rule (names decided in one place: `src/engine/boundNames.ts`)

- A lone `R` or `C`, either case, is a name. In A1 notation it is no reference.
- R1C1 forms that carry a number or both letters (`RC`, `R1C1`, `r2c`, `C12`) stay refused. No recording binds one; Microsoft's names page calls `R1C1` a cell reference.
- An A1-shaped word is refused only when it lies on Excel's grid (columns to XFD, rows to 1048576). Past it (`XYZ1`, `A1048577`) Excel reads a name, as `excelGrid.ts` and the function-value rules (#799) already do.
- A LAMBDA written alone and not called is `#CALC!` when each parameter is a name or a cell reference (`=LAMBDA(B1,x)` is recorded as `#CALC!`). A parameter that is neither (a number, text) is still `#NAME?`. A called LAMBDA with a parameter that is not a valid name stays `#NAME?`: nothing records it. Since the uncalled LAMBDA no longer answers `#NAME?` for every such parameter, `inlineLambdaCalls` (`nameBinding.ts`) writes `#NAME?` in place of the call itself, as it writes `#VALUE!` for a wrong argument count.

## Left out

- A name used as a range endpoint (`LAMBDA(r, SUM(r:A3))(A2)`): the name is bound now, but `name:A3` is a separate cause; it answers `#VALUE!` with any name.
- Other recorded cases with `r`/`c` that still fail for causes of their own: AGGREGATE over a LET-bound array constant, MAKEARRAY with an empty or array dimension. They fail the same with any name.
- Other #680 rows (blank cells in array functions, error order, TEXT of subnormals, the regex test).

## Verification

- Census old vs new over every golden whose matches change; no case that matched before fails.
- Old-vs-new differential over generated LET/LAMBDA/MAP/REDUCE/SCAN/BYROW/BYCOL/MAKEARRAY forms with reference-like names; every changed answer explained by the rule; R1C1 and A1 references outside LET/LAMBDA unchanged.
- Generator and property kept in `tests/engine/test_invalidBoundNames.ts`.
