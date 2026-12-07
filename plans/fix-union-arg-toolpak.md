# fix: a union given to an Analysis ToolPak function is #VALUE! (#893)

Part of #680 (census refresh row 8).

## Rule

Excel's Analysis ToolPak functions read their arguments as values, not as references, so a union
(`(A1,B1)`, more than one area) given to one is `#VALUE!`. The recordings (Mac ja-JP
`union_args.golden.json`) show it for GCD, LCM, MULTINOMIAL, IMSUM and IMPRODUCT, and native list
functions (SUM, COUNT, AND) reading the areas. A single bracketed area is read as before.

## Change

- `src/engine/unionArguments.ts`: drop GCD, LCM, MULTINOMIAL from the union readers, and make
  `readsUnionAreas` false for any function `isToolPakFunction` names, so the rule holds for a ToolPak
  function added to a list later.
- A union reaching such a function then takes the existing path: a union has no value (`#VALUE!`).

## Tests

- `tests/engine/test_unionValues.ts`: the registry check counts ToolPak functions as decided by the
  rule; the GCD example becomes `#VALUE!`; a property over generated unions: every ToolPak function
  answers `#VALUE!` for a union at any place, and its answer for a single bracketed area is unchanged.
- Recorded cases: the `union_args` recordings through `recordedExcelCases.ts`.

## Verification

- Census old vs new over every golden.
- Old-vs-new differential over generated formulas for GCD/LCM/MULTINOMIAL and the union readers.
