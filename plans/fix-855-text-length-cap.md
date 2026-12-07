# Text past Excel's 32767-character cap (#855, part of #680)

## Problem

Excel's text holds at most 32767 UTF-16 units. The engine refused an over-long CONCAT or TEXTJOIN with `#VALUE!` where Excel answers `#CALC!`, let SUBSTITUTE and REPLACE answer over-long text where Excel answers `#VALUE!`, and let `&` and CONCATENATE answer over-long text where Excel cuts it to the cap.

## Rule (from `text_length_cap.golden.json`, identical in Mac en-US, Mac ja-JP and Win ja-JP)

- The cap counts UTF-16 units: 😀 counts two (`REPT("😀",16384)` is refused, `CONCAT(REPT("a",32766),UNICHAR(128512))` is `#CALC!`).
- Refused: SUBSTITUTE, REPLACE and REPT with `#VALUE!`; CONCAT and TEXTJOIN with `#CALC!`.
- Cut: `&` and CONCATENATE keep the first 32767 units and drop a character the cut would split (`LEN(REPT("a",32766)&UNICHAR(128512))` is 32766).

## Approach

- New pure module `src/engine/textLengthCap.ts`: the constant `MAX_TEXT_LENGTH`, a table naming what each function does with an over-long answer, `withinTextCap(producer, text)` applying it, and `cutToTextCap(text)`.
- REPT, CONCAT, TEXTJOIN, SUBSTITUTE, REPLACE and CONCATENATE route their answers through `withinTextCap`. REPT keeps checking the length before it builds the text, so a huge count never builds it.
- `&`: each join is cut as it happens, left to right, since `&` is a binary operator. The translated expression wraps each join in a call bound to `cutToTextCap`; the concatenation allowlist strips that name as it strips the existing join call.
- The .xlsx writer (`src/vue/xlsxCells.ts`) takes its limit from `MAX_TEXT_LENGTH`. Its own cut stays: it also drops a lone high surrogate from text within the cap, which `cutToTextCap` leaves alone, so sharing it would change what is written.

## Left out

Text typed into a cell past the cap (nothing recorded), and functions with no recorded over-long case (REGEXREPLACE, Sheets' JOIN, REPLACEB, UPPER).

## Verification

- census2 over all four targets, old against new.
- Old against new over generated lengths around the cap, with ASCII and astral characters, for every routed function; each changed answer explained by the rule.
- `tests/engine/test_textLengthCap.ts`: the recorded cases, the module's unit cases, and the generator with the property (an answer within the cap is unchanged; past it each function cuts or refuses as the table says).
