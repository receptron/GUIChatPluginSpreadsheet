# fix: an Analysis ToolPak function answers #N/A for an argument written empty (#645, part)

## Problem

Excel's former Analysis ToolPak functions answer `#N/A` for an argument written empty:
`=EDATE(1,)`, `=COMPLEX(,1)`, `=MROUND(5,)`, `=GCD(,2)`. The engine answered `#ERROR!` (a dropped
trailing empty left too few arguments), `#VALUE!` (an empty read as text), or a number (an empty
read as 0, `=COMPLEX(,1)` was `"i"`).

## Rule (data, not per-function code)

`src/engine/emptyArgumentRefusal.ts` holds:

- the set of ToolPak functions the engine implements (date, bond, price, rate, cash-flow, math,
  base-conversion, special and complex families);
- how many leading places refuse an empty argument: by default the function's required places
  (`minArgs`); `ERF` refuses its optional second place too, and the list functions (`GCD`, `LCM`,
  `MULTINOMIAL`, `IMSUM`, `IMPRODUCT`) refuse every place;
- places that read an empty as left out though required: `ACCRINT`'s par (Microsoft's page: a
  left-out par is 1000, pinned by `test_bondFunctions.ts`).

An empty argument in an optional place is still left out, as before: `WORKDAY(d,10,)`,
`WORKDAY.INTL(d,10,,)`, `YEARFRAC(1,400,)`, `XIRR(v,d,)` are recorded by Excel as reading it so.

The evaluator asks the rule with the arguments as written (before a trailing empty is dropped).
When a place is refused, the call answers the first error an earlier argument is (left-most error
wins, as formulon's ToolPak entries do), else `#N/A`. A table is not an error (`=LCM({1,2},)`).

## Evidence

formulon's mac-365 goldens record `#N/A` for every refused case in `datetime`, `engineering`,
`engineering_special`, `complex`, `convert`, `financial*`, `math`, `math_trig2`,
`math_combinatorics`, `lowrisk_probes` and `xirr_xnpv`, and the optional-place reads above.

## Out of scope (other parts of #645)

- an empty argument to a built-in function read as a blank (`POWER(2,)`, `DAYS(,5)`, `WEEKDAY(10,)`);
- a middle empty argument in an aggregate counted as a blank operand (`AVERAGE(3,4,,6,7)`).
- optional places of ToolPak functions other than `ERF` (e.g. `DEC2BIN(x,)`) keep reading an empty
  as left out: no recorded Excel answer.

## Verification

- `tests/engine/test_emptyArgumentRefusal.ts`: the pure rule both ways, the recorded answers, and a
  generated property (an empty written into a refusing place answers the first earlier error or `#N/A`).
- Differential: old and new engines over generated calls with empty arguments to every registered
  function; every changed answer is a ToolPak call with an empty in a refusing place, answering the
  first earlier error or `#N/A` (scratchpad harness, run once).
