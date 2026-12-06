# D-function field names and criteria headers match as `=` matches text

Part of #680 (row 3), #779.

## Problem

Mac Excel 365 (ja-JP and en-US) finds a database function's field, and the column a criteria header names, by comparing the labels as `=` compares text. The engine compares them lower-cased only:

- `DSUM(A1:B3,"ＳＡＬＥＳ",…)` with the header `Sales` is 300; the engine answers #VALUE!.
- `DSUM(A1:B3,"ｳﾘｱｹﾞ",…)` with the header `ウリアゲ` is 300, and the field `ふるーつ` finds the header `フルーツ`.
- A criteria header `ＦＲＵＩＴ` names the column `Fruit`, and `ふるーつ` names `フルーツ`.
- A criteria header `ﾌﾙｰﾂ` does not name `フルーツ` (the half-width `ｰ` is no vowel), as `"ﾌﾙｰﾂ"="フルーツ"` is FALSE.

## Approach

- `sameLabel` in `functions/database-math.ts` (the pure rules of the database functions) compares with `compareText`, the comparison `=` uses, instead of lower-casing. `fieldColumn` and `criteriaColumn` both read through it.
- Win ja-JP records the labels kept apart by width and kana: a locale variant, as in #690 and #779.

## Verification

- The recorded Mac ja-JP dfunc_kana_folding_probes cases as a test, and `sameLabel` in both directions.
- Generated property: `sameLabel` agrees with `compareText(…)===0` and is symmetric; for ASCII labels it agrees with the previous lower-cased comparison.
- Census old against new over every recorded case.
