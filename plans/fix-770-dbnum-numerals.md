# fix: `[DBNum1]`–`[DBNum4]` numerals in TEXT and the cell display (#770, part of #680)

## Goal

Write numbers under `[DBNum]` as Excel ja-JP does, in TEXT and in a cell's display format. The engine follows ja-JP where locales disagree (decided on #680).

## Rules (from the ja-JP recordings)

- Digit placeholders (`0`, `#`) write each digit:
  - `[DBNum1]` writes 〇一二三四五六七八九.
  - `[DBNum2]` writes 〇壱弐参四伍六七八九.
  - `[DBNum3]` writes full-width digits.
  - `[DBNum4]` writes ASCII.
- Place units apply to `G/標準`, to date and time fields, and to elapsed units.
  - The small units are 十 百 千, or 拾 百 阡 under `[DBNum2]`. The large units are 万 億 兆, or 萬 億 兆 under `[DBNum2]`.
  - `[DBNum1]` and `[DBNum3]` leave out a 1 before 十, 百 and 千, but write it before 万, 億 and 兆 (`一万`, `千万`). `[DBNum2]` always writes it (`壱拾`).
  - `[DBNum3]` writes the digits beside the units full-width (`百４十万`).
- A two-digit field below ten writes its digits: `dd` writes 9 as `〇九`, and `yy` writes 2000 as `〇〇`.
- `yyyy` and `bbbb` write their digits. `b`/`bb` write their two digits twice (`四三四三`), as recorded.
- `[DBNum3]` writes its date and clock fields digit by digit. Its elapsed units and `G/標準` take place units.
- `G/標準` writes the integer part with place units and the decimals digit by digit (`千二百三十四.五`, `〇.五`).
- Under a `[DBNum]`, `G/標準` is read as General under a `[DBNum]`. Without one it keeps the engine's existing fallback, which writes the number as it stands. Routing it through General there would carry over General's subnormal defect, which is a separate census row.
- `[DBNum]` writes nothing itself. A section reads its own `[DBNum]`.

## Design

- New pure module `src/engine/doubleByteNumerals.ts`: digit-by-digit and place-unit writing, and the system a section names.
- `formatSections.ts`: `[DBNumN]` is a bracket that writes nothing.
- `textFormat.ts`: digit placeholders and General under the section's system. `G/標準` is read as General under a `[DBNum]`.
- `textDateFormat.ts`: numeric fields rendered through the section's system.

## Out of scope

`[$-…]` locale codes (Korean `[DBNum4]`, `[$-1B000000]`), localized colour names, the `*` fill, full-width code characters.

## Verification

- Census old vs new over the goldens holding TEXT or CELL: newly matching cases, none broken.
- Differential over generated codes and values, with every changed answer explained.
- The generator and properties are kept as a test.
- Browser check of a formatted cell.
