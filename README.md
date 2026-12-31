# @gui-chat-plugin/spreadsheet

[![npm version](https://badge.fury.io/js/%40gui-chat-plugin%2Fspreadsheet.svg)](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet)
[![scoria](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/receptron/GUIChatPluginSpreadsheet/badges/scoria.json)](https://github.com/receptron/GUIChatPluginSpreadsheet/actions/workflows/scoria.yml)

A spreadsheet plugin for chat hosts that speak [gui-chat-protocol](https://github.com/receptron/gui-chat-protocol), such as [MulmoChat](https://github.com/receptron/MulmoChat) and [mulmoclaude](https://github.com/receptron/mulmoclaude). An agent builds a workbook with one tool call (`presentSpreadsheet`), changes a saved one with edit ops, and reads back what it calculates; a person works on the same workbook on a card, with formulas, formats, and the editing habits of Excel and Google Sheets.

## What sets it apart

Excel and Google Sheets are made for a person at the grid. This plugin is made for an agent and a person sharing one workbook, and its formulas reach past both:

- **Analysis as pandas, scipy and statsmodels compute it.** Table functions in pandas' terms (`GROUPBY`, `PIVOTBY`, `MERGE`, `MERGEASOF`, `DESCRIBE`, `VALUECOUNTS`, `CORRMATRIX`), statistics and tests from scipy, survival analysis (`KAPLANMEIER`, `COXPH`), multivariate analysis and clustering (`PCA`, `KMEANS`), signal processing (`FFT`, `BUTTER`, `WELCH`), linear and mixed-integer programming (`LINPROG`, `MILP`), each answering as the Python function its section names. See [Functions](https://github.com/receptron/agentcalc/blob/main/docs/functions.md).
- **Time series.** Rolling and expanding windows over counts or durations (`ROLLING`, `EWM`), resampling to a calendar (`RESAMPLE`), shifts and running totals by group (`SHIFT`, `CUMSUM`), seasonal decomposition (`STL`, `MSTL`), `ARIMA` and `ETS` forecasts, and stationarity and causality tests (`ADFULLER`, `GRANGER.TEST`). See [Time series](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#time-series).
- **Regression.** `OLS` and `WLS` with statsmodels' summary and robust errors, instrumental variables and panel fixed effects (`IV2SLS`, `PANELOLS`), `LOGIT`, and penalized regression. See [Functions](https://github.com/receptron/agentcalc/blob/main/docs/functions.md).
- **Google Sheets' formulas beside Excel's.** `QUERY`, `FILTER`, `UNIQUE`, `SPLIT` and `ARRAYFORMULA` next to `XLOOKUP`, `LET` and `LAMBDA`, dynamic arrays that spill, and structured references to tables. See [Supported Functions](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#supported-functions).
- **Edit ops.** An agent changes a saved workbook in place: set cells, sort (by values, a custom order or cell colour), fill, move, insert and delete rows and columns, find and replace, remove duplicates, split a column, add and rename sheets, each applied whole or not at all, with a reply that says what changed and what it changed downstream. See [Edit ops](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/edit-ops.md).
- **Round trips.** Open `.xlsx`, `.xlsm`, `.xls` and `.ods` files and download `.xlsx` with formulas, styles, tables, pivots, validation and protection kept, or `.ods` with formulas, formats, merges and layout; import CSV, TSV, fixed-width text, JSON, JSON Lines and Parquet; write CSV, JSON, `.xlsx` and `.ods` files from a call. See [Import and export](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/import-export.md).
- **Answers an agent can check.** A reply can explain a formula, trace its precedents and dependents, run goal seek, a solver, what-if tables and Monte Carlo simulations, audit the formulas as Excel's error checking does, and profile the data. See [Workbook features](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#workbook-functions).
- **The engine on its own.** The calculation engine is its own package, [agentcalc](https://github.com/receptron/agentcalc), which runs without the plugin in a browser, a worker or Node. See [Using the engine](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/engine.md).

## Documentation

- [API reference](https://receptron.github.io/GUIChatPluginSpreadsheet/): every export of `@gui-chat-plugin/spreadsheet` and `@gui-chat-plugin/spreadsheet/vue`, built from the source by `yarn docs`. The engine's exports (`./engine`) are agentcalc's, in [its API reference](https://receptron.github.io/agentcalc/).
- [Functions](https://github.com/receptron/agentcalc/blob/main/docs/functions.md): every function by category, then the analysis sections. [Supported Functions](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#supported-functions), [Formulas that answer a table](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#formulas-that-answer-a-table), [Tables and structured references](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#tables-and-structured-references), [Names and LAMBDA](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#names-and-lambda), [Random numbers](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#random-numbers), [Time series](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#time-series), [Survival analysis](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#survival-analysis), [Fourier transform and periodogram](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#fourier-transform-and-periodogram), [Digital filters](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#digital-filters), [Spectral analysis](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#spectral-analysis), [Symbolic derivative, antiderivative and Taylor coefficients](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#symbolic-derivative-antiderivative-and-taylor-coefficients), [Integration and gradient](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#integration-and-gradient), [Calculus on a LAMBDA](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#calculus-on-a-lambda), [Minimisation on a LAMBDA](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#minimisation-on-a-lambda), [Linear and mixed-integer programming](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#linear-and-mixed-integer-programming), [Linear algebra](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#linear-algebra), [Multivariate analysis](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#multivariate-analysis), [Clustering and distances](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#clustering-and-distances), [Graphs over an edge list](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#graphs-over-an-edge-list), [Penalized regression](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#penalized-regression), [Polynomials](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#polynomials), [Differential equations](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#differential-equations).
- [Workbook features](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md): what a workbook holds besides its cells, as Excel saves it, and what a reply can work out from it. [Working on the card](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#working-on-the-card), [Cell styles](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#cell-styles), [Rich text](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#rich-text), [Merged cells](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#merged-cells), [Conditional formats](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#conditional-formats), [Notes on cells](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#notes-on-cells), [Data validation](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#data-validation), [Sheet layout](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#sheet-layout), [Sheet protection](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#sheet-protection), [Tables and defined names](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#tables-and-defined-names), [Pivot tables](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#pivot-tables), [Filter views and slicers](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#filter-views-and-slicers), [Data tables](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#data-tables), [Scenarios](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#scenarios), [Workbook functions](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/workbook-features.md#workbook-functions) (a workbook's own functions, and the reply's explain, goal seek, solver, simulation, audit and profile).
- [Import and export](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/import-export.md): [Download to Excel](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/import-export.md#download-to-excel), [Open an Excel or OpenDocument file](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/import-export.md#open-an-excel-or-opendocument-file), [CSV and TSV](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/import-export.md#csv-and-tsv) (with fixed-width text and the workbook locale), [JSON and JSON Lines](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/import-export.md#json-and-json-lines), [Parquet](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/import-export.md#parquet).
- [Edit ops](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/edit-ops.md): changing a saved workbook in place, one section per op.
- [Using the engine](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/engine.md): [Package Exports](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/engine.md#package-exports) and the engine, [agentcalc](https://github.com/receptron/agentcalc).
- [ChangeLog](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/ChangeLog.md) and the engine's [API report](https://github.com/receptron/agentcalc/blob/main/docs/engine.api.md).

## Important: SheetJS Dependency

> **Note:** This package uses [SheetJS](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/) for Excel file export and import.
> SheetJS is **not installed from npm**, but directly from the official SheetJS CDN:
>
> ```
> https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz
> ```
>
> See [SheetJS Installation Guide](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/) for details.
>
> The build bundles it, so a host installs nothing for it.

## Installation

```bash
yarn add @gui-chat-plugin/spreadsheet gui-chat-protocol
```

> `gui-chat-protocol` is a peer dependency (`^2.4.0`) — install it alongside the plugin; the host application provides the runtime and this plugin only declares the compatible range.

> The package runs on an ES2023 runtime: Node 22 or later, Chrome 110, Safari 16, Firefox 115 or later. It uses ES2023's array methods (`toSorted`, `toReversed`) as they are, with no polyfill.

> Before reading a workbook, each compressed part is unpacked with the runtime's `DecompressionStream` up to the size its zip directory declares. Where that decompressor does not reject bytes after a part's compressed stream (Node 22 and early Node 24 releases do not; later releases do), such a part passes this check; the unpacked size is bounded either way.

## Usage

### Vue Implementation (for MulmoChat)

```typescript
// In src/tools/index.ts
import SpreadsheetPlugin from "@gui-chat-plugin/spreadsheet/vue";

const pluginList = [
  // ... other plugins
  SpreadsheetPlugin,
];

// In src/main.ts
import "@gui-chat-plugin/spreadsheet/style.css";
```

### Core Only (Framework-agnostic)

```typescript
import { pluginCore, TOOL_NAME } from "@gui-chat-plugin/spreadsheet";
```

## Saving workbooks (host integration)

The plugin works in two modes, chosen by what the host passes to `execute`:

- **With `files.artifacts`** (the gui-chat-protocol runtime capability): the workbook is written to `artifacts/spreadsheets/YYYY/MM/<id>.json` and `data.sheets` holds that path. The View reads and saves it through `useRuntime().dispatch`, so cell edits land in the same file and the model can read them back from it.
- **Without it**: `data.sheets` holds the workbook itself, and edits are reported through `updateResult` only.

The View sends two dispatch calls:

| `kind`            | other args                       | result                                                                                    |
| ----------------- | -------------------------------- | ----------------------------------------------------------------------------------------- |
| `loadSpreadsheet` | `path`                           | `{ data: { sheets, version } }`                                                           |
| `saveSpreadsheet` | `path`, `sheets`, `baseVersion?` | `{ data: { sheets: path, version } }`, or `{ data: { sheets, version, conflict: true } }` |

`path` must be a `.json` file under `artifacts/spreadsheets/`.

`version` is the SHA-256 of the file's text. The View saves with the `baseVersion` of the sheets it shows, and the save is written only while the file still has that version. When an agent or another View wrote the file in between, nothing is written: the answer carries the file's current `sheets` and `version` with `conflict: true`, and the View asks the user to keep that version or save their edit over it. A save without `baseVersion` is written unconditionally, as before. Saves of one file through the plugin are serialized, so two Views cannot both pass the check; a write that bypasses the plugin can still land between a save's check and its write, because `files.artifacts` has no compare-and-write.

A host that routes the View's `dispatch` to the plugin's own `execute` (as MulmoTerminal does) needs nothing more: `pluginCore.execute` tells the two calls apart by `kind`. A host with its own dispatch route can call `executeSpreadsheetDispatch(files.artifacts, args)` after checking `isSpreadsheetDispatchArgs(args)`.

The View must be rendered inside the host's `PLUGIN_RUNTIME_KEY` provider to load or save a saved workbook; it also takes the UI language from that runtime (`en`, `ja`, `de`, `es`, `fr`, `ko`, `pt-BR`, `zh`, falling back to English).

### Editing a saved workbook in place

With `files.artifacts`, an agent changes a saved workbook in place with edit ops (`set`, `sort`, `fill`, `move`, `insertRows`, `replace`, `removeDuplicates` and more), applied whole or not at all, and the reply says what changed. Every op, its fields and the reply are in [Edit ops](https://github.com/receptron/GUIChatPluginSpreadsheet/blob/main/docs/edit-ops.md).

### Datasets with a description

The tool's `data` argument keeps a CSV or TSV file the user gave as a dataset: `{"import": "artifacts/uploads/sales.csv"}` copies it into `artifacts/data` beside a description (`sales.csv.gcmeta.json`, receptron/gui-chat-protocol#57) of how it reads, inferred and not yet confirmed. `{"show": {"id": "…", "path": "artifacts/data/sales.csv"}}`, with the id and path an import or a list gave, gives a dataset's description and whether its files still match it, and `{"list": "artifacts/data"}` lists the descriptions in a folder. A `data` call makes no workbook. Its result's `dataRefs` (gui-chat-protocol 2.4) names the dataset by ref: an import's as `"output"`, a show's as `"input"`; a listing names none.

Writing a description needs the host's `files.artifacts` to have gui-chat-protocol's `FileOps.writeIf(rel, content, expect)`: a conditional write the host makes atomic, which writes only when the stored file's SHA-256 is the one expected (or the file is absent, for `"absent"`) and otherwise rejects with an error named `WriteConflictError` (the protocol's class, or the host's own with that name). Any other rejection stops an import instead of trying the next free name. Without `writeIf`, `import` fails and `show` and `list` still work. Paths are bounded so replies stay bounded: a listed folder of at most 1024 characters, and file names of at most 255, as common file systems keep them. An import is refused, writing nothing, when a name it may store — numbered as its last free-name attempt, with the description's suffix — would be over 255 UTF-8 bytes in any spelling a host may store it under (compatibility and case mapping can lengthen it), so the data is never kept without its description. Like every reader of `files.artifacts`, it assumes the bytes `readBytes` returns stay as they are once returned, not a view into a buffer the host reuses for later reads.

## Upgrading from 2.x

3.0.0 changes what a host receives, so it is a major release:

- `SpreadsheetToolData.sheets` is `SpreadsheetSheet[] | string`. With `files.artifacts` the tool returns the saved file's path instead of the workbook, so code that reads `data.sheets` as an array has to handle the path (or load it with the `loadSpreadsheet` dispatch).
- `pluginCore.execute` also accepts `SpreadsheetDispatchArgs`.
- The `gui-chat-protocol` peer is `^2.3.0`, and the package no longer bundles it: the host's copy is used.
- Cells may hold a boolean `v`, and stored workbooks may contain bare values, `null` gaps and `{}` cells (`StorableCell`).

## Development

```bash
# Install dependencies
yarn install

# Start dev server (http://localhost:5173/)
yarn dev

# Build
yarn build

# Type check (src, demo, and tests through tsconfig.tests.json)
yarn typecheck

# Lint
yarn lint

# API reference into api-docs/ (a missing doc comment fails it)
yarn docs
```

## Test Prompts

Try these prompts to test the plugin:

1. "Create a budget spreadsheet with income and expenses columns"
2. "Make a multiplication table from 1 to 10"
3. "Create a spreadsheet to track monthly sales with SUM totals"

## License

MIT

## Related

- Protocol spec: [gui-chat-protocol](https://github.com/receptron/gui-chat-protocol)
- Reference implementations using this protocol: [mulmoclaude](https://github.com/receptron/mulmoclaude) · [MulmoChat](https://github.com/receptron/MulmoChat)
