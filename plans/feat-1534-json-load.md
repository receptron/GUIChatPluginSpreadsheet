# Load JSON and JSON Lines files into a sheet (#1534)

Part of #1522. An API dump (`.json`, `.jsonl`) cannot be loaded: `csv.file` refuses the extension and no
function parses JSON. A sheet gains `json`, beside `data` and `csv`, flattened as pandas `json_normalize`.

## Shape

`{"name": "Events", "json": {"file": "artifacts/data/events.jsonl"}}`, or `{"text": "…"}`, with optional
`lines` (JSON Lines; default from a `.jsonl` / `.ndjson` file), `sep` (default `.`) and `maxLevel` (pandas
`max_level`). Row 1 holds the column names, then a row per record.

## Rules (ground truth: pandas 3.0.5 `json_normalize`)

- Columns in pandas' order: within a record, plain keys keep their place and nested objects' flattened keys go
  to the end; across records, first appearance. Keys keep their written order even when they look like array
  indices (`"2024"`), which a JavaScript object would move first, so parsing keeps objects as ordered maps.
- A missing key or null is a blank cell (NaN); a text stays text (`"007"`, `"15"`); a list, or an object past
  `maxLevel`, is its JSON text. No columns gives no rows. A record that is not an object or null is refused.
- A JSON document is a list of records or one object; JSON Lines skips blank lines and names a bad line.

## Bounds

As the CSV import: a file under `artifacts/` (`.json`, `.jsonl`, `.ndjson`, checked as the other reads),
the size checked before reading, within the shared import cell and row limits with the reply naming the records left out.

## Files

`orderedJson.ts`, `jsonRecords.ts`, `jsonNormalize.ts`, `jsonCells.ts`, `jsonRequest.ts` (pure), `jsonImport.ts`
(reading), `jsonSchema.ts` (tool schema). Fixtures from `tests/tools/generate_json_normalize_reference.py`.
