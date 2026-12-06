# fix: read ja-JP's `G/標準` as General (#820, part of #680)

## Problem

`G/標準` counts as General only beside a `[DBNum]`. Alone, TEXT and the cell display fall back to the number as it stands: a negative subnormal shows `-0` (Excel ja-JP: `0`), and sections, literals and colours around the word are ignored.

## Rule

ja-JP is the reference. `G/標準` (any letter case) is the General keyword: a code holding it reads exactly as the same code with `General` in its place, in TEXT, in a cell's display format and in CELL("format").

## Change

- `formatSections.ts`: one shared General-name pattern and an `isGeneralName` test for a whole code.
- `textFormat.ts`: the General word of a section is that pattern, with or without `[DBNum]`. A General section still holding a bracket no reader took (`[赤]`, `[色3]`) declines, as a number section does, so the bracket is not written into the answer.
- `formatCodeRefusal.ts`, `cellFormatting.ts`, `cellFormatCode.ts`: use the shared pattern instead of their own `general` regexes.

## Proof

- Census, old vs new, over every golden holding TEXT / CELL / display formats (Mac en-US, Mac ja-JP, Windows ja-JP, IronCalc): the `general_n*` cases newly match; none that matched stops.
- Differential over generated codes mixing `G/標準` with sections, literals, colours, conditions and `[DBNum]`, and values of every kind (negative, zero, text, subnormal, huge): every changed answer explained.
- Permanent property: a code with `G/標準` answers as the same code with `General`.
