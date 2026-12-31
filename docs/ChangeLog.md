# ChangeLog

## @gui-chat-plugin/spreadsheet@6.4.0

### Changed

- **A dataset's description is shown by pages that always go on.** When `data.show` cuts a view, its last line gives the arguments that continue it, `{"part"?, "fieldOffset", "excludeOffset"}` (no `part` for a dataset-wide reading), to send with the same `id` and `path`; it names the next few parts and counts the rest. Exclusions are listed after the fields and paged on their own with the new optional `excludeOffset`, so a long list of either no longer hides the other. `fieldOffset` and `excludeOffset` now apply to the first reading shown only; the readings after it start from their beginning (before, `fieldOffset` applied to every reading). A view of one part names the part after it. To make room so every page at the tool's budget moves on, a page may count paths and member names instead of listing them, leave out the title, summary, notes or a reading's settings (saying so), and list only a few other extension ids with a count. A name a stored description lists as confirmed more than once is shown once (#1880).
- **`data.list` reads a bounded number of description files per page.** A page can come back with no entries and a `next` cursor, meaning the folder goes on past what that page read (#1879).

### Fixed

- **An import could keep the data without its description.** A file name near the length limit left room for the data file but not for `<name>.gcmeta.json`, so the description's write failed after the data was written. `data.import` now refuses, writing nothing, a name whose longest stored form is over 255 UTF-8 bytes (#1883).

## @gui-chat-plugin/spreadsheet@6.3.0

### Added

- **Datasets with a description** (receptron/gui-chat-protocol#57): the tool takes an optional `data` argument, answered alone like `help`. `{"import": "artifacts/uploads/sales.csv"}` copies a CSV or TSV file into `artifacts/data` beside a description of how it reads (`sales.csv.gcmeta.json`), inferred and not yet confirmed; `{"show": {"id", "path"}}` gives a dataset's description and whether its files still match it; `{"list": "artifacts/data"}` lists one folder's descriptions by page. The reply's text for the model is bounded. `SYSTEM_PROMPT` gains one sentence, and the help topic `data` has the rest (#1851). See the README's [Datasets with a description](https://github.com/receptron/GUIChatPluginSpreadsheet#datasets-with-a-description).
- **`ToolResult.dataRefs`** names the dataset a `data` call read (`"input"`, for a show) or produced (`"output"`, for an import), as gui-chat-protocol 2.4.0 defines it (#1856).

### Changed

- **`gui-chat-protocol` `^2.4.0`** as a peer dependency (was `^2.3.0`). Writing a description needs the host's `files.artifacts` to have the protocol's `FileOps.writeIf`, a conditional write the host makes atomic; without it `import` fails and `show` and `list` still work (#1854).
- **agentcalc 1.5.0** (pinned exactly, as before). Among others, `INTEG.TEXT` integrates more forms and `MCD` gives a robust covariance; chains of cells each reading the next reach at least as far as in 1.4.1 again. See agentcalc's [ChangeLog](https://github.com/receptron/agentcalc/blob/main/docs/ChangeLog.md) (#1852).

### Fixed

- **Opening a workbook could unpack far past the unpacked limit.** A small .xlsx or .ods whose zip parts' local headers give no size took memory to gigabytes. Each deflated part is now unpacked up to the size the zip's directory declares before the workbook is read, and a package whose parts do not unpack to exactly that size, or whose headers disagree, is refused (#1858). Where `DecompressionStream` with `deflate-raw` is missing, a workbook with a deflated part is refused.

## @gui-chat-plugin/spreadsheet@6.2.1

### Changed

- **agentcalc 1.4.1.** It fixes accuracy in the standard normal CDF behind `NORM.S.DIST` and its relatives, in `SORTINO` and `SHARPE`, and in `STDEV` / `VAR` and their family at the ends of the double range, where some answers that were errors or zero become numbers.

## @gui-chat-plugin/spreadsheet@6.2.0

### Added

- **`help`**: a call takes topics or function names, such as `["time-series", "XLOOKUP"]`, and the reply gives their guidance. Alone it makes no workbook, and the reply has no `data`: a host that draws a card for every reply should skip one without it (#1818).

### Changed

- **`SYSTEM_PROMPT` is short.** It keeps what every spreadsheet needs and lists the topics; the rest, its wording unchanged, is read through `help` (#1818).

## @gui-chat-plugin/spreadsheet@6.1.0

### Added

- **More cell styles**: a cell's `s` takes `font` (face), `size`, `underline` (`single` or `double`), `strike`, `indent` and `rotate`, and `align` takes `justify`. Each is read from an opened .xlsx, kept in the Excel download and drawn on the card (#1729). See [Cell styles](workbook-features.md#cell-styles).
- **Rich text in a cell**: `runs` style parts of a text cell differently, as in Excel and Google Sheets, through .xlsx opening, the Excel download and the card (#1741). See [Rich text](workbook-features.md#rich-text).
- **Pivot Running Total In, Difference From and % Difference From**: a pivot value takes `showAs` `runningTotalIn`, `differenceFrom` or `percentDifferenceFrom` with `baseField` (and `baseItem` for the differences), drawn by agentcalc 1.2.0. The field editor keeps them, and the Excel download and .xlsx opening carry them (#1490). See [Pivot tables](workbook-features.md#pivot-tables).

### Changed

- **Model guidance** (`SYSTEM_PROMPT`) now names the edit ops, requests, import options and function families added while it was held unchanged: every sentence collected on #1274, merged by family (#1274).
- **A row with a stored height keeps it on the card.** Wrapped text, a line break, a thick or double border and vertical text drew such a row taller; what does not fit is now cut, as Excel cuts it (#1785). Vertical text in such a row sits, and is cut, at the end its vertical alignment names (#1796).
- **agentcalc 1.1.0** (pinned exactly, as before). `@gui-chat-plugin/spreadsheet/engine` gains `describeFunction`. A cell holding only spaces is text, not blank, and brackets around a whole call passed as an argument only group.
- **agentcalc 1.2.0** (pinned exactly, as before). Formulas gain, among others, scipy.special's AIRY, FRESNEL, SICI, SHICHI, DAWSON, ERFINV, ERFCINV, ERFCX, SPHBESSELJ, SPHBESSELY, HERMITE, LAGUERRE, CHEBYSHEVT, CHEBYSHEVU, JACOBIP, GEGENBAUER and GAUSSNODES (part of #1745), IMPUTE by mean, median, most frequent value or nearest neighbours (part of #1726), and MKRON, MCOND, MNULL and MORTH (part of #1744). See agentcalc's [ChangeLog](https://github.com/receptron/agentcalc/blob/main/docs/ChangeLog.md) for the rest.
- **agentcalc 1.3.0** (pinned exactly, as before). Formulas gain, among others, scipy.special's STRUVE (the last of #1745), QUADPROG for convex quadratic programs (part of #1727), INTEG.TEXT, NSUM, NPRODUCT, INVLAPLACE, SPECTROGRAM, CWT, DWT, IDWT, WAVEDEC, WAVEREC, RESAMPLE.POLY, DECIMATE, SURVREG, META.ANALYSIS, PARTIAL.CORREL, CORREL.CI, NGRAMS, TFIDF, POLYFEATURES, SPLINEFEATURES, KFOLD, SCALE, GRAPH.COMMUNITIES, GRAPH.CLUSTERING, GRAPH.CYCLES and GRAPH.BRIDGES. The model guidance lists STRUVE with the other special functions. See agentcalc's [ChangeLog](https://github.com/receptron/agentcalc/blob/main/docs/ChangeLog.md) for the fixes and the rest.
- **agentcalc 1.4.0** (pinned exactly, as before). MINIMIZE and MAXIMIZE take linear constraints, A_ub·x ≤ b_ub and A_eq·x = b_eq, solved by the new method `"slsqp"` (part of #1727); as with scipy's SLSQP, a search can stop short of the minimum without an error, and agentcalc's [function list](https://github.com/receptron/agentcalc/blob/main/docs/functions.md#minimisation-on-a-lambda) names the cases. `SYSTEM_PROMPT` tells the model of the constraints. `PLS` and `CCA` answers can move in their last digits, toward scikit-learn's. A function that reads its argument as a reference, such as `ISREF` or `AGGREGATE`, calculates it once in most cases. See agentcalc's [ChangeLog](https://github.com/receptron/agentcalc/blob/main/docs/ChangeLog.md).
- **An [API reference](https://receptron.github.io/GUIChatPluginSpreadsheet/)** documents every public export. The types `JsonSheet`, `SimulationDistributionName` and `SheetObjectField` are now exported (#1781).
- **From agentcalc 1.2.0:** over a RESAMPLE period with no dates, or a ROLLING duration window with no points under min_periods 0, `PRODUCT` answers 1 and `COUNTBLANK` answers 0, as pandas does; both were `#N/A`.

### Fixed

- **From agentcalc 1.4.0:** a formula such as `=CHOOSE(1,"q"):C5&TRUE>IF(A3:F5,A4,0)` in B3 answered `#REF!` on the card and `#VALUE!` after its .ods download was opened again; it is `#VALUE!` in both (#1813).
- **A chain of whole rows or columns in the .ods download.** `=Sheet2!E6=3:8:2` opened from the .ods file as `=""`: the writer had no spelling for the row left over and kept the cell as its value, and a kept value that was an error was written as empty text. Such a chain is now written as LibreOffice writes it (`[.3:.8]:2`), a formula kept as its value whose answer is an error keeps that error, and an array formula kept as its values keeps each answer in its own cell (#1808). `=(Data!A:B):Data!C`, whose stored text `Data!A:B:Data!C` reads back as a span of sheets, is written as its value in both downloads. See [Import and export](import-export.md).
- **A range with a bracket between its ends in the Excel and .ods downloads.** `=('My Sheet'!D1):B2` was written as `'My Sheet'!D1:B2`, which reads `B2` on My Sheet; the bracket keeps it on the formula's own sheet, so the file's formula answered otherwise. Such a range, whose ends are on two sheets, is now written as its value, as `=B2:'My Sheet'!D1` already was (#1807). See [Import and export](import-export.md).
- **Opening an .xlsx pivot table** whose cache holds a shared item with member properties or tuples inside it (`<s v="A"><x v="0"/></s>`) read each of those as another item, so every later item, and the filters and base items naming them, named the wrong item; such a pivot often opened as its saved values. A prefixed item (`<x:s>`) read as a blank, and a value holding `>` was cut short (#1806).
- **A cell with a line break** on the card put the column letters over the wrong columns, lost its note's mark, and left an extra cell in its row when its column was hidden (#1792).
- **Text that reads as a character code**, such as `test_x0041_`, downloads to Excel as itself; it opened as `testA` (#1801).
- **A 3-D range of one cell in an .ods file**, `[$Data.C2:$Other.C2]`, opens as the cell `Data:Other!C2`, as LibreOffice reads it (#1784).

## @gui-chat-plugin/spreadsheet@6.0.0

The calculation engine is now its own package, [agentcalc](https://github.com/receptron/agentcalc), and this plugin depends on it (#1554). Formulas answer as in 5.9.x, except that binomial, Poisson and incomplete-gamma probabilities can differ in their last digits: agentcalc re-implements them from the papers (Loader 2000, Temme 1979). Engine work continues in the agentcalc repository, and the function list, the engine guide and the API report now live there.

### Added

- **.ods export**: download the workbook as OpenDocument, or write `.ods` files from a call, with formulas, formats, merges and layout (#1748).
- **Sort by a custom order or by cell colour**, per sort level (#1750).
- **Parquet import**: a sheet can give `parquet: { file }` in place of `data`, read with hyparquet, which is loaded only when a Parquet file is opened (#1761). See [Import and export](import-export.md#parquet).

### Migrating from 5.x

- **`@gui-chat-plugin/spreadsheet/engine` and `/engine/custom-functions` keep working.** They re-export `agentcalc` and `agentcalc/custom-functions`, with the same names and types. A project that only calculates can depend on `agentcalc` directly and drop the plugin:
  - `import { calculateWorkbook } from "@gui-chat-plugin/spreadsheet/engine"` becomes `import { calculateWorkbook } from "agentcalc"`.
  - `import { loadCustomFunctions } from "@gui-chat-plugin/spreadsheet/engine/custom-functions"` becomes `import { loadCustomFunctions } from "agentcalc/custom-functions"`.
- **`agentcalc` is now a dependency, pinned to exactly the version this release was built against** (`1.0.0`), because the plugin uses agentcalc's internal modules, which agentcalc's semantic versioning does not cover. A project that depends on `agentcalc` directly as well should take the same version, so the host resolves one copy. QuickJS comes with it, so the plugin no longer lists QuickJS itself. A bundler that inlined the plugin's engine now resolves `agentcalc` from `node_modules`.
- **One copy of `agentcalc` per host.** The plugin's entries and any direct use of `agentcalc` share one function registry when the host resolves a single `agentcalc`. A workbook's custom functions loaded through either are seen by a calculation through the other, provided both use the same module format.
- **The bundles are smaller.** `core`, `vue` and the engine entries no longer carry the engine's code.

## @gui-chat-plugin/spreadsheet@5.9.0 — 2026-12-09

The card becomes a workbook editor: open an .xlsx or CSV file, undo and redo, find and replace, add and reorder sheets, merge cells, and give cells styles and conditional formats. Pivot tables are workbook objects that GETPIVOTDATA reads, and agents get what-if data tables. Statistics grows into hypothesis tests, OLS and logistic regression, and more pandas functions. A number written as text is now one number everywhere. Most of the rest are answers that now match Excel's recorded ones, including Mac ja-JP Excel's text, dates and codes. *Changed behaviour* lists what a workbook can notice.

### Added

- **Open files**: an .xlsx file opens as a workbook (#1134), and CSV and TSV import and export (#1125).
- **Editing in the View**: undo and redo of cell edits (#1164), find and replace (#1211), and adding, renaming, deleting and reordering sheets from the tab bar (#1167). Inserting or deleting rows or columns moves every reference (#1162), and conditional formats with them (#1173). A formula typed with its leading `=` is stored as written (#726).
- **Formatting**: cell styles and number-format colours (#1135), conditional formats (highlight rules, colour scales and data bars, #1152), merged cells drawn as one and kept in the Excel download (#1174), and Japanese colour names such as `[赤]` and `[色n]` (#837).
- **Pivot tables** as workbook objects, with GETPIVOTDATA (#1181), a function per value field (#1198) and report filters (#1201). They move with inserted and deleted rows and columns and with sheet renames (#1195).
- **What-if data tables** for agents (#1160).
- **Statistics**: CORREL.TEST for Pearson, Spearman and Kendall (#1119); an OLS summary, OLS.RESID and VIF (#1122); KRUSKAL.TEST, LEVENE.TEST, BARTLETT.TEST, FISHER.TEST, TTEST.1SAMP and TUKEY.HSD (#1156); LOGIT and LOGIT.PREDICT (#1158).
- **pandas**: DROPNA and DUPLICATED (#1159). GROUPBY and PIVOTBY take several aggregations at once (#1124).
- **Google Sheets**: IMLOG, IMTANH and IMCOTH (#1150), and ISDATE, ISEMAIL and ISURL (#1154).
- **ISO 8601 timestamps and time zones**: ISO.TODATE and TZ.CONVERT (#1157).
- **Data profile** names duplicate data rows (#1185).
- **Model guidance** names the Google Sheets functions (#1073) and the pandas-style analysis functions (#1117).

### Changed behaviour

- **A number written as text** (#1187): `"15"`, `"1,200"` and `"25%"` are entered as the number formulas read, in the format that shows them as written. The grid, `explain`, the profile and the downloads agree with formulas. A code (`007`, an ID with more digits than a number keeps) and text in the Text format (`@`) stay text, and formulas read them as text. The reply's note about numbers written as text is gone.
- **Reading text as numbers, dates and times** follows Excel (#690, #765, #771, #777, #783, #797, #839, #1003, #1123): currency and percent signs, comma groups, mixed fractions, month-name and numeric-month dates, and other scripts' digits.
- **Japanese Excel**: Japanese text compares as Mac ja-JP Excel does (#784). Also era and weekday codes (#768), `[DBNum1]`–`[DBNum4]` (#773), `G/標準` (#826), locale tags and calendars (#844, #935, #960, #1007, #1008), CODE and CHAR by JIS X 0208 and cp932 (#828, #834, #840), the B functions' widths (#901), ASC (#902), TRIM of U+3000 (#895), DOLLAR's yen form (#943), and GROUPBY and PIVOTBY labels (#1036).
- **Blank cells and blank array elements** read as Excel reads them across arguments, arrays, lookups, criteria, aggregates, database functions and LAMBDA helpers (#679, #758, #838, #903, #926/#934, #948, #974, #975, #976, #981, #983, #985, #1041, #1062, #1076, #1131, #1148, #1177, #1206).
- **Lookups**: answers match Excel's recorded answers (#701), a number never pairs with number-like text (#742), and INDEX, XLOOKUP, TAKE and DROP answer references (#892, #904, #1147). VLOOKUP and HLOOKUP read arguments in Excel's order (#818). INDEX takes one index on a 2-D table (#823) and a value as a 1×1 table (#849).
- **Criteria and database functions**: a logical or error criterion matches the cells holding it (#695, #1020). A formula's `""` is empty text (#745). Ordering and `<>` against a number compare number cells only (#1045). Wildcards skip error cells (#979), and `~` escapes as Excel does (#1011). Also field names and headers (#796, #810, #1058), and a criterion holding its own formula (#754).
- **References and the formula grammar**: range chains (#835, #1037, #1050), 3-D and sheet-qualified spans (#1044, #1055/#1063, #1064/#1065), spaces beside `:` (#931), values and brackets beside `:` (#1009, #1018, #1023), trim ranges (#851), whole references across sheets (#763, #817), INDIRECT R1C1 wrapping (#720), sheet names in other scripts (#864), and LET and LAMBDA names (#873).
- **Numbers**: 15 significant digits in literals and comparisons (#836, #862), cancellation snapped to 0 (#825, #843), subnormals flushed (#730, #735, #886, #956), number-to-text coercion (#716), the General display (#740), and the display of a number code (#1170).
- **Functions**: AGGREGATE (#688), TEXT (#689, #814, #816, #854, #870, #877), the financial functions (#694, #696, #703, #761, #990), dates (#683, #715, #884, #1035, #1078), complex numbers (#712, #869, #1027), LAMBDA (#714, #799, #878, #1031), function errors and their order (#736, #872, #891, #1051, #1059), TEXTSPLIT and its kin (#775), REGEX (#699), CONVERT (#885, #991), and many single functions (#682, #700, #704, #709, #711, #721, #727, #728, #731, #732, #760, #762, #764, #766, #767, #769, #782, #786, #790, #792, #793, #794, #812, #813, #848, #853, #858, #859, #867, #874, #880, #889, #896, #907, #911, #919, #993, #995, #996, #997, #1006, #1010, #1015, #1017, #1022, #1025, #1032, #1043, #1049, #1053, #1060, #1067, #1074, #1144).
- **Excel files**: the download decides its formulas with an Excel-grammar parser (#1138), and legacy .xlsx formulas open with implicit intersection (#1200). Rule formulas use the shared reference reader (#1189).
- **The View**: a drawn cell past the end of a short row can be edited (#1214).

### Faster

- Criteria, COUNTBLANK, database functions, SORT, matrix functions, SUMPRODUCT and FILTER over a range covering most of the sheet answer at once (#684, #744, #750, #842, #977, #1126, #1137, #1151, #1155). This closes #676.
- Ordering criteria are answered from a sorted index (#1146). Only the spill candidates that can reach a read are walked (#1120). Range reads are kept for the rest of a calculation (#1072). One-value arguments are read before a data range is scanned (#806). The runaway guard reads empty alternatives correctly (#804).

### Internal

- Import cycles broken and scoria, oxlint, jscpd and knip findings cleared (#916, #917, #918, #920, #923, #929, #930, #933, #939, #941, #942, #945, #947, #950, #963, #965, #969, #971). Large modules split (#954, #955, #958, #959, #961, #966). The sheet and range-chain passes read the evaluator's literals as literals (#1190). Coverage files merged one at a time so scoria's report fits the heap (#1193).
- Tests: generated date and boolean tests (#692, #738, #795, #815, #1216), generated pandas references (#1115), and the generated LOGIT and CORREL.TEST properties on separated or constant data (#1213, #1215). THIRD_PARTY_NOTICES lists the LENB table and the Formulon and IronCalc test material (#910).

npm: [`@gui-chat-plugin/spreadsheet@5.9.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/5.9.0)

## @gui-chat-plugin/spreadsheet@5.8.0 — 2026-12-06

More of pandas joins as formulas (SHIFT, RANKS, DROPDUPLICATES, MELT, MERGE), and Google Sheets' ARRAYFORMULA. Download to Excel now writes typed cells and formulas instead of text. Text compares as Excel compares it, including full and half width and kana, and GROUPBY and PIVOTBY lay out their results as Excel recorded them. Many smaller answers now match Excel: empty and near-whole arguments, operators over text, -0, and formulas Excel refuses. Lookups and criteria over ranges that hold formulas are indexed, and an aggregate over a range covering most of the sheet no longer runs out of memory. *Changed behaviour* lists what a workbook can notice.

### Added

- **pandas functions**: `SHIFT` and `RANKS` (#640), `DROPDUPLICATES` and `MELT` (#649), and `MERGE`, a join of two tables with header rows (#657).
- **ARRAYFORMULA** (#663), from Google Sheets: answers its argument, since this engine already evaluates every formula as an array formula.
- **PIVOTBY's relative_to 1–4** (#667): PERCENTOF and two-parameter LAMBDAs get the row, every row, or the parent's total.
- **Download to Excel writes typed cells** (#650): numbers, logicals, text, errors and dates keep their types and number formats. A formula Excel reads as this engine does is written as a formula with its cached answer. Any other formula is written as its answer.

### Changed behaviour

- **Text comparison follows Excel** (#669): `=`, `<`, sorting, UNIQUE, GROUPBY, XLOOKUP and criteria treat full and half width, あ/ア, small kana, half-width voiced kana, ①/1 and case as equal. MATCH, VLOOKUP and wildcard patterns use Excel's character-by-character form (ß≠ss). Accents and distinct kanji still differ.
- **GROUPBY and PIVOTBY layouts** (#648, #658): totals, subtotals, header rows and sort order now match Excel's recorded answers. One example: GROUPBY with total_depth left out shows a grand total alone.
- **Formulas Excel refuses** (#671): `**`, `&&`, `==`, `!=`, a `,` outside brackets and a `;` outside an array constant answer `#ERROR!`. A reference past column XFD or row 1048576 is read as a name (`#NAME?`). A range a function builds past the grid is refused instead of read.
- **Empty arguments** (#665, #668): an Analysis ToolPak function answers `#N/A` for an argument written empty. In AVERAGE, MIN, MAX, COUNT, COUNTA, the STDEV/VAR families and their kin, an empty argument counts as 0. In MODE it answers `#VALUE!`.
- **Whole-number arguments** (#651, #670, #674): a value within 2^-22 of a whole number is snapped to it, then truncated toward zero, as Excel reads it. This applies to ROUND's digit count, INDEX, SEQUENCE, WEEKDAY, TIME, SMALL/LARGE, ADDRESS, TEXTBEFORE/TEXTAFTER, FIXED/DOLLAR, LEFT/RIGHT, FACT, VLOOKUP/HLOOKUP's index, and others.
- **Operators over text** (#654): `="7"%` is 0.07, `=-(B1)` with text in B1 is `#VALUE!`, and unary `+` no longer converts its operand.
- **-0 becomes 0** (#656).
- **General numbers on the card** (#641): a number with no format or `General` shows as an Excel column shows it, in at most 11 characters. The stored value keeps every digit.

### Faster

- COUNTIF-family equality criteria are answered from an index (#653). Lookups and criteria over ranges that hold formulas use the indexes too (#673).
- Formulas skip the off-grid and range-chain rewrites when those could not change them (#675).
- An aggregate over a range covering most of the sheet, such as `=SUM(B2:XFD1048576)`, reads only the cells that exist instead of running out of memory (#677). Some other reads of such ranges are still slow (#676).

npm: [`@gui-chat-plugin/spreadsheet@5.8.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/5.8.0)

## @gui-chat-plugin/spreadsheet@5.7.1 — 2026-12-06

The npm packages 5.4.0 to 5.7.0 shipped a bundle built on 2026-12-02, so none of the changes listed for them since then were in the published code. 5.7.1 is built from the same source as 5.7.0 and carries everything 5.4.0 to 5.7.0 describe.

### Fixed

- **Publishing builds first** (#637): `npm publish` now runs `yarn build` before packing, so the bundle always matches the source being released.

npm: [`@gui-chat-plugin/spreadsheet@5.7.1`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/5.7.1)

## @gui-chat-plugin/spreadsheet@5.7.0 — 2026-12-06

Excel's spill reference `A1#` and implicit intersection `@` now work, Google Sheets' SPARKLINE draws a chart inside its cell, and more Google Sheets functions join: the operator functions, ISBETWEEN, AVERAGE.WEIGHTED, MARGINOFERROR, EPOCHTODATE and the TO_ conversions. The reply to the agent can carry a profile of each sheet and always names numbers written as text. The card filters rows by a column's values and resizes columns. FORECAST.ETS now matches every recorded Excel answer we hold, and regression and variance keep their digits on data far from 0. *Changed behaviour* lists what a workbook can notice.

### Added

- **The spill range reference `A1#` and ANCHORARRAY** (#630): reads the whole spilled range of the formula at `A1`, on the same or another sheet, as Excel does.
- **The implicit intersection operator `@` and SINGLE** (#635): picks the one value in the formula's row or column from a range, or the first value of an array.
- **SPARKLINE** (#625): Google Sheets' chart inside a cell, as a line, bar, column or win/loss chart, with Google's options (`color`, `max`, `ymin`, `rtl`, `empty`, `nan`, …). Other formulas read the cell as empty text. In Download to Excel it stays a formula, since Excel's sparklines are not formulas.
- **Google Sheets functions**: the operator functions `ADD`, `MINUS`, `MULTIPLY`, `DIVIDE`, `POW`, `EQ`, `NE`, `GT`, `GTE`, `LT`, `LTE`, `UMINUS`, `UPLUS` and `UNARY_PERCENT` (#626); `ISBETWEEN`, `AVERAGE.WEIGHTED` and `MARGINOFERROR` (#629); `EPOCHTODATE`, `TO_DATE`, `TO_DOLLARS`, `TO_PERCENT`, `TO_PURE_NUMBER` and `TO_TEXT` (#634).
- **Function names with `_`** (#607), and `ARRAY_CONSTRAIN`.
- **A data profile in the reply** (#622): with the new `profile` argument the reply describes each sheet (used range, header row, row count) and each column (type, blanks, distinct values, formulas, errors, the range of its numbers or dates), and names duplicate headers. It is held to a size limit and says what it cut.
- **Filter** (#623): a column letter's button lists the column's values; unticked values hide their rows on the card only. Find, the selection totals and copy skip hidden rows.
- **Column resize** (#632): drag a column letter's right edge; double-click it to restore the width. Widths stay on the card and are not saved into the workbook.

### Changed behaviour

- **Numbers written as text** (#622): the reply always names cells such as `"42"` or `"1,200"`, which SUM and AVERAGE skip without an error.
- **The view-only sort orders text as Excel does** (#616): `"item 10"` comes before `"item 9"`.
- **GROUPBY with subtotals** (#621) labels its last row `Grand Total`, as Excel's recorded answers do; without subtotals it stays `Total`.
- **SLOPE, INTERCEPT, CORREL, PEARSON, RSQ, STEYX, the COVARIANCE functions, DEVSQ, VAR and STDEV** (#627) keep their digits on data far from 0; FORECAST and TREND may change in their last digit on ordinary data.
- **FORECAST.ETS's season length** (#633) is found as Excel finds it, so answers that used an automatic season can change.

### Fixed

- **FORECAST.ETS** (#628, #631, #633): monthly date timelines are forecast, a single point answers `#DIV/0!`, and an array or range of targets is answered element by element, all ported from formulon's reproduction of Excel (Apache-2.0; see `THIRD_PARTY_NOTICES`). Every FORECAST.ETS answer recorded in formulon's Excel cases now matches.

npm: [`@gui-chat-plugin/spreadsheet@5.7.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/5.7.0)

## @gui-chat-plugin/spreadsheet@5.6.0 — 2026-12-06

Functions from Google Sheets and pandas join Excel's: SPLIT, JOIN, SORTN, FLATTEN and COUNTUNIQUE, and pandas-style CUMSUM, FILLNA, INTERPOLATE, VALUECOUNTS, DESCRIBE, CORRMATRIX, CUT and QCUT, so an agent can profile and clean a table in formulas. The card shows column letters and row numbers, draws error cells as errors and says why, and lets a person select, total and copy a range, find cells and sort the view by a column. Large workbooks calculate much faster, and LINEST, LOGEST, SKEW and KURT keep their digits on data far from 0. *Changed behaviour* lists what a workbook can notice.

### Added

- **Google Sheets functions** (#553, #563): `SPLIT`, `JOIN`, `REGEXMATCH`, `SORTN`, `FLATTEN`, `COUNTUNIQUE` and `COUNTUNIQUEIFS`, as Google's function pages describe them.
- **pandas-style series functions** (#572): `CUMSUM`, `CUMPROD`, `FILLNA` (a value, `"ffill"` or `"bfill"`) and `INTERPOLATE`, checked against pandas.
- **pandas-style table profiles** (#581): `VALUECOUNTS`, `DESCRIBE` and `CORRMATRIX` (Pearson or Spearman), checked against pandas.
- **Binning** (#594): `CUT` and `QCUT`, as pandas `cut` and `qcut`.
- **GROUPBY and PIVOTBY take PERCENTOF** (#601), and any two-argument function such as `LAMBDA(x,y,…)`, which gets the group's values and the whole, as Excel's recorded cases show.
- **Excel functions** (#556, #569, #575, #579): `PERCENTOF`, `TRIMRANGE`, `USDOLLAR`, `ECMA.CEILING`, `HYPERLINK` and `FORECAST.ETS.STAT`.
- **Column letters and row numbers** (#562) above and beside the table, staying in view while it scrolls.
- **Error cells** (#586) are drawn as errors; hovering one says what the code means, its formula, and which cell the error comes from.
- **Range selection** (#588, #592): shift-click selects a rectangle, a status line shows its count, sum, average, minimum, maximum and errors, and copy puts it on the clipboard as tab-separated text.
- **Find** (#596): find cells by their text or formula.
- **Sort** (#602): clicking a column letter sorts the shown rows, as a view only; cells keep their addresses.

### Changed behaviour

- **A date written as text in a formula** (#554): `="2024-01-10"` stays text, and reads as its date only where a number is needed, as Excel's recorded answers show (`=SUMSQ(A1:A1)` of it is 0).
- **`TEXT(x,"General")`** (#580) writes Excel's General form (`0.333333333`, `1.23457E+11`).
- **A TEXT format mixing date codes with digit placeholders** (#595) is `#VALUE!`, as Excel answers: `=TEXT(41181,"mm###")`, and also `"$#,##0.00 USD"`, where `s` and `d` are date codes. Quote such letters (`"0.00 ""USD"""`) to write them as text.
- **DOLLAR with negative decimals** (#569): the rounded number decides the parentheses, so `=DOLLAR(-4,-1)` is `$0` as Excel recorded.
- **LINEST, LOGEST, TREND and GROWTH** (#568, #589): an x far from 0 is judged by its spread, so it is no longer left out as collinear, and the last digits of every answer may change.

### Fixed

- **Speed on large workbooks** (#565, #576, #597): deciding whether a formula's number shows as a date no longer walks the column above it, lookups make each text's comparison key once, and an exact-match VLOOKUP, HLOOKUP, MATCH, XMATCH or XLOOKUP over a range of stored values answers from an index instead of scanning it. Run `yarn bench` to measure.
- **FORECAST.ETS, FORECAST.ETS.CONFINT and FORECAST.ETS.STAT** (#599) fit their model as Excel does, ported from formulon's reproduction of Excel (Apache-2.0; see `THIRD_PARTY_NOTICES`), so far more of Excel's recorded answers match. A target inside the series or between two steps now gets a forecast, and a series shorter than two seasons answers where it was `#NUM!`. Monthly date timelines are still refused (#604).
- **LINEST and LOGEST on x far from 0** (#568) agree with SLOPE, INTERCEPT and RSQ on the same data.
- **SKEW, SKEW.P and KURT** (#591) keep their digits when the mean is far from 0.
- **The mini editor** (#570) opens a bare `"=…"` cell as a formula.

npm: [`@gui-chat-plugin/spreadsheet@5.6.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/5.6.0)

## @gui-chat-plugin/spreadsheet@5.5.0 — 2026-12-04

CONVERT and BAHTTEXT now answer where they were `#NAME?`, and a reference across several sheets (`Jan:Mar!A1`) reads every sheet in it for the functions Excel lists. An error, or a sheet that does not exist, where a function reads a range is now the call's answer rather than a silent 0. A tool call or request the agent got wrong is answered with what was wrong rather than crashing or being dropped. It also fixes a regression in 5.4.0 where `ISERROR(IF(A1>0,B1,C1))` answered the error. *Changed behaviour* lists what a workbook can notice.

### Added

- **CONVERT** (#513): every unit on Microsoft's CONVERT page, with decimal and binary prefixes, checked against answers Excel recorded.
- **BAHTTEXT** (#517): a number written in Thai as baht and satang.
- **References across several sheets** (#520): `=SUM(Jan:Mar!A1)` and the other functions Microsoft lists read the area on every sheet from the first named to the last, in tab order. A sheet at either end that does not exist is `#REF!`; other functions answer `#VALUE!`.
- **Sheet names Excel does not allow** (#541): the reply names each one (`Q1/Q2`, over 31 characters, `Data` beside `data`, …) and the rule it breaks, since Download to Excel fails until they are renamed.
- **Malformed explain, dependents and goalSeek requests** (#542): the reply names the field, the entry and what was expected, and the well-formed entries beside it still run. `A0`, `XFE1` and `A1048577` are answered as not cells.

### Changed behaviour

- **An error where a range is read** (#522, #529): `=COUNTIF(#VALUE!,1)`, `=COUNTIF(NA(),1)` and `=VLOOKUP(1,1/0,1,0)` answer that error, where they were 0 or `#ERROR!`.
- **A range on a sheet that does not exist** (#530): `=SUM(Nope!A1:A2)` is `#REF!`, where it was 0.
- **INDIRECT text whose sheet part is no sheet name** (#526): `=INDIRECT("Jan:Feb!A1")` is `#REF!`, where it was `#ERROR!`.
- **A LET name or LAMBDA parameter that is not allowed** (#534): `r`, `c`, `R1C1`, `A1` and the like answer `#NAME?` wherever they are bound.
- **A cell written as a bare value** (#545): `"=A1+1"` written without `{ v }` calculates, and `"2025-01-03"` reads as a date, as the `{ v }` cell does (so `=ISTEXT` of a bare date text is now FALSE).
- **GCD, LCM and MULTINOMIAL** (#451): text that is not a number, empty text, TRUE and FALSE answer `#VALUE!`, and a blank cell inside a range counts as 0, as Excel's recorded answers show.
- **Sheets the View cannot show** (#537): a sheet whose `data` is not an array of rows, or a row or cell of the wrong shape, is refused with the sheet and the first wrong row or cell named, where it crashed the call or showed an empty sheet. A flat list of cells in place of rows is refused too.

### Fixed

- **A choosing call decided by an error** (#540): `=ISERROR(IF(A1>0,B1,C1))` with A1 an error is TRUE again, as in 5.3.0; ISNA, ERROR.TYPE and ISREF likewise.
- **A loop through a table that spills** (#515, #519): found across sheets and while the table is being calculated, and a formula calculated early no longer keeps an answer from before a table spilled.
- **explain** (#528): a union or a reference across sheets is no longer listed among a formula's parts as `#VALUE!`.
- **CORREL, PEARSON and RSQ of very small data** (#533) keep their value instead of `#DIV/0!`.
- **ODDLYIELD** (#518) is `#NUM!` where no counted day is left before maturity.

npm: [`@gui-chat-plugin/spreadsheet@5.5.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/5.5.0)

## @gui-chat-plugin/spreadsheet@5.4.0 — 2026-12-03

The rest of Excel's engineering, bond, byte-text and information functions now answer where they were `#NAME?`. A reference that IF, CHOOSE, LET, INDEX or brackets hand on is read as that reference, as in Excel, so ROW, ISREF, COUNTIF, MATCH, the range operator and the like answer as they do for the reference written. *Changed behaviour* lists what a workbook can notice.

### Added

- **Bessel and complex-number functions** (#487): `BESSELI`, `BESSELJ`, `BESSELK`, `BESSELY`, `COMPLEX` and every `IM*` function on Microsoft's list.
- **Bond and security functions** (#491): the `COUP*` dates, `PRICE`, `YIELD`, `DURATION`, `MDURATION`, `ACCRINT`, `PRICEMAT`, `YIELDMAT`, `ACCRINTM`, `DISC`, `INTRATE`, `RECEIVED`, `PRICEDISC`, `YIELDDISC`, `TBILLEQ`, `TBILLPRICE` and `TBILLYIELD`, checked against answers Excel recorded.
- **Odd periods and French depreciation** (#494): `ODDFPRICE`, `ODDFYIELD`, `ODDLPRICE`, `ODDLYIELD`, `AMORLINC` and `AMORDEGRC`.
- **Byte-text functions** (#496): `LENB`, `LEFTB`, `RIGHTB`, `MIDB`, `FINDB`, `SEARCHB`, `REPLACEB`, `ASC`, `DBCS`, `JIS` and `PHONETIC`. A character counts two bytes as Excel counts it with Japanese as the default language (`LENB("熊本")` is 4); other text answers as the function without B.
- **CELL and INFO** (#498): `CELL` answers `address`, `col`, `row`, `contents`, `type`, `prefix`, `filename`, `format`, `color` and `parentheses`; `INFO` answers `numfile` and `recalc`. Types nothing here keeps are `#N/A`.

### Changed behaviour

- **A reference handed on by a choosing call** (#493, #511): IF, IFS, CHOOSE, SWITCH and LET answer the reference they choose. `=ROW(IF(TRUE,A5))` is 5, `=SUM(A1:CHOOSE(2,A2,A3))` adds the range, `=COUNTIF(IF(TRUE,A1),">0")` and `=MATCH(3,IF(TRUE,A1),0)` read A1 as written, and `=COUNTA(IF(TRUE,A2:B3))` skips the empty cells.
- **A LET name bound to a reference call** (#497): a name bound to INDEX, OFFSET, INDIRECT, a choosing call or a LET stands for that reference (`=LET(x,INDEX(A1:A5,3),ROW(x))` is 3).
- **INDEX with a row or column of 0** (#508) gives the whole column, row or range to ROW, COLUMN, ISREF, CELL and the like (`=ISREF(INDEX(B2:B4,0,0))` is TRUE).
- **An empty cell INDEX, OFFSET or INDIRECT picks reads as empty** (#510): `=INDEX(A1:A3,3)&"!"` is `!` and ISBLANK is TRUE when A3 is empty; the whole formula still shows 0.
- **A reference in brackets** (#509): `(A3)` is read as A3 written, so `=AVERAGE((A3))` with A3 empty is `#DIV/0!` and `=COUNT((A3),1)` is 1.
- **A range naming its sheet at both ends** (#506): `=SUM(Data!A1:Data!A2)` reads Data's range, with any case and quoting; two different sheets at the ends are `#REF!`. Ranges across several sheets (`Sheet1:Sheet2!A1`) answer as before.

### Fixed

- **A formula between a chain of formulas** (#504): INDEX, OFFSET, LET, INDIRECT or XLOOKUP between formula cells could answer 0 and report a circular reference where there was none.
- **ERF and ERFC near 1** (#490): `ERF(x) + ERFC(x)` is 1 to the last digits.

npm: [`@gui-chat-plugin/spreadsheet@5.4.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/5.4.0)

## @gui-chat-plugin/spreadsheet@5.3.0 — 2026-12-02

The card follows the host's light or dark appearance and reads as a finished product. Engineering, database, financial and workbook-reading functions that were `#NAME?` now work. A circular reference shows `#REF!` across its loop and the reply names it, and several answers now match Excel where they did not. *Changed behaviour* lists what a workbook can notice.

### Added

- **Light and dark appearance** (#484): the card follows the host's `data-appearance` and changes with it, using the host theme's colours where it has them. The first row is a sticky header, numeric cells are right-aligned with tabular figures, the sheet tabs are a segmented control, and the source and mini editors match the theme.
- **Engineering functions** (#476): `BIN2DEC` … `OCT2HEX` (two's complement, 10 characters), `BITAND`, `BITOR`, `BITXOR`, `BITLSHIFT`, `BITRSHIFT`, `DELTA`, `GESTEP`, `ERF`, `ERF.PRECISE`, `ERFC` and `ERFC.PRECISE`.
- **Database functions** (#477): `DAVERAGE`, `DCOUNT`, `DCOUNTA`, `DGET`, `DMAX`, `DMIN`, `DPRODUCT`, `DSTDEV`, `DSTDEVP`, `DSUM`, `DVAR` and `DVARP`, with criteria rows as alternatives and computed criteria.
- **Financial functions** (#475): `VDB`, `FVSCHEDULE`, `PDURATION`, `RRI`, `ISPMT`, `DOLLARDE` and `DOLLARFR`.
- **Functions that help an agent read a workbook** (#483): `FORMULATEXT`, `ISFORMULA`, `ISREF`, `SHEET`, `SHEETS`, `VALUETOTEXT`, `ARRAYTOTEXT` and `ENCODEURL`.
- **Circular references in the reply** (#471): `presentSpreadsheet` names the cells of each loop.

### Changed behaviour

- **Circular references are `#REF!`** (#471): every cell of a loop shows `#REF!`, as Google Sheets does. Before, the cell closing the loop read 0 and the rest calculated from it (`A1 =B1+1`, `B1 =A1+1` gave 2 and 1).
- **Numbers written as text** (#472): a number turned into text is written as Excel's General writes it, at most 15 significant digits and `1E+21` form (`=0.1+0.2&""` is `0.3`, `=LEN(0.1+0.2)` is 3).
- **Aggregates skip text inside an array or a range** (#449), numeric text included, as Excel does (`=SUM({"100",100})` is `100`). Text written directly as an argument is still read as its number.
- **TRIM removes only the space character** (#473): the non-breaking space, tabs, the full-width space and line breaks are kept.
- **XLOOKUP checks its arrays' shapes** (#469): arrays whose shapes do not fit are `#VALUE!` (`=XLOOKUP(5,A1:A5,A1:A4)`), where it answered from them.
- **What a choosing call answers** (#455, #456, #462): an empty cell chosen by IF, IFS, IFERROR, IFNA, CHOOSE, SWITCH or LET reads as empty, as the cell written directly (`=IF(TRUE,B1)&"!"` is `!`). An aggregate over IF or IFERROR reads the chosen argument as written there (`=SUM(IF(FALSE,B1:B3,TRUE))` is 1), and LET reads as its calculation with its names written in (`=SUM(LET(x,"x",x))` is `#VALUE!`).
- **No spread in a sample of equal values** (#481): `VAR.S`, `F.TEST`, `CORREL`, `SKEW` and the like see no spread when every value is the same, whatever the sum rounds to (`F.TEST` and `CORREL` are `#DIV/0!` there).

### Fixed

- **Arrays in IFS, CHOOSE and SWITCH** (#448, #452, #461): IFS goes element by element over an array in any condition; CHOOSE and SWITCH go element by element over an array index, expression or case value (`=CHOOSE({1,2},B1:B3,A1:A3)` builds the two columns, for a lookup to the left). CHOOSE reads a union with the index it takes (`"2"`, TRUE).
- **Fractions of a second** (#470): date and time codes such as `h:mm:ss.000` and `[h]:mm:ss.00` show them in TEXT and in a cell's display.
- **Sheet names without case** (#486): `=data!A1` reads a sheet named `Data`, in references, ranges and `INDIRECT`.

### Tooling

- One place decides what a choosing function picks (#459); no answer changes.
- A generated date-format property no longer fails on a rounding that carries into the next day (#479).

npm: [`@gui-chat-plugin/spreadsheet@5.3.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/5.3.0)

## @gui-chat-plugin/spreadsheet@5.2.0 — 2026-12-02

An agent can now ask why a cell has its value, which cells read a cell, and which input reaches a target. Union references, optional LAMBDA parameters and function names as LAMBDA arguments work as in Excel. Answers near the largest and smallest numbers, and distributions with huge shapes, keep their value where they overflowed or lost their digits. *Changed behaviour* lists what a workbook can notice.

### Added

- **Explain a cell, for an agent** (#417): `presentSpreadsheet` takes an optional `explain` list of cells. The reply says why each has its value: its formula, the cells it reads with their values, and the value of each top-level part. Without the option the reply is as before.
- **The cells that read a cell** (#421): an optional `dependents` list. The reply names the formula cells that read each one, directly and through other formula cells, each with its value, its formula and the cell it is reached through.
- **Goal seek, for an agent** (#431): an optional `goalSeek` list of `{ cell, value, changing }`. The reply gives the value of the changing cell that makes the formula cell equal the value, as Excel's Goal Seek does, or the closest value found. The workbook is unchanged.
- **ISOMITTED** (#415): an argument written empty in a LAMBDA call leaves its parameter out, and `ISOMITTED` tells it apart (`=LAMBDA(a,b,IF(ISOMITTED(b),a,a+b))(1,)` is `1`).
- **A function's name as a LAMBDA argument** (#409): `=BYROW({1,2;3,4},SUM)`, `=MAP({1,-2},ABS)` and `=REDUCE(0,{1,2,3},SUM)` take the name as Excel's eta-reduced LAMBDA, in MAP, BYROW, BYCOL, REDUCE, SCAN, MAKEARRAY, GROUPBY, PIVOTBY and ROLLING. A name whose function cannot take the arguments is `#VALUE!`.
- **Union references** (#419, #424): `(A1:A2,B1)` is read area by area by SUM, COUNT, AVERAGE, MAX, MIN and the like, and by INDEX's area_num. A union a LET, IF, IFS, CHOOSE or SWITCH call answers is read the same way.

### Changed behaviour

- **Overflow is `#NUM!`** (#411, #416): a function or an arithmetic operator whose answer is past the largest number answers `#NUM!`, where it gave `Infinity` or `#DIV/0!` (`=EXP(1000)`, `=1E300*1E300`). Arithmetic fails operator by operator, the left operand's error first (`=1/0+(-1)^0.5` is `#DIV/0!`).
- **Unions where nothing reads their areas** (#424): `=ROWS((A1:A2,B1))` and `=COLUMNS(...)` are `#REF!`; a formula that is only a union, or a union given to a function that reads one value (`SUMPRODUCT`), is `#VALUE!`.
- **LAMBDA argument count** (#426): a LAMBDA called with the wrong number of arguments is `#VALUE!` where the call is written, so `IFERROR` catches it. Through a name it was `#NAME?`.
- **IFS** (#433): each condition is read as IF reads it. An error there is the answer (`=IFS(NA(),1)` is `#N/A`), text is `#VALUE!`, and a condition with a function call (`AND(...)`) works.
- **Error order over arrays** (#436): an error answered by LET, LAMBDA, MAP, XLOOKUP and other calls read as array operands comes after an error to its left (`=1/0+LET(x,1,NA())` is `#DIV/0!`).
- **Workbook functions** (#440, #443): a body has a length limit, and regular expressions are not available in a workbook function. A literal is reported when the workbook loads, and a pattern built while the function runs is `#VALUE!`. Use `REGEXTEST`, `REGEXEXTRACT` or `REGEXREPLACE` in a formula instead.

### Fixed

- **Statistics near the largest and smallest numbers** (#422, #438, #442): means, medians, deviations, variances, skewness and kurtosis, Z.TEST, and the regression and correlation functions (LINEST, SLOPE, RSQ, CORREL, PEARSON, STEYX and the like) answer their finite value where their own arithmetic overflowed or underflowed (`=AVERAGE(1E308,1E308)` is `1E+308`).
- **Normal and t tails** (#423): near the largest number they answer their limit (`=NORMSDIST(1E308)` is `1`), and the t tail for a huge df follows the normal one.
- **Incomplete gamma and beta** (#418, #435, #446): a tiny second beta shape keeps its small answer; large shapes near the mean answer correctly in BINOM.DIST, GAMMA.DIST, POISSON.DIST, CHISQ.DIST, BETA.DIST and F.DIST (`=POISSON.DIST(1E12,1E12,TRUE)` was `0.9992`); shapes near the largest number answer in BETA.DIST, BETADIST and BETA.INV, and so does BINOM.DIST with a trial count near it.
- **Workbook function loading** (#428): a function that is fine is no longer reported as broken on a slow machine, since its load is bounded by work done instead of the clock.

### Tooling

- `cross-spawn` updated (#407).

npm: [`@gui-chat-plugin/spreadsheet@5.2.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/5.2.0)

## @gui-chat-plugin/spreadsheet@5.1.0 — 2026-12-02

Many more Excel functions, Google Sheets' QUERY, regular expressions and pandas-style series functions, and formulas that answer as Excel does where they used to give a wrong value or an error. Several answers change: *Changed behaviour* lists what a workbook can notice.

### Added

- **QUERY** (#395), as Google Sheets has it: `select` (with `sum` / `avg` / `count` / `max` / `min`), `where`, `group by`, `pivot` on one column, `order by`, `limit`, `offset` and `label`, over a range or a calculated table, spilling its answer. A malformed query is `#VALUE!`.
- **Regular expressions** (#390, #397): `REGEXTEST`, `REGEXEXTRACT` and `REGEXREPLACE`, on JavaScript's regular expressions with common PCRE2 forms written in (`(?i)`, `(?P<name>`, `\A`, `\z`, `\x{..}`). A pattern that does not compile, or that can backtrack without end (`^(a+)+$`), is `#VALUE!`.
- **Series functions, as pandas computes them** (#399, #401): `DIFF`, `PCTCHANGE`, `ROLLING` (any aggregate or one-parameter LAMBDA over each window), `ZSCORE` and `OUTLIERS` (interquartile or z-score rule). Neither Excel nor Google Sheets has them.
- **LAMBDA helpers** (#386): `SCAN` and `MAKEARRAY`.
- **Text** (#217, #272, #314, #375): `CHAR`, `CODE`, `UNICHAR`, `UNICODE`, `CLEAN`, `REPT`, `TEXTJOIN`, `TEXTBEFORE`, `TEXTAFTER`, `TEXTSPLIT`, `FIXED`, `DOLLAR`, `NUMBERVALUE`; `CONCAT` joins ranges; `VALUE` reads a time.
- **Information and logic** (#212, #223, #226): `ISNUMBER`, `ISTEXT`, `ISNONTEXT`, `ISLOGICAL`, `ISBLANK`, `ISERROR`, `ISERR`, `ISNA`, `ISEVEN`, `ISODD`, `NA`, `N`, `T`, `TYPE`, `ERROR.TYPE`; `CHOOSE`, `SWITCH`, `XOR`.
- **Math** (#214, #327, #333, #336, #337, #342, #347, #353): `PRODUCT`, `SUMSQ`, `QUOTIENT`, `MROUND`, `FACT`, `COMBIN`, `GCD`, `LCM`, trigonometry with the reciprocals (`COT`, `CSC`, `SEC`, `COTH`, `CSCH`, `SECH`, `ACOT`, `ACOTH`), `CEILING.MATH`, `FLOOR.MATH`, `CEILING.PRECISE`, `FLOOR.PRECISE`, `ISO.CEILING`, `ROMAN`, `ARABIC`, `BASE`, `DECIMAL`, `GAMMA`, `PERMUTATIONA`, `COMBINA`, `MULTINOMIAL`, `SUMX2MY2`, `SUMX2PY2`, `SUMXMY2`, `SERIESSUM`.
- **Statistics** (#261, #328, #332, #337): `MODE.MULT`, `VARA`, `VARPA`, `STDEVA`, `STDEVPA`, `BINOM.DIST.RANGE`, and the compatibility names (`NORMDIST`, `NORMSDIST`, `NORMINV`, `NORMSINV`, `TDIST`, `TINV`, `CONFIDENCE`, `COVAR`, `LOGNORMDIST`, `BETADIST`, `NEGBINOMDIST`, `HYPGEOMDIST`).
- **Date and time** (#242, #244, #246, #248): `DATEVALUE`, `TIMEVALUE`, `WEEKNUM`, `ISOWEEKNUM`, `DAYS360`, `YEARFRAC`, `NETWORKDAYS.INTL`, `WORKDAY.INTL`.
- **Financial** (#258, #266): `SLN`, `SYD`, `DB`, `DDB`, `EFFECT`, `NOMINAL`, `CUMIPMT`, `CUMPRINC`, `MIRR`, `XNPV`, `XIRR`.
- **Reference and tables** (#252, #254, #268, #307, #317, #323, #362, #364): `SUBTOTAL`, `AGGREGATE`, `TOCOL`, `TOROW`, `WRAPROWS`, `WRAPCOLS`, `EXPAND`, `LOOKUP`, `ADDRESS`, `OFFSET`, `INDIRECT` (whole columns and rows, A1 and R1C1), `AREAS`.
- **Format codes** (#277, #280, #281, #283, #287, #301): `TEXT` and the cell display read `_x`, colours, `[$sym-locale]`, the `@` section, `General`, digit placeholders across text, `?`, scaling commas, exponent form, elapsed time (`[h]`, `[mm]`, `[ss]`), fractions and conditions (`[>=1000]#,##0,"K";0` shows `2K` for 1500).
- **Where errors start, in the reply to an agent** (#393): `presentSpreadsheet` names the cells the errors start from and how many other cells take their error from each. When every error starts on its own, the reply is as before.

### Changed behaviour

- **Element by element over arrays** (#293, #314, #336, #359, #369, #371, #379): a function that takes one value in an argument, given a range or an array there, answers each element and spills, as in Excel 365. `=IF(A1:A3>0,"Y","N")` and `=LEN(C1:C3)` were `#VALUE!`; `=ROUND(A1:A3/3,1)` answered only its first element. A lookup value or criteria given an array answers once per element, and `ROW` / `COLUMN` of a range answer each row or column.
- **IF, IFERROR and IFNA** (#290, #329): `IF` takes two arguments, and a left-out value_if_false is `FALSE`. When the first argument is one value, the chosen argument is answered whole and the other is not calculated (`=IF(FALSE,SORT(A1:A2),1)` was `#SPILL!`).
- **An argument written empty** (#288): a trailing empty argument counts where Excel's reading is settled: `=VLOOKUP("a",A1:B3,2,)` and `=MATCH("a",A1:A3,)` match exactly, `=ROUND(1.5,)` is `2`, `=IF(FALSE,1,)` and `=IFERROR(1/0,)` are `0`.
- **Numbers read strictly** (#296, #303, #310): text that is no number, given where a math function reads a number, is `#VALUE!` (it was 0), `TRUE` is 1, and an error given to a math function is its answer.
- **Errors** (#209, #221, #231, #232, #294, #387, #389, #391, #403): an error among the values of `IF`, `AND`, `OR`, `NOT` and the text functions is their answer; text that is no logical value is `#VALUE!` in `IF`, `NOT`, `AND`, `OR` and `XOR`; an error written in a formula is that error; `=#NUM!%` is `#NUM!`; `HSTACK`, `VSTACK` and `EXPAND` keep a failed calculation as one cell; an operator over two errors answers the left one (`=1/0+NA()` is `#DIV/0!`); text on the left of arithmetic fails first (`="a"-NA()` is `#VALUE!`).
- **Names and references** (#345, #358, #405): a bare undefined name (`=foo`, `=A1+foo`) is `#NAME?`, where it answered the formula's text; a cell reference written in lower case (`=a1+b2`, `=sum(a1:b2)`) is read as a reference, as in Excel; an unknown function name with digits (`=FOO1(1)`) is `#NAME?`, not a cell reference.
- **Cell display** (#281, #285, #365): a cell's number format follows Excel's sections, colours and literals (`#,##0.00_);(#,##0.00)` shows `(1,234.50)`); a number no date can show is `#####`; the fill `*x` is written once, so Excel's accounting format shows ` $ 1,234.50` / ` $ (1,234.50)` where it showed `$1,234.50` / `-$1,234.50`.
- **Lookups** (#204, #295, #373, #381): approximate matches order text without case and look only at values of the lookup value's kind; an index before the first (`VLOOKUP` column 0, `INDEX` -1) is `#VALUE!` where it was `#REF!`; INDEX beside `:` names its cell (`=SUM(A1:INDEX(A1:A3,3))` was 0).
- **Criteria** (#250, #367): `SUMIF` / `AVERAGEIF` read a value range of another size as Excel does; an ordering against text (`">a"`) matches text cells.

### Fixed

- **Parsing** (#202, #203, #219, #234, #236, #274, #319): `1E3` is a number; the postfix `%` operator; a line break in text joined into an expression; string literals as Excel writes them; a bracketed part answers as it does unbracketed; a `)` inside a string argument; a range written from its far corner.
- **Dates and times** (#240, #300, #304, #322): `DATE` and `TIME` follow Excel's rules for their parts; a time written as text is read; `YEAR`..`SECOND` are `#NUM!` outside the calendar and `HOUR` is never 24; a serial's time no longer depends on the machine's time zone.
- **Math** (#207, #230, #264, #348, #352, #354, #356): `FLOOR` / `CEILING` of a negative number over a positive significance; `^` answers `POWER`'s errors; `MAX` / `MIN` over a large range; `=LOG(10,1)` is `#DIV/0!`; `GCD` / `LCM` refuse values from 2^53 up; the binomial family is never `NaN` and keeps its digits at huge trial counts; `GAMMALN` close to 0.
- **Text and values** (#205, #308, #313, #321, #373): `TEXT` codes with literal text and `;` sections; `SEARCH` reads wildcards; `VALUE` reads `(5)` as negative and separators and currency as a cell does; `REPLACE` checks its positions.
- **Tables and references** (#228, #270, #377): `INDEX` with 0 answers a whole row or column; `SEQUENCE` reads an empty rows argument as 1; `SORT` takes several keys.
- **Financial** (#256): the annuity functions and `NPV` check what Excel checks.

### Tooling

- Dependencies updated (#196); the generated LAMBDA test no longer expects -0 (#238).

npm: [`@gui-chat-plugin/spreadsheet@5.1.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/5.1.0)

## @gui-chat-plugin/spreadsheet@5.0.1 / 4.3.1 — 2026-10-22

### Fixed

- **Installs with npm 12 again** (#193, #194): `xlsx` was a runtime dependency on the SheetJS CDN tarball, which npm 12 refuses by default (`allow-remote=none`), so every consumer's install failed (`mulmoclaude@2.8.0`, `mulmoterminal@11.2.0`). SheetJS is already bundled into `dist/vue.js` / `dist/vue.cjs`, so `xlsx` moved to `devDependencies`; the built files are byte-identical to the previous release's. `tests/core/test_packageManifest.ts` fails if a runtime dependency is a URL, git, `file:` or `owner/repo` spec.
- 4.3.1 carries the same change on the `release/4.x` branch (cut from 4.3.0) and is published under the `release-4x` dist-tag, so `^4.3.0` consumers get it while `latest` stays on 5.x.

npm: [`@gui-chat-plugin/spreadsheet@5.0.1`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/5.0.1), [`@gui-chat-plugin/spreadsheet@4.3.1`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/4.3.1)

## @gui-chat-plugin/spreadsheet@5.0.0 — 2026-10-21

The package now needs an ES2023 runtime; the rest is cleanup with no change in behaviour, which clears every code scanning finding.

### Breaking

- **An ES2023 runtime is required** (#185): the engine uses `Array.prototype.toSorted` / `toReversed` (and the typed-array forms) as they are, with no polyfill. That means Node 22 or later (as `engines` already said), Chrome 110, Safari 16, Firefox 115 or later. An older browser stops with `TypeError: … toSorted is not a function` when a sheet is calculated. README's Installation section says so.

### Cleanup (no change in behaviour)

- **oxlint, knip and marker findings** (#185): `toSorted` / `toReversed` in place of `sort` / `reverse` on copies, no shadowed names, helpers that capture nothing moved to module scope, unused exports dropped (and the unused `collectNumericValues` removed), the `TODO` on `FormulaInfo.dependencies` replaced by what the field is. Checked by running `origin/main` and the branch side by side over every formula in the tests and over generated sheets.
- **Repeated code folded** (#186): the RANK-style and `(range, k)` handlers share one factory each, and the name-binding scans share one quote-skipping walk; the tests share their sheet, closeness, fixture, random-stream and script-runner helpers.
- **`View.vue`'s stylesheet replaced by Tailwind classes** (#187): the same values, with the rules for the rendered table as arbitrary variants on its container, so nothing becomes global. Computed styles of every element were compared old against new across the View's states.
- **Large files split** (#188, #189, #190, #191): `evaluator.ts` (expression text, array evaluation, the evaluator context), `calculator.ts` (range reading, sheet preparation, shared types) and `View.vue` (mini editor, table rendering, editor selection, Excel download) — code moved as it was. The package's exports are unchanged (`src/index.ts`, `src/core/index.ts`, `src/engine/index.ts` export the same names). The View was driven old against new in a browser: the same DOM, result data, editor selection and downloaded file. One visible difference: the editor now logs a `console.warn` when a sheet's data has an unknown shape, as the engine already did.

### Tooling

- **`vite.config.ts` uses `import.meta.dirname`** (#192): the package is ESM, and `__dirname` worked only through Vite's bundling config loader; with `--configLoader runner`, vitest and `vite build` now start. The build output is byte-for-byte the same.

📦 **npm**: [`@gui-chat-plugin/spreadsheet@5.0.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/5.0.0)

## @gui-chat-plugin/spreadsheet@4.3.0 — 2026-10-21

Dynamic arrays, LET / LAMBDA, the table functions, regression and forecasting, more statistics, and a list of the registered functions for hosts.

### Formulas that answer a table

- **Spill** (#163, part 1 of #148): a formula can answer a table, which spills from its cell right and down as dynamic arrays do in Excel 365. A bare range (`=A1:B3`) or a whole-formula call to a table function spills; a blocked or oversized target is `#SPILL!`, and the first table in reading order keeps its place.
- **Array constants and expressions over arrays** (#172, part 2 of #148): `{1,2;3,4}` constants; `=A2:A9*B2:B9`, `=A2:A9>5` and `=SORT(A2:A9)*2` answer a table, with operands of different sizes lined up as in Excel; `SUMPRODUCT`.
- **Workbook functions may return a table** (#177, closes #148): a QuickJS function returning rows spills like any table, and other functions read it (`=SUM(MYFN(…))`). The answer is written back as tagged JSON and checked with type guards, so a replaced `JSON.stringify` gives `#VALUE!`.
- **Table functions** (#168, #175, #179, #181, closes #150): `SORT`, `SORTBY`, `UNIQUE`, `SEQUENCE`, `TRANSPOSE`, `CHOOSECOLS`, `CHOOSEROWS`, `HSTACK`, `VSTACK`, `TAKE`, `DROP`, `XMATCH`; `FILTER`; `GROUPBY` and `PIVOTBY` (subtotal depths, sort orders, `filter_array`, field headers as Microsoft documents); and `XLOOKUP` answering the whole matching row or column of a two-dimensional return range — which also fixes a silent wrong value, where such a range used to be read flat.
- **LET, LAMBDA, MAP, BYROW, BYCOL, REDUCE** (#174, closes #157).

### Statistics, regression and forecasting

- **Descriptive statistics** (#159, closes #153): `TRIMMEAN`, `AVEDEV`, `DEVSQ`, `SKEW.P`, `PERCENTILE.EXC`, `QUARTILE.EXC`, `PERCENTRANK.EXC`, `RANK.AVG`, `MODE.SNGL`, `PROB`, `COUNTBLANK`, `AVERAGEA`, `MAXA`, `MINA`, and the rank correlations `SPEARMAN` and `KENDALL`.
- **Hypothesis tests** (#161, closes #152): `F.TEST`, `Z.TEST`, `CHISQ.TEST` (and `FTEST`, `ZTEST`, `CHITEST`), plus `ANOVA.TEST`, `MANNWHITNEY.TEST`, `WILCOXON.TEST`, `KS.TEST` and `SHAPIRO.TEST`, which Excel does not have.
- **Matrices and frequency** (#170, closes #154): `FREQUENCY`, `MMULT`, `MINVERSE`, `MDETERM`, `MUNIT`.
- **Regression** (#173, #180): `LINEST` and `LOGEST` (with the stats rows), `TREND` and `GROWTH` over several x variables; polynomial fits through `x^{1,2,3}` and Microsoft's LINEST Example 2 are pinned by tests.
- **Forecasting** (#184, closes #149): `FORECAST.ETS`, `FORECAST.ETS.CONFINT`, `FORECAST.ETS.SEASONALITY`, by additive Holt-Winters with FFT season detection. Excel does not publish its model, so values can differ from Excel's.
- **Time series** (#178, closes #156): `AUTOCORREL`, `EMA`, `DECOMPOSE` (computed as statsmodels / pandas compute them).
- **Random numbers** (#176, closes #155): `RAND`, `RANDBETWEEN`, `RANDARRAY`. Each call is seeded by its sheet, cell and position in the formula, so a workbook calculates to the same numbers every time — the agent and the page see the same table.

### Fixes

- **A formula's `""` and text read the same whichever cell is calculated first** (#164, fixes #162).
- **A criterion compares with its spaces and quotes** (#166, fixes #165): `COUNTIF(A1:A5," x")` no longer matches `x`.
- **Lookups' exact match ignores case** (#169, fixes #167): MATCH, VLOOKUP, HLOOKUP and XLOOKUP, as in Excel.

### For hosts

- **`registeredFunctionsByCategory()` and `isRegisteredFunction(name)` from `./core`** (#183, closes #182): each category's function names, sorted, without the engine's internal functions; and whether a name is one of the engine's own functions, in any case (a workbook's own functions are not). A host that lists the callable functions in its own guidance can check that list against the engine.

📦 **npm**: [`@gui-chat-plugin/spreadsheet@4.3.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/4.3.0)

## @gui-chat-plugin/spreadsheet@4.2.5 — 2026-10-20

Date and time format codes, read the way Excel reads them — by `TEXT` and by a cell's display format alike.

- **`TEXT` writes dates with a date format** (#145, fixes #144): `=TEXT(45672,"yyyy-mm")` returned the serial `45672`; it now gives `2025-01`, as do `"YYYY-MM-DD"`, `"mm/dd/yyyy"`, `"dddd, mmmm d"`, `"yyyy年m月d日"`, `"h:mm AM/PM"` and `"hh:mm:ss"`. Letters are case-insensitive; `m` / `mm` is minutes after an hour or before a second and the month otherwise; quoted text and `\x` are literal; `AM/PM` and `A/P` give a 12-hour clock. A text value that reads as a number or a date (`"1,234"`, `2025-01-15`) is formatted as that value. A serial outside 0 to 9999-12-31 is `#VALUE!`. Number formats (`"#,##0.00"`, `"0%"`) are unchanged, and codes Excel reads differently (`[h]:mm`, `[$-409]`, fractional seconds) still go through the number formatter.
- **A cell's date format is read the same way** (#147, fixes #146): `yyyy-mm-dd` displayed as `yyyy-00-dd`, `m/d/yyyy` as itself and `h"時"mm"分"` garbled; they now show `2025-03-04`, `3/4/2025` and `9時05分`. `HH:MM` shows minutes instead of the month. Time-only formats (`ss`, `hh`, `h A/P`) now show a time instead of the number. Formats this reading declines (`[h]:mm`, `Standard`, codes with an unquoted `0` / `#` or other letters) display as before. Saved workbooks change only where the old display disagreed with Excel: lowercase date letters, `M` / `MM` beside an hour or second, `mm` elsewhere, and uppercase `H` with `AM/PM`.
- `h"時"mm"分"` in `TEXT` shows minutes, as Excel's own built-in format does (#147 corrects #145, which read that `m` as the month).

📦 **npm**: [`@gui-chat-plugin/spreadsheet@4.2.5`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/4.2.5)

## @gui-chat-plugin/spreadsheet@4.2.4 — 2026-10-19

Date-like text, left open in 4.2.3 (#142).

- **Date functions read a date written as text** (#143, fixes #142): `YEAR`, `MONTH`, `DAY`, `DATEDIF`, `WEEKDAY`, `DAYS`, `EDATE`, `EOMONTH`, `WORKDAY`, `NETWORKDAYS` and the others now take `2025-01-15`, `2025-01`, `Jan 2025`, `2025年1月` and `2025年1月15日` as that date; a month alone is its first day. The cell itself stays text, so `RIGHT(A1,2)` and `SUMIF(...,"2025-*",...)` work as before, and saved workbooks calculate the same. Arguments that are counts or codes (`WEEKDAY`'s return type, `EDATE`'s months, `WORKDAY`'s days) are still read as numbers. Other text is still `#VALUE!`.
- **Typing a date in the cell editor keeps it** (#143): `2025-01-15` typed into a cell was turned into the formula `=2025-01-15` and showed 2009. A date-like entry now stays as typed. `1/2`, which has no year, is still a fraction.

Still open: `TEXT` does not format a date with a date pattern such as `"YYYY-MM"` (#144).

📦 **npm**: [`@gui-chat-plugin/spreadsheet@4.2.4`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/4.2.4)

## @gui-chat-plugin/spreadsheet@4.2.3 — 2026-10-19

Three fixes found by a stress test of agents building analysis workbooks (receptron/mulmoterminal#3113). The first silently gave wrong numbers with no error showing.

- **Text that only starts with a number stays text** (#141, fixes #140): a text cell such as `2023-01` was read by a formula as 2023, and text holding a comma (`Tokyo, Japan`) as 0, while the cell still showed the text. A `SUMIFS` over a month column written `2025-01` therefore matched every month and put the whole year's total in each. A number is now read only when the whole text is one as typed — plain, grouped in threes (`1,200`), a percentage (`25%`, `1,000%`) or a currency amount (`$1,000`, `-$5`, `$ 5`) — and anything else is text, as in Excel. One reading is shared by cell reads, aggregates, `COUNT`, criteria and text in arithmetic, so `SUM` and `COUNT` agree on the same cell. `YEAR`, `MONTH`, `DAY`, `HOUR`, `MINUTE`, `SECOND` and `DATEDIF` answer `#VALUE!` for text, as the calendar functions already did, rather than reading it as serial 0. `1,000%` is 10 (it was 0.01).
- **`ROW`, `COLUMN`, `ROWS` and `COLUMNS`** (#139, fixes #137): they gave `#NAME?`. `ROW()` / `COLUMN()` answer for the cell the formula is in — also when another formula or another sheet calculates it first — and `ROW(ref)` / `COLUMN(ref)` for a reference's first cell. A whole-column reference is bounded to the sheet's data, so `ROWS(A:A)` counts the data's rows.
- **Unquoted sheet names in any script** (#138, fixes #136): `=基準!B1`, `=Sheet_1!B1` and `=q1.data!B1` read B1 of the current sheet with the name left in front as text. One rule for an unquoted name (letters of any script, digits, `_`, `.`, not starting with a digit) is now shared by cell references, whole-column references and the `TRUE` / `FALSE` word boundary.

Still open: date-like text that is not recognised as a date (`2023-01`, `1/2`, `Jan 2023`) stays text (#142).

📦 **npm**: [`@gui-chat-plugin/spreadsheet@4.2.3`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/4.2.3)

## @gui-chat-plugin/spreadsheet@4.2.2 — 2026-10-19

Two more calculation fixes, where the evaluator read a formula as a JavaScript expression.

- **Parentheses are calculated first** (#135, fixes #94): a comparison inside parentheses was left as text, so `=("a"="b")&"x"` showed the formula itself; it now gives `FALSEx`, as Excel does. Each outermost group is calculated and replaced by its value.
- **Text in arithmetic is a number or `#VALUE!`** (#135, fixes #92): text beside `+ - * / ^` is read as a number when it is one (`"3"`, `"1,000"`, `"50%"`) and gives `#VALUE!` otherwise, so `="a"+1` and `=A1+1` with `A1` holding `abc` no longer give text, `NaN` or `#DIV/0!`. Text beside `&` and comparisons is left as it is.

📦 **npm**: [`@gui-chat-plugin/spreadsheet@4.2.2`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/4.2.2)

## @gui-chat-plugin/spreadsheet@4.2.1 — 2026-10-19

Calculation fixes, found by generated tests and by a stress test of agents building analysis workbooks (receptron/mulmoterminal#3113). Formulas that used to give a wrong number, `0` or text now calculate as Excel does.

- **Sheets that read each other** (#134, fixes #130): a sheet that refers to another sheet that refers back — data → settings → data — calculated the other sheet whole, again from inside each other, so one formula could run thousands of times and workbook functions ran out of time. Each formula cell is now calculated once per calculation, and only the cells a reference needs are read. A cycle across sheets now reads `0` with a `circular` error, as a cycle on one sheet does (it used to read `#ERROR!`).
- **Workbook functions no longer take later calculations down, and `presentSpreadsheet` reports formula errors** (#131, fixes #129): a workbook whose functions ran out of time could abort the shared QuickJS module, so every later read threw. Each set of functions now gets its own module, and freeing one never throws. The tool's reply now names the formula cells that calculate to an error (up to five, then a count), so the agent that wrote them can fix them before handing the workbook over.
- **Range positions across short rows** (#120, fixes #115): a range passing rows shorter than the range shifted the positions, so `SUMIF` paired the wrong cells.
- **Whole-column and whole-row references** (#121, fixes #118): `SUM(A:A)` and `1:1` read nothing and gave `0`.
- **`{v: null}` and `{}` cells after a formula** (#123, fixes #100): they showed as `"null"` or `[object Object]`.
- **Errors inside a range** (#124, fixes #101): aggregates skipped error cells (`=SUM(A1:B1)` gave `2` beside a `#DIV/0!`); the error now propagates.
- **`TRUE` / `FALSE` in a formula** (#125, fixes #109, #91): they were read as text, so `=TRUE+1` did not calculate.
- **Sheet names containing `'`** (#126, fixes #122): `'It''s'!A1` could not be read.
- **Blank cells as arguments and in comparisons** (#127, fixes #99): a blank read as `0` where Excel reads an empty string, so `=A1=""` was `FALSE` and `LEN(A1)` was `1`.
- **`VLOOKUP`, `HLOOKUP` and `INDEX` over `$` or lowercase ranges** (#133, fixes #132): a range written `$A$2:$C$10` or `a2:c10` could not be read, so the lookup gave `#ERROR!`.
- **Values written directly into aggregates** (#128, fixes #116): `=SUM("x",1)` and `=AVERAGE(TRUE,3)` now follow Excel — a logical counts as 1/0, and text that is not a number gives `#VALUE!`.

📦 **npm**: [`@gui-chat-plugin/spreadsheet@4.2.1`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/4.2.1)

## @gui-chat-plugin/spreadsheet@4.2.0 — 2026-10-19

Workbook functions, more analysis functions, and a long list of calculations brought in line with Excel.

### New

- **Workbook functions** (#117, fixes #114): a sheet may carry `functions: [{ name, params, body }]`, and any formula in the workbook calls them, e.g. `=MOVING.AVG(B2:B100, 7)`. Bodies are JavaScript run in QuickJS (WebAssembly), synchronously, with no DOM, network, files or timers; 50 ms per call, 2 s per calculation, 16 MB of memory, one context per function. A range arrives as rows of cells (blank = `null`), a single cell as its value; a time-out is `#NUM!`, a throw or a non-scalar return `#VALUE!`. They are visible only while their own workbook is calculated and cannot redefine a built-in. `presentSpreadsheet` reports definitions it could not use; the View and `readCalculatedRange` load them. QuickJS (`quickjs-emscripten-core`, `@jitl/quickjs-singlefile-mjs-release-sync`) is a new dependency, loaded only for a workbook that defines functions.
- **Tests and distributions** (#108): `T.TEST`, `T.DIST`, `T.DIST.2T`, `T.DIST.RT`, `T.INV`, `T.INV.2T`, `NORM.DIST`, `NORM.S.DIST`, `NORM.INV`, `NORM.S.INV`, `CONFIDENCE.T`, `CONFIDENCE.NORM` (and the older names).
- **Shape of a distribution and means** (#112): `SKEW`, `KURT`, `STANDARDIZE`, `PERCENTRANK.INC`, `GEOMEAN`, `HARMEAN`.
- **Regression, covariance, conditional extremes** (#119): `FORECAST.LINEAR`, `TREND` (single value), `STEYX`, `COVARIANCE.S`, `COVARIANCE.P`, `PEARSON`, `MAXIFS`, `MINIFS`.
- **Date functions and current Excel names** (#78, fixes #73): date functions plus aliases such as `PERCENTILE.INC`, `QUARTILE.INC`, `STDEV.S`, `VAR.P`, `RANK.EQ`.
- **The View follows its file** (#79, fixes #74): an open spreadsheet reloads when the file changes on disk (an agent's edit), holding the change while an edit is unsaved.
- **Save only if unchanged** (#96, fixes #86): `loadSpreadsheet` returns a content `version`; `saveSpreadsheet` takes `baseVersion` and refuses (`conflict: true`) when the file moved on, and the View asks which copy to keep. Saves to one file are serialized. No host change is needed.

### Fixed

- **Blank, text and logical cells counted as 0** (#104, fixes #103): criteria (`COUNTIF(…,"<2")`, `=0`, `""`, bare `=` / `<>`, text patterns against numbers), `AVERAGEIF`'s average range, paired functions (`CORREL`/`SLOPE`/`INTERCEPT`/`RSQ`), `COUNTA` (a formula's `""` now counts), and `TRUE`/`FALSE` in numeric ranges now follow Excel. Criteria read `5%` and `1,200` as numbers; a logical criteria matches logical cells only.
- **Rounding at 15 significant digits** (#107, fixes #105): `ROUND(1.005,2)` is 1.01, `ROUNDDOWN(523.685,3)` is 523.685, `FLOOR(0.3,0.1)` is 0.3; exact integers and huge values are left alone. `POWER` gives `#DIV/0!` for 0 to a negative power and `#NUM!` for `0^0` and overflow.
- **Dates shown only when they come from a date** (#110, fixes #106): an unformatted formula result between 36000 and 63499 is no longer displayed as a date unless the formula uses a date function or a date cell — a sales total of 52,345 stays a number.
- **Operators and comparisons**: `&` with Excel's precedence and type rules (#77, fixes #75); comparisons the Excel way, text, logicals and `&` included (#90, fixes #81); a parenthesised literal on one side of a comparison (#97); `IFS` conditions (#111, fixes #93); `^` precedence, `-2^2` (#87, fixes #82); repeated signs `=--2`, `=1--2` (#113, fixes #88); an empty cell joined with `&` adds nothing (#102, fixes #83).
- **Criteria**: a criteria is evaluated as an expression, so a cell reference or `">"&A1` works (#76, fixes #72); a date criteria with an operator compares as a date (#89, fixes #84).
- **Tests and docs**: PV analysis expectations computed from the unrounded monthly rate (#80, fixes #57); date serials follow the real calendar, documented and pinned (#95, fixes #85); ChangeLog for 4.1.0 (#71).

📦 **npm**: [`@gui-chat-plugin/spreadsheet@4.2.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/4.2.0)

## @gui-chat-plugin/spreadsheet@4.1.0 — 2026-10-19

Analysis functions, and a way for another plugin to read a calculated range.

- **14 new statistical functions** (#68, fixes #67): `CORREL`, `SLOPE`, `INTERCEPT`, `RSQ`, `PERCENTILE`, `QUARTILE`, `LARGE`, `SMALL`, `RANK`, `STDEVP`, `VARP`, `SUMIFS`, `COUNTIFS`, `AVERAGEIFS`. They used to evaluate to `#NAME?`, so hosts had to compute these in a script and paste the result in as a value that never recalculated.
  - `PERCENTILE` / `QUARTILE` interpolate like Excel's `PERCENTILE.INC` / `QUARTILE.INC`.
  - The paired functions (`CORREL` and the regression ones) pair two ranges by position and skip a pair with a blank or text on either side. Ranges of different sizes give `#N/A`.
  - `*IFS` read every range raw so the rows stay aligned. Ranges of different sizes give `#VALUE!`. `AVERAGEIFS` leaves out matched cells that hold no number.
  - Checked against the worked examples in Microsoft's documentation, and against simple-statistics on generated data.
- **`calculatedRange` / `readCalculatedRange` from `./core`** (#70, fixes #69): return a range of a saved workbook (`Data!A1:C13`) as calculated rows, so another plugin — a chart — can draw from the sheet instead of a copy of its numbers. The engine now ships in the `./core` entry.
  - A number formatted as text (`1,200`, `25.0%`) comes back as a number.
  - A date comes back as its displayed text.
  - Blanks and cells beyond the data come back as `null`, and error cells as their code.
  - Ranges are capped at `MAX_RANGE_CELLS`, and `readCalculatedRange` accepts only paths under `artifacts/spreadsheets/`.
- **Docs** (#66): `docs/ChangeLog.md` records 4.0.2.

📦 **npm**: [`@gui-chat-plugin/spreadsheet@4.1.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/4.1.0)

## @gui-chat-plugin/spreadsheet@4.0.2 — 2026-10-18

Node.js 22 is supported again. 4.0.0 raised `engines` to `node >=24`, which made Yarn v1 refuse to install the package on Node 22; only the development tooling needed Node 24.

- **`engines: node >=22`** (#65, #64): the published package needs nothing newer than Node 22. CI stays on Node 24 / 26, because installing the dev tooling (scoria) requires Node 24; the package's build and test suite were also run once on Node 22 (in #64) and passed, but there is no standing Node 22 job.
- **Docs** (#62): `docs/ChangeLog.md` records 4.0.1.

📦 **npm**: [`@gui-chat-plugin/spreadsheet@4.0.2`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/4.0.2)

## @gui-chat-plugin/spreadsheet@4.0.1 — 2026-10-18

Bug-fix release. `LOG10` now calculates, function-looking text inside a string literal is no longer evaluated, and the README lists exactly the functions the engine provides.

- **`LOG10` calculates** (#60): the engine registered `LOG10`, but the evaluator and `looksLikeFormula` only recognised function names made of letters, so it evaluated to `#ERROR!`. A name containing digits is now treated as a call when it is registered (`isCallableName`); since `LOG10` has the same shape as a cell reference, an unregistered one such as `A1(2)` keeps its previous result.
- **Calls inside string literals are text** (#60): the scan for calls skips string literals, so `="x"&"SUM(1,2)"` gives `xSUM(1,2)` (it gave `x(3)` before).
- **README function list** (#60, fixes #59): the "Supported Functions" section listed functions the engine does not have (they evaluated to `#NAME?`) and omitted ones it does. It now matches the registry category by category, and `tests/engine/test_documentedFunctions.ts` fails if the README, the model guidance (`SYSTEM_PROMPT` / `TOOL_DEFINITION`) or the bundled samples drift from the registry.
- **Code-scanning findings** (#55, #58): `cause` attached to the rethrown sheets parse error (`lib` raised to ES2022; `target` unchanged); duplicated argument reading in the financial handlers, FIND / SEARCH and the quote-aware condition scanner extracted (behaviour verified unchanged against the previous code, with permanent tests for argument order, first error and quoting); `knip.json` lists the test entry points; four previously unrun engine scripts now run in CI and check their results; a script testing a removed API deleted.
- **CI** (#53, #61): scoria runs through the shared reusable workflow and the README shows its badge; scoria `^0.4.1`.
- **Docs** (#52): `docs/ChangeLog.md` records 4.0.0.

📦 **npm**: [`@gui-chat-plugin/spreadsheet@4.0.1`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/4.0.1)

## @gui-chat-plugin/spreadsheet@4.0.0 — 2026-10-18

**Breaking release: Node.js 24 or later is now required** (`engines: { "node": ">=24" }`). There are no API or behaviour changes from 3.0.0; the library code differs only by formatting.

- **Node.js >= 24** (#49): the package now declares `engines.node >=24`, and CI runs on Node 24.x and 26.x (Linux / macOS / Windows) instead of 22.x and 24.x. Yarn v1 refuses to install on Node 22. This follows from the scoria devDependency, which requires Node 24.
- **Code-quality measurement with scoria** (#43, #49, #50, #51): `scoria.config.json` freezes the detected profile (library, vue + ts), `.scoria/baseline.json` records the reference run, and a `scoria` workflow reports scores on every PR and push to `main` (report-only, never fails a build) and uploads SARIF to code scanning. scoria is a devDependency (`^0.4.0`) run through `yarn quality`; 0.4.0 type-checks Vue with `vue-tsc`, which removes three false `TS2307` findings on `.vue` imports.
- **Coverage** (#47): `yarn test:coverage` collects coverage across all test suites with `c8` (`yarn test:suites` — vitest and the `tsx`/`node:test` suites), including files no test loads, and scoria reads `coverage/lcov.info`.
- **Prettier** (#46): `.prettierrc` (`printWidth: 160`), `yarn format` / `yarn format:check`, the codebase reformatted once, and `format:check` in CI on Linux. Reformatted JSON fixtures parse identically.
- **Dependencies** (#41, #38, #39): typescript-eslint `^8.71.2`, `@vitejs/plugin-vue` `^6.0.10`, eslint `^10.13.0`, globals `^17.13.0`, vite `^8.3.4`, vitest `^5.0.5`, vue `^3.5.44`, vue-tsc `^3.3.13`; lockfile bumps of source-map-js 1.2.2 and postcss-selector-parser 7.1.6 (GHSA-rj75-hqrm-r3gf).
- **Docs** (#40): `docs/ChangeLog.md` added with the 3.0.0 entry.

### Breaking changes
- Requires Node.js >= 24.

📦 **npm**: [`@gui-chat-plugin/spreadsheet@4.0.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/4.0.0)

## @gui-chat-plugin/spreadsheet@3.0.0 — 2026-10-18

**Breaking release.** The View is now the same one MulmoClaude ships, and it runs in any gui-chat-protocol host: saving and translations go through the protocol's generic runtime instead of host-specific APIs. See [Upgrading from 2.x](https://github.com/receptron/GUIChatPluginSpreadsheet#upgrading-from-2x).

- **Workbooks are saved, and cell edits are written back** (#37): with the host's `files.artifacts`, `presentSpreadsheet` writes the workbook to `artifacts/spreadsheets/YYYY/MM/<id>.json` (the layout MulmoClaude already uses, so existing files still open) and `data.sheets` holds that path. The tool message names the file, so the model can read the user's edits back. Hosts without `files.artifacts` still get the workbook inline.
- **Load / save dispatch** (#37): the View sends `useRuntime().dispatch({ kind: "loadSpreadsheet" | "saveSpreadsheet", path, … })`. `pluginCore.execute` routes these itself (MulmoTerminal needs no extra wiring); hosts with their own route can call `executeSpreadsheetDispatch` after `isSpreadsheetDispatchArgs`. Paths outside `artifacts/spreadsheets/*.json` are rejected.
- **Ordering** (#37): a load overtaken by a newer one is dropped, and saves are serialised (`createSerialLock`), so the last edit made is the last one written.
- **UI in 8 languages** (#37): en, ja, de, es, fr, ko, pt-BR, zh, via `createUseT`, following the host locale; date day/month order follows it too.
- **View parity with MulmoClaude** (#37): uses the engine's own cell builder and reference extraction, validates stored workbooks, escapes rendered error text, and opens cross-origin links in cells in a new tab.
- **Packaging** (#37): `gui-chat-protocol` is no longer bundled (the runtime is found by injection Symbol, so the host's copy must be used); peer range is `^2.3.0`.
- **Dependencies** (#35): `gui-chat-protocol` `^2.1.0`, `vitest` `^5.0.2`, lockfile deduplicated.

### Breaking changes
- `SpreadsheetToolData.sheets` is `SpreadsheetSheet[] | string` — a path when the host provides `files.artifacts`.
- `pluginCore.execute` also accepts `SpreadsheetDispatchArgs`.
- Peer `gui-chat-protocol` `^2.3.0`, provided by the host.
- `SpreadsheetCell.v` may be a boolean; `SpreadsheetSheet.data` is `StorableCell[][]`.

📦 **npm**: [`@gui-chat-plugin/spreadsheet@3.0.0`](https://www.npmjs.com/package/@gui-chat-plugin/spreadsheet/v/3.0.0)
