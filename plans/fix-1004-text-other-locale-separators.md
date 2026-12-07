# TEXT with another locale's separators (#1004)

Part of #680, row 17 of the f3ca663e census ranking.

## Recorded behaviour (Mac en-US, Mac ja-JP, Win ja-JP)

- `TEXT(-1234.5,"#.##0,00")` is `-1234.5000`. The `.` is the point. The comma among the decimals is dropped. The `#` right after the last nonzero decimal writes nothing, though `0` placeholders follow.
- `TEXT(-1234.5,"# ##0,00")` is `- 1,235`. The comma between integer placeholders groups thousands. The space stays where it stands, and the separator goes between the digits.

## Changes (`src/engine/numberLayout.ts`, pure)

1. A comma after the point with a decimal placeholder after it is dropped. Before, it scaled by a thousand. A comma after the last placeholder still scales (`#,##0.0,`).
2. Decimal fills: a zero at or after the last nonzero decimal digit writes nothing under `#` and a space under `?`, wherever it stands (`0.0#0` writes 1.5 as `1.50`). Before, a later `0` placeholder made the zeros before it show.
3. Grouping with text between integer placeholders is no longer refused. The digits are grouped as one run, as adjacent placeholders group them. Each placeholder then keeps its own characters, and a separator goes to the placeholder whose digit follows it. So taking the text out leaves what the adjacent placeholders write.

## Left out

- The Win-only `0\:0` case (Mac/Win split, Mac followed).
- A comma that is not grouping, scaling or among the decimals stays the text `,` (formulon drops it). No recording covers this.

## Verification

- census old vs new over every golden calling TEXT or carrying a number format, all four targets.
- old/new differential over generated number format codes; every changed answer explained by the three rules; generator and property kept as a seeded test.
- mutation checks.
