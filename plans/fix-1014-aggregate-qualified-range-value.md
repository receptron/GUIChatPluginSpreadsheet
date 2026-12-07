# A value before a sheet-qualified range end answers #VALUE! in the aggregates (#1014)

Part of #680. #1009 made a value operand of the range operator answer #VALUE!. With a sheet-qualified
right side (`SUM(IF(TRUE,5):Sheet2!B2)`, `SUM("a":Sheet2!B2)`) the aggregates still answered #REF!:
their argument reader cut everything up to the last `!` before asking whether the argument is a
reference, so `IF(TRUE,5):Sheet2!B2` read as the reference `B2` and went to the range reader, which
cannot resolve it.

## Rule

The reference test moves from `functions/statistical.ts` to a pure file, `cellReferenceArgument.ts`,
unchanged except for one condition: what stands before the last `!` must be a sheet name as a reference
writes it (`Data!`, `'My Sheet'!`), perhaps after the range's earlier ends (cells, columns, rows, each
perhaps on a sheet). A value, text, call or bracket there is no reference, so the argument is evaluated,
and the range operator's value rule answers #VALUE!. `TRUE:Sheet2!B2` and `5:Sheet2!B2` read as a span of
sheets or a row end before this reader sees them, and keep main's #REF!.

## Recorded cases

No golden records a value before a sheet-qualified range end. The answer follows #1009's rule (recorded
on #680) and what the same formula answers alone or in ROWS / COUNTIF.

## Proof

- Census old vs new over Mac en-US, Mac ja-JP, Win ja-JP and IronCalc: no case lost.
- Old/new differential of the reference test over generated arguments (references with every sheet
  spelling, values, calls, ranges with value ends): every changed answer has a prefix that is no sheet
  name. Engine differential over generated aggregate formulas: every changed answer is such an argument
  now answering as it does outside the aggregate.
- Permanent tests with a printed seed; mutation checks on the new condition and the wiring.

## Out of scope

NPV / IRR / MIRR route any argument holding `:` to the range reader, also for unqualified ranges
(`NPV(0.1,IF(TRUE,5):B2)` answers 0): a separate reading, left for a follow-up.
