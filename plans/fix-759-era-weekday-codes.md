# fix: Japanese era and weekday codes in TEXT and the cell display (#759, part of #680)

## Goal

Read the date codes `aaa`, `g`, `e` and `r` as Excel ja-JP does, in TEXT and in a cell's display format. The engine follows ja-JP where en-US and ja-JP disagree (decided on #680), so en-US recordings of these codes stay unmatched.

## Rules

- `aaa`: the short Japanese weekday (`月`). `aaaa` and longer: the full one (`月曜日`). `a` and `aa` stay text.
- `g`: the era initial (`M T S H R`). `gg`: its first kanji (`明 大 昭 平 令`). `ggg` and longer: the full era name.
- `e`: the year of the era. `ee` and longer: padded to two digits.
- `r`: `ee`. `rr` and longer: the full era name, then `ee`.
- Eras start on 1868-10-23 (Meiji), 1912-07-30 (Taisho), 1926-12-25 (Showa), 1989-01-08 (Heisei) and 2019-05-01 (Reiwa). The era's first year is 1. Excel's serial 0 (1900-01-00) and the phantom 1900-02-29 fall in Meiji 33.
- `G/標準` stays General: the date reader declines it, as today. Other `G/…` words are era codes followed by text, as ja-JP reads them, so TEXT refuses them only where that date reading fails (beside a `[DBNum]`, which the date reader does not read yet).

## Design

- New pure module `src/engine/japaneseEra.ts`: the era of a calendar day, and the era and weekday text at a width.
- `textDateFormat.ts` reads `aaa`, `g`, `e`, `r` as new token kinds and renders them through that module.
- `cellFormatCode.ts` counts an era or weekday token as a date part.
- `formatCodeRefusal.ts` refuses a `G/` word other than `G/標準` only when the date reader declines its section.

## Out of scope

`[DBNum]` numerals, localized colour names, `[$-…]` locale codes (including `x-gannen`), the `*` fill, full-width code characters, and the 1904 date system.

## Verification

- Census old vs new over every golden: recorded ja-JP cases newly matching, none that matched before failing.
- Differential over generated serials and codes for TEXT and the cell display: every changed answer explained by these rules; generator and property kept as a test.
- Browser: a cell formatted `ggge年m月d日 (aaa)` in the demo.
