# feat: SHIFT and RANKS from pandas (#639)

Part of #551: pandas operations an analysing agent reaches for that the sheet lacked.

- `SHIFT(values, [periods], [fill_value])`: pandas `shift`. Reads the row or column as FILLNA does (any cell kept), so text and errors move too. periods defaults to 1, negative looks ahead, a fraction is `#NUM!`; points with nothing at that distance take fill_value, `#N/A` when left out.
- `RANKS(values, [method], [ascending])`: pandas `rank(method, ascending, na_option="keep")` over the whole series. Methods average (default) / min / max / first / dense, any case; ascending TRUE by default as pandas. A blank or `#N/A` ranks `#N/A` and takes no position; text or a logical is `#VALUE!`; another error answers. Named RANKS so it does not collide with Excel's RANK, which ranks one number, descending by default, with no first or dense rule.

Files: `src/engine/functions/series-order-math.ts` (pure rules), `series-order.ts` (arguments, registration), `tests/engine/test_seriesOrder.ts` (pandas answers with the command in the header; a generated check against each method's definition; SHIFT by p then −p), README Time series section and Statistical list.
