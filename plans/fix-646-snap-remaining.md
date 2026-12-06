# fix: the remaining whole-number arguments Excel snaps (#646)

## Problem

#670 introduced `snappedWhole` (snap a value within 2^-22 of a whole number to it, then truncate)
and used it for INDEX, SEQUENCE, DATE and others. These places still truncated without the snap:
ADDRESS, TEXTBEFORE/TEXTAFTER's instance, FIXED's decimals, LEFT/RIGHT counts, FACT, and the
VLOOKUP/HLOOKUP index. `LEFT("abcdef",2.9999999)` gave two characters; Excel gives three.

## Census (Excel's recorded answers: formulon golden JSON, mac-365-en_US; IronCalc workbooks)

| function / argument | rule | evidence |
|---|---|---|
| ADDRESS row, column | raw below 1 is #VALUE!, else `snappedWhole` | `ADDRESS(1.9999999,1)` $A$2, `ADDRESS(1,1.9999999)` $B$1 |
| ADDRESS abs_num | truncate (unchanged) | no near-whole record |
| TEXTBEFORE instance | `snappedWhole` | `TEXTBEFORE("a-b-c","-",1.9999999)` a-b |
| TEXTAFTER instance | shares TEXTBEFORE's reader | no record of its own |
| FIXED, DOLLAR decimals | `snappedWhole` | `FIXED(1.23456,1.9999999)` 1.23, `DOLLAR(1.23456,1.9999999)` $1.23 |
| LEFT, RIGHT, LEFTB, RIGHTB count | raw negative is #VALUE!, else `snappedWhole` | `LEFT/RIGHT/LEFTB/RIGHTB("abcdef",2.9999999)` length 3; `LEFT("abc",-0.0000001)` #VALUE! |
| MID start and count | truncate (unchanged) | `MID("abcdef",1.9999999,1)` a; `MID("abcdef",1,2.9999999)` length 2 |
| MIDB | truncate (unchanged) | no near-whole record |
| FACT | `snappedWhole` | `FACT(3.9999999)` 24; `FACT(10.9999997616)` 11!, `FACT(10.999999761)` 10! |
| VLOOKUP / HLOOKUP index | `snappedWhole` | `VLOOKUP(1,{1,2},0.9999999,FALSE)` 1, `…,0.999999,…` #VALUE!, `…,1.9999999,…` col 2; IronCalc: 1.9 → 1, 0.5 → #VALUE! |

## Left open (no recorded answer)

- TEXTBEFORE/TEXTAFTER with a negative fractional instance: formulon floors (-1.6 → -2), the engine truncates.
- FACT of a raw value in (-1, 0): formulon answers #NUM!, the engine 1.
- FIXED/DOLLAR decimals below -127: formulon #VALUE!.

## Verification

- `tests/engine/test_wholeNumberArguments.ts`: each recorded answer, both ways (snap, and a value just
  outside 2^-22 that only truncates), negatives, zero, boundaries, text and boolean arguments.
- Every recorded en_US formulon case calling these functions, before and after: the snap cases now
  match, and none that matched before differs.
