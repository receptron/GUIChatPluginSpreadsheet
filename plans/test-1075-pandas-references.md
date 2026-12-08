# test: generated pandas references for the series, table-summary and column-profile functions (#1075)

Part of #551 (items 2, 3 and 6, already on main). The engine's pandas-style functions are checked against a few hand-picked pandas answers; this adds a comparison over generated inputs, pandas itself as the independent reference.

Each area gets a generator (fixed seed, pandas pinned in its `uv` header, run with `uv run` or `python3`) whose output is committed as a fixture, and a test comparing every case:

| generator                                          | fixture                         | test                                         |
| -------------------------------------------------- | ------------------------------- | -------------------------------------------- |
| `tests/tools/generate_series_fill_reference.py`    | `series-fill-reference.json`    | `tests/engine/test_seriesFillReference.ts`   |
| `tests/tools/generate_table_profile_reference.py`  | `table-profile-reference.json`  | `tests/engine/test_tableProfileReference.ts` |
| `tests/tools/generate_column_profile_reference.py` | `column-profile-reference.json` | `tests/core/test_columnProfileReference.ts`  |

Fixtures live in `tests/engine/fixtures/` and load through `tests/engine/pandasReference.ts` (added for the binning reference in #1071), which gains a table form of its helper.

Documented differences are encoded, not hidden: NaN where pandas has nothing to divide by must be an error in the engine (any code; the specific codes are pinned in the existing unit tests); VALUECOUNTS' texts are lower-case only (the engine groups text without regard to case); the column profile's columns hold no logicals (pandas hashes True as 1).

Proof: a mutation of each rule the references cover (running sum and product, fill direction, interpolation ends and slope, fill value, ranking order, normalisation, method choice, quantiles, mean, distinct key, minimum) fails its reference test. Test-only; no behaviour change.
