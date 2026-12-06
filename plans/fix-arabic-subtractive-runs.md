# ARABIC subtracts every letter a larger one follows

Part of #752 (census row 7 of #680).

## Problem

Excel reads `=ARABIC("IIX")` as 8, `"XXC"` as 80, `"IIC"` as 98 and `"IIM"` as 998. The engine subtracts a letter only when its right neighbour is larger, so it reads 10, 100, 100 and 1000.

## Approach

`numeral-math.ts`: the letters are summed from the right, keeping the largest letter seen so far; a letter smaller than it is subtracted, any other added. This reads every recorded form (`IIX`, `ixix` 18, `XIXI` 20, `ICIC` 198, `VX` 5, the concise forms ROMAN writes). The rest of ARABIC (case, a leading minus, trimming, the length limit) is unchanged.

## Verification

- Census over every golden that names ARABIC or ROMAN, old engine against new: the four cases newly match, none that matched fails.
- Old against new over generated letter strings: every changed answer has a letter that is followed by a larger one, but not by its right neighbour.
- Tests: the recorded formulas; over generated numerals, a letter written in front adds its value when no larger letter follows and subtracts it otherwise; ROMAN still reads back in every form.
