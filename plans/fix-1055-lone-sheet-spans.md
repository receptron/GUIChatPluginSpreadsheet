# Lone spans of sheets decided by the range-operand classifier (#1055)

Part of #680. Follow-up to #1046.

## Problem

`threeDReferences.ts` found a span of sheets standing alone (`Sheet2:Sheet3!A1`) with its own regex, apart from the
range-chain classifier in `rangeOperands.ts`, and wrote every span outside a listed function as `#VALUE!`:

- `=Sheet2:Sheet3!B1` answered `#VALUE!`; Excel `#REF!` (`ref3d_top_level`, `arm3d_span`, `arm3d_neg_span`, `arm3d_area`).
- `SUM((Sheet2:Sheet3!A1:B2))` and unions holding a span answered `#VALUE!`; Excel `#NAME?` (`grouped_ref3d_*`,
  `union_ref3d_*`, `arm3d_*_grouped`).
- A space before the `:` after a span (`SUM(Sheet2:Sheet3!A1 : #N/A)`) let the regex read the span alone, so it
  answered `#VALUE!` where `SUM(Sheet2:Sheet3!A1:#N/A)` answers `#N/A`. The range-operator generator avoided writing
  a space there.

## Rule

A span of sheets stands alone when it is not joined by `:` to more than the end of its own area; a span joined to more
is its chain's to answer (#1046). Where a lone span stands decides:

- a whole argument of a function Microsoft lists for 3-D references: the area on each sheet (unchanged);
- inside brackets that are no call's argument list: `#NAME?` (Excel's parser takes no bracketed 3-D reference);
- at the formula's top level, under operators: `#REF!`;
- any other argument: `#VALUE!` (unchanged);
- an end naming no sheet of the book: `#REF!` (unchanged).

Spaces beside `:` change nothing. Each answer is recorded in the goldens named above.

## Approach

- `rangeOperands.ts` exports `loneSheetSpans`: runs that are a span alone or a span and its area's end. It also reads a
  quoted span (`'Jan:Mar'!A1`, `'Jan':'Mar'!A1`) as a span, so quoted and unquoted spans are one kind of operand, and a
  word right after a stray `#` (`#GETTING_DATA`) as no operand.
- `threeDReferences.ts` asks it for the lone spans, reads each span's sheets and area with an anchored pattern
  (geometry only), and writes it by where it stands.
- The generator writes spaces beside every `:`.

## Left as is

`ABS(span)` and `SUMPRODUCT(span)` are `#REF!` in Excel and stay `#VALUE!` (same as main): telling which functions read
a span as values is a separate question. Spans selected by IF / CHOOSE / LET / LAMBDA are also unchanged.

## Proof

- Old vs new differential over generated spans × places × spaced tails; every changed answer is the rule's.
- Multi-sheet census and single-sheet census old vs new: goldens won, none lost.
- Generator over many seeds with spaces; mutation check; `yarn bench` old vs new.
