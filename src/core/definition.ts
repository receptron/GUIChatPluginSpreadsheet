/**
 * Spreadsheet Tool Definition (Schema)
 */

import type { ToolDefinition } from "gui-chat-protocol";
import { MAX_XLSX_MB } from "./xlsxImport";
import { importLimitsText } from "./importCellBudget";
import { MAX_RANGE_CELLS } from "./rangeValues";
import { VALUES_RANGES } from "./rangeValuesNote";
import { VALUES_CELLS } from "./rangeValuesText";
import { DATE_ORDERS } from "./workbookSettings";
import { EXPORT_SCHEMA } from "./exportSchema";
import { SHEET_SCHEMA } from "./sheetSchema";
import { EDIT_SCHEMA } from "./editSchema";
import { guidanceTopicList, guidanceTopicNames } from "./guidanceTopics";
import { HELP_NAMES } from "./helpNote";

/** The tool's name, as a model calls it. */
export const TOOL_NAME = "presentSpreadsheet";

/** The tool's definition: its name, its description and the JSON schema of its arguments, as a model is given them. */
export const TOOL_DEFINITION: ToolDefinition = {
  type: "function",
  name: TOOL_NAME,
  description: "Display an Excel-like spreadsheet with formulas and calculations.",
  parameters: {
    type: "object",
    properties: {
      title: {
        type: "string",
        description: "Title for the spreadsheet",
      },
      sheets: {
        type: "array",
        description:
          "Sheets to render as spreadsheet tabs. Each sheet includes a name and either a 2D array of cells (rows x columns) in data, csv to load its cells from a CSV or TSV file, json to load them from JSON or JSON Lines records, or parquet to load them from a Parquet file. May be left out when xlsx opens a workbook. This is for a new workbook: to change a workbook already saved, give path and edits instead.",
        items: SHEET_SCHEMA,
      },
      xlsx: {
        type: "object",
        description: `Optional: open an Excel workbook the user gave, e.g. {"file": "artifacts/uploads/budget.xlsx"}, instead of retyping its cells. Every worksheet becomes a sheet, in order and with its name, keeping values, formulas (which recalculate here), number formats, cell styles (fonts, bold, italic, underline, colours, borders, alignment, indent, rotation), rich text, notes and threaded comments, conditional formats, data validation, merged cells and the sheet layout (column widths, row heights, hidden rows and columns, outline levels, frozen panes) and hidden sheets, both from .xlsx and .xlsm files, Excel tables (as the sheets' tables, with their structured references), defined names (as the sheets' names) and pivot tables (as the sheets' pivots); sheets in "sheets" are added after them, so "sheets" may be left out. At most ${importLimitsText()} per sheet are loaded. The reply lists the sheets opened and what the file held that was not kept (charts, pivot tables it cannot read alike, the parts of a cell style a cell here cannot hold, defined names it cannot read alike, formulas reading other workbooks, which keep their saved values).`,
        properties: {
          file: {
            type: "string",
            description: `A .xlsx, .xlsm, .xls (Excel 97–2003) or .ods (OpenDocument, as LibreOffice and Google Sheets save) file under artifacts/ in the workspace (at most ${MAX_XLSX_MB} MB).`,
          },
        },
        required: ["file"],
      },
      settings: {
        type: "object",
        description:
          'Optional, on a new workbook or with path: how the workbook reads what is typed, as a Google Sheets spreadsheet keeps its locale. "locale" (a tag such as "de-DE", "en-GB", "ja-JP") gives the date order and the number marks: a text typed as 1.234,5 in a de-DE workbook is the number 1234.5, and CSV files read with its marks unless csv.decimal or csv.thousands say otherwise. "dateOrder" says how an ambiguous date such as 03/04/2025 reads, over the locale\'s order: "DMY" (3 April) or "MDY" (March 4). Without either, a date reads as the viewer\'s locale writes it. Formulas always write numbers as 1234.5 with commas between arguments. With path, a field given replaces the saved one, null removes it, and one left out is kept. E.g. {"locale": "de-DE"} or {"dateOrder": "DMY"}.',
        properties: {
          locale: { oneOf: [{ type: "string" }, { type: "null" }], description: 'A locale tag, e.g. "de-DE", "fr-FR", "en-GB"; null removes it.' },
          dateOrder: {
            oneOf: [{ type: "string", enum: [...DATE_ORDERS] }, { type: "null" }],
            description: 'How 03/04/2025 reads: "DMY" (3 April) or "MDY" (March 4); null removes it.',
          },
        },
      },
      export: EXPORT_SCHEMA,
      path: {
        type: "string",
        description:
          "Instead of sheets: the saved workbook to change in place (the artifacts/spreadsheets/….json path a reply named). Give edits with it; every cell they do not name keeps its value, and the same card's file is updated.",
      },
      baseVersion: {
        type: "string",
        description:
          "Optional, with path: the version a reply named. The edits are refused, nothing written, when the file has changed since; the reply then gives its current version.",
      },
      edits: {
        type: "array",
        description:
          'With path: the changes, applied in order. A cell without a sheet name is on the first sheet. Ops: {"op": "set", "cell": "Data!B2", "v": 5, "f": "0.0%", "s": {"bold": true}} (an omitted v, f or s keeps the cell\'s own; "s": null removes the style); {"op": "setRows", "cell": "Data!B2", "rows": [[{"v": 1}, null]]} (a block from that cell; null leaves a cell as it is); {"op": "clear", "range": "Data!B2:D9"}; {"op": "fill", "from": "Data!D2", "range": "Data!D3:D1000"} (Excel\'s Fill Down / Copy and Paste: each cell of range gets the from cell, or the from block repeated from range\'s top-left, with its format and style and a formula\'s relative references moved, $ parts kept: =B2*C2 in D2 writes =B3*C3 to D3; range must hold the block a whole number of times; copying an empty cell blanks it); {"op": "pasteValues", "range": "Clean!A1:F5000"} (Excel\'s Paste Special > Values in place: each formula of range, and each cell an answer spills into, gets the value it calculates to, keeping its style and the number format it shows in, so a later deleteSheet of the sheets it read leaves no #REF!; {"op": "move", "range": "Data!A1:C9", "to": "Archive!E1"} (Excel\'s Cut and Paste: the cells, their formats and notes land with their top-left at to, replacing what was there, and the range is left empty; every formula and name reading the cells follows them, one reading the cells the paste replaced becomes #REF!, and a formula moved keeps reading the cells it read; refused when the range or where it lands cuts a merged block, array formula, table, pivot, conditional format or validation rule, or part of a spilled answer); an error stays as its code; refused over part of a spilled answer or of an array formula); {"op": "sort", "range": "Data!A2:F500", "by": [{"column": "C", "descending": true}]} (Excel\'s Data > Sort, header row left out of range: the rows of range reordered by each column of by in turn, ties kept in order, compared as SORTBY compares, blanks last; a level may instead take "order": ["High", "Medium", "Low"] (Excel\'s custom list: matching values first in that order, text without regard to case, the rest after in value order) or "fill" / "color": "#ffff00" (Sort by Cell or Font Colour: cells whose own style has it on top, at the bottom with descending, the rest kept in order; a conditional format\'s colour is not read); each row\'s cells move whole with their formats, styles and notes, a formula\'s relative references moving with its row; references from outside the range keep their addresses; refused over a hidden row, a merged block or an array formula); {"op": "appendRows", "sheet": "Data", "rows": [[...]]} (from column A, below the last row holding a value; rows landing right below a table starting in column A, without a totals row, join it, and every row a table gains, by appendRows or insertRows, gets each calculated column\'s formula where nothing is written, as in Excel); {"op": "addSheet", "name": "Q2", "rows": [[...]]}; {"op": "renameSheet", "sheet": "Old", "name": "New"} (formulas naming it are rewritten); {"op": "deleteSheet", "sheet": "Old"} (references to it become #REF!); {"op": "setSheet", "sheet": "Data", "conditionalFormats": [...], "names": [...]} (the sheet\'s conditionalFormats, filterViews, activeFilterView, slicers, notes, validations, columns, rows (row heights and hidden rows here), freeze, hidden (true or "veryHidden"; the last shown sheet cannot be hidden), protection, merges, names, tables or pivots, each written as a sheet of a new workbook writes it: a field given replaces the saved one whole, null removes it, one left out is kept; two setSheets of the same field on a sheet are refused); {"op": "insertRows", "range": "Data!5:7"} (three new rows where rows 5 to 7 were; also "deleteRows", and "insertColumns" / "deleteColumns" with columns such as "Data!B:C"): every formula on every sheet, merged cells, conditional formats and pivots follow, ranges grow or shrink, and a reference to a deleted cell becomes #REF!, as in Excel; a later edit names cells where they are after it. Housekeeping, as Google Sheets\' batchUpdate requests: {"op": "replace", "find": "Widget A", "replacement": "Widget Alpha", "range": "Data!B:B"} (Find and Replace; "range" or "sheet", neither for every sheet; matchCase, matchEntireCell, searchByRegex (REGEXREPLACE\'s patterns, $1 in the replacement) and includeFormulas, all false by default; a constant\'s new text is entered as typed; a formula is searched only with includeFormulas, and one the replace would break is left as it was and named); {"op": "duplicateSheet", "sheet": "Model", "name": "Model (High)"} (a copy right after it, its formulas naming the sheet naming the copy, as Excel copies one; refused for a sheet holding tables, pivots or slicers); {"op": "moveSheet", "sheet": "Model", "index": 0} (the tab position counting from 0; formulas unchanged); {"op": "removeDuplicates", "range": "Data!A2:F5000", "columns": ["A", "C"]} (header row left out; the first row of each group with the same values in columns, all the range\'s when left out, is kept, case and type told apart; the kept rows shift up inside the range as a sort moves them and the rest of it is cleared; cells outside it neither change nor move; refused as a sort is); {"op": "splitColumn", "range": "Data!B2:B500", "delimiter": ";"} (Text to Columns on one column, "," when delimiter is left out: each text cell\'s parts are written from it rightwards, entered as typed, over what is there; formulas and numbers are left alone); {"op": "trimWhitespace", "range": "Data!A:F"} (each text cell loses whitespace at its ends and has inner runs made one space, unless it would then read as a number, date or formula). range may be whole columns or rows for these four; {"op": "groupRows", "range": "Model!5:20"} (Excel\'s Group: each row of range one outline level deeper, up to 7, as the sheet\'s rows entries; also "groupColumns" with columns such as "Model!B:D"). Two edits writing the same cell, writing and clearing it, or writing a cell and deleting its row or column, are refused. A field an op does not read is refused, not ignored. When any edit cannot be applied, nothing is written. The reply says what changed and gives the recalculated values of the cells written, and each formula cell reading them with its value before and after the edit and the change (difference, relative change for numbers): the results that became or stopped being errors first, then the largest relative changes, counting those that stayed the same.',
        items: EDIT_SCHEMA,
      },
      explain: {
        type: "array",
        items: { type: "string" },
        description:
          "Optional. Cells whose value the reply should explain, e.g. [\"Summary!B4\"] (a cell without a sheet name is on the first sheet; at most 5). For each one the reply gives its value and formula, the cells and ranges the formula reads with their values, what the formula's parts come to, and the cell's note. Use it to check a result before reporting it, or to find why a cell is an error.",
      },
      values: {
        type: "array",
        items: { type: "string" },
        description: `Optional. Ranges whose calculated values the reply should give, e.g. ["Dash!A1:C10", "Summary!B2:B20"] (a range without a sheet name is on the first sheet; at most ${VALUES_RANGES}), as Google Sheets' values.get: each as JSON rows, \`Dash!A1:B3 = [["E",40],["N",40],["W",70]]\`, trailing blank rows and columns left out and a blank cell inside as null. A number keeps its number when a format shows it as text; a date is its shown text; a long text is cut as other quoted texts in the reply are. A range past ${VALUES_CELLS} cells gives its first rows and its size, and a range that cannot be read (malformed, an unknown sheet, past ${MAX_RANGE_CELLS} cells) is answered with why. Use it to read what a summary, a spilled table or a dashboard shows, since the saved file holds formulas, not results.`,
      },
      dependents: {
        type: "array",
        items: { type: "string" },
        description:
          'Optional. Cells whose dependents the reply should list, e.g. ["Data!B2"] (at most 5): the formula cells that read each one, directly or through other formula cells, with their values and formulas. Use it before changing an input, to know which results it moves.',
      },
      precedents: {
        type: "array",
        items: { type: "string" },
        description:
          'Optional. Result cells to trace up to their inputs, e.g. ["Summary!B4"] (at most 5), as Excel\'s Trace Precedents: the cells holding values or blank that each one rests on through any number of formulas, on any sheet, each with its value, its note and the formula reading it, ranges listed whole, and the formula cells in between. Use it before reporting a result, to say which inputs it rests on and where they came from.',
      },
      goalSeek: {
        type: "array",
        description:
          'Optional. Goal seeks, at most 3: for each, which value of the cell "changing" (one holding a number) makes the formula cell "cell" equal "value", e.g. [{"cell": "Model!C1", "value": 100, "changing": "Inputs!B1"}]. The reply gives the value found, or says no value was found, with the closest one tried and why the search stopped. The workbook is not changed: write the value yourself if you want it. Goal seek searches numbers; to try text or TRUE/FALSE values of a cell, use "sensitivity".',
        items: {
          type: "object",
          properties: {
            cell: { type: "string", description: "The formula cell to reach the value, e.g. Model!C1." },
            value: { type: "number", description: "The value it should equal." },
            changing: { type: "string", description: "The cell to change, holding a number or blank, e.g. Inputs!B1." },
          },
          required: ["cell", "value", "changing"],
        },
      },
      sensitivity: {
        type: "array",
        description:
          'Optional. What-if data tables, at most 3, as Excel\'s Data Table: the formula cells "cells" (at most 5) calculated for each value of one input cell, or for each pair of values of two input cells (a grid), e.g. [{"cells": ["Model!C1"], "inputs": [{"cell": "Inputs!B1", "values": [0.04, 0.05, 0.06]}]}]. An input cell holds a value (a number, text or TRUE/FALSE) or is blank, not a formula, and takes at most 20 values: numbers, texts (a region name or plan code a lookup reads) or true/false. The reply lists each output\'s value for each value or pair. The workbook is not changed; to keep a table in the sheet, give the sheet "dataTables" instead.',
        items: {
          type: "object",
          properties: {
            cells: { type: "array", items: { type: "string" }, description: 'The formula cells to calculate, e.g. ["Model!C1"].' },
            inputs: {
              type: "array",
              description: "One or two input cells, each with the values it takes in turn.",
              items: {
                type: "object",
                properties: {
                  cell: { type: "string", description: "The input cell, holding a value or blank (not a formula), e.g. Inputs!B1." },
                  values: {
                    type: "array",
                    items: { oneOf: [{ type: "number" }, { type: "string" }, { type: "boolean" }] },
                    description: 'The values to try, e.g. [0.04, 0.05, 0.06] or ["East", "West"]; a text starting with = is refused.',
                  },
                },
                required: ["cell", "values"],
              },
            },
          },
          required: ["cells", "inputs"],
        },
      },
      scenarioSummary: {
        type: "array",
        description:
          'Optional. Scenario summaries, at most 3, as Excel\'s Scenario Summary: the result cells "cells" (at most 32) with the sheet\'s cells as they are, then with each scenario\'s values written in: the sheet\'s own "scenarios", or those given here by name, e.g. [{"sheet": "Model", "cells": ["Model!B5", "Model!B6"], "scenarios": {"Best case": {"B2": 0.04}, "Worst case": {"B2": 0.07}}}]. The workbook is not changed.',
        items: {
          type: "object",
          properties: {
            sheet: { type: "string", description: "The sheet whose scenarios to summarise." },
            cells: { type: "array", items: { type: "string" }, description: 'The result cells, e.g. ["Model!B5"].' },
            scenarios: {
              type: "object",
              description:
                'Optional. Scenarios to summarise instead of the sheet\'s own: each name and its changing cells on the sheet with their values (numbers, text or true/false), e.g. {"Best case": {"B2": 0.04}}.',
            },
          },
          required: ["sheet", "cells"],
        },
      },
      solve: {
        type: "array",
        description:
          'Optional. Solves, at most 3, as Excel\'s Solver: maximise, minimise or reach a value in the formula cell "objective" by changing the cells "changing" (cells or ranges holding numbers or blank, at most 50), under "constraints", e.g. [{"objective": "Model!D1", "goal": "max", "changing": ["Inputs!B1:B3"], "constraints": ["Model!E1:E5 <= Model!F1:F5", "Inputs!B1 >= 10", "Inputs!B2 int"]}]. A linear model is solved exactly (simplex, with branch and bound for int and bin); any other is searched from the cells\' current values for a local optimum. The reply gives the values found, the objective then, and whether they are optimal, a local optimum, or why none were found. The workbook is not changed: write the values yourself if you want them.',
        items: {
          type: "object",
          properties: {
            objective: { type: "string", description: "The formula cell to optimise, e.g. Model!D1." },
            goal: { type: "string", enum: ["max", "min", "value"], description: 'Maximise, minimise, or reach "value".' },
            value: { type: "number", description: 'The value to reach, for the goal "value".' },
            changing: { type: "array", items: { type: "string" }, description: 'The cells or ranges to change, e.g. ["Inputs!B1:B3"].' },
            constraints: {
              type: "array",
              items: { type: "string" },
              description:
                'Each a cell or range compared with a number, a cell or a range of the same size ("Model!E1 <= 100", "Model!E1:E5 <= Model!F1:F5", "Model!G1 = 0"), or changing cells marked whole or 0/1 ("Inputs!B2 int", "Inputs!B3:B4 bin").',
            },
            nonNegative: {
              type: "boolean",
              description: "Default true, as in Excel: a changing cell with no lower bound of its own (cell >= …, cell = …, bin) must be 0 or more.",
            },
            sensitivity: {
              type: "boolean",
              description:
                "Default false. When true and the model is linear with goal max or min and no int or bin cells, the reply adds Excel's Answer and Sensitivity report figures: each constraint row binding or its slack, its shadow price (the objective's change per unit its right side rises), and each changing cell's reduced cost.",
            },
          },
          required: ["objective", "goal", "changing"],
        },
      },
      tornado: {
        type: "array",
        description:
          'Optional. Tornado sensitivity, at most 3: what drives the formula cell "cell". Every input cell it rests on (as "precedents" finds them) holding a number is moved down and up by "change" (default 0.1, i.e. 10%) in turn, the others held, and the inputs are listed by how far each moves the result (its swing), largest first, at most 40 inputs moved. "inputs" gives an input its own low and high instead, e.g. [{"cell": "Model!B4", "inputs": [{"cell": "Inputs!B3", "low": 800, "high": 1200}]}]; inputs at 0 are named, since a relative change does not move them. The workbook is not changed.',
        items: {
          type: "object",
          properties: {
            cell: { type: "string", description: "The formula cell whose inputs to rank, e.g. Model!B4." },
            change: { type: "number", description: "How far each input is moved either way, as a share of its value: above 0, at most 1; default 0.1." },
            inputs: {
              type: "array",
              description: "Optional. Inputs moved to their own low and high instead; a cell not found among the result's inputs is moved too.",
              items: {
                type: "object",
                properties: {
                  cell: { type: "string", description: "The input cell, holding a number or blank, e.g. Inputs!B3." },
                  low: { type: "number" },
                  high: { type: "number" },
                },
                required: ["cell", "low", "high"],
              },
            },
          },
          required: ["cell"],
        },
      },
      simulate: {
        type: "array",
        description:
          'Optional. Monte Carlo simulations, at most 2: how likely the formula cells "cells" are to fall below or above a value. In every trial each cell in "inputs" takes a draw from its distribution, the workbook is recalculated on a copy, and the reply gives each result\'s mean, sample sd, "percentiles" (default [5, 50, 95]), the share of trials strictly "below" and "above" each threshold, and the inputs ranked by Spearman correlation with it. Draws equal numpy\'s legacy RandomState stream seeded with "seed", taking all "trials" draws of each input in the order given (default seed 0, trials 1000, at most 10000; fewer run on a large workbook, and the reply says how many). Trials where a result is not a number are counted and left out. E.g. [{"cells": ["Model!B5"], "inputs": [{"cell": "Inputs!B1", "distribution": "normal", "mean": 1000, "sd": 100}, {"cell": "Inputs!B2", "distribution": "triangular", "low": 8, "mode": 10, "high": 13}], "trials": 10000, "seed": 42, "below": [2000]}]. The workbook is not changed.',
        items: {
          type: "object",
          properties: {
            cells: { type: "array", items: { type: "string" }, description: 'The formula cells to summarise, at most 5, e.g. ["Model!B5"].' },
            inputs: {
              type: "array",
              description: "The input cells, at most 20, each holding a number or blank, with its distribution.",
              items: {
                type: "object",
                properties: {
                  cell: { type: "string", description: "The input cell, e.g. Inputs!B1." },
                  distribution: {
                    type: "string",
                    enum: ["normal", "uniform", "triangular", "lognormal", "discrete", "gamma", "weibull", "expon", "beta", "pert", "empirical"],
                  },
                  mean: { type: "number", description: "normal; lognormal: the mean of the underlying normal." },
                  sd: { type: "number", description: "normal: the standard deviation, 0 or more." },
                  sigma: { type: "number", description: "lognormal: the sd of the underlying normal, 0 or more." },
                  low: { type: "number", description: "uniform, triangular, pert." },
                  mode: { type: "number", description: "triangular, pert: from low to high." },
                  high: { type: "number", description: "uniform, triangular: low or more; pert: above low." },
                  values: { type: "array", items: { type: "number" }, description: "discrete: the values drawn." },
                  probabilities: { type: "array", items: { type: "number" }, description: "discrete: one per value, summing to 1." },
                  a: { type: "number", description: "gamma: the shape, 0 or more; beta: the first shape, above 0. DIST.FIT's a." },
                  b: { type: "number", description: "beta: the second shape, above 0." },
                  c: { type: "number", description: "weibull: the shape, 0 or more (DIST.FIT's weibull_min c)." },
                  scale: { type: "number", description: "gamma, weibull, expon, beta: 0 or more; default 1. Drawn as loc + scale × the standard draw." },
                  loc: { type: "number", description: "gamma, weibull, expon, beta: the shift; default 0." },
                  source: {
                    type: "string",
                    description: "empirical: a range such as Data!C2:C500; each draw is one of its numbers, equally likely (numpy's choice).",
                  },
                },
                required: ["cell", "distribution"],
              },
            },
            trials: { type: "integer", description: "How many trials, 1 to 10000; default 1000." },
            seed: { type: "integer", description: "numpy's RandomState seed, 0 to 4294967295; default 0." },
            percentiles: { type: "array", items: { type: "number" }, description: "Percentiles from 0 to 100, at most 9; default [5, 50, 95]." },
            below: { type: "array", items: { type: "number" }, description: "Thresholds, at most 5: the share of trials strictly below each." },
            above: { type: "array", items: { type: "number" }, description: "Thresholds, at most 5: the share of trials strictly above each." },
            correlations: {
              type: "array",
              description:
                "Optional. Pairs of inputs whose draws should be rank-correlated, at most 190: each input keeps exactly numpy's draws, reordered across trials by Iman-Conover so the pair's Spearman correlation nears rho; the reply gives the correlation drawn. Pairs must be consistent with each other.",
              items: {
                type: "object",
                properties: {
                  cells: { type: "array", items: { type: "string" }, description: 'Two input cells, e.g. ["Inputs!B2", "Inputs!B3"].' },
                  rho: { type: "number", description: "The Spearman correlation, from -1 to 1." },
                },
                required: ["cells", "rho"],
              },
            },
          },
          required: ["cells", "inputs"],
        },
      },
      profile: {
        oneOf: [{ type: "boolean" }, { type: "array", items: { type: "string" } }],
        description:
          'Optional. true, or a list of sheet names such as ["Sales"]: the reply then profiles the data of every sheet, or of those named, from the calculated values. For each sheet: its used range, whether row 1 reads as a header, and its data rows. For each column: its type (number, date, text, logical, or mixed with counts), distinct values, formulas, blanks and errors, the min, max and mean of its numbers, the range of its dates, and its first texts; and problems such as a header given to two columns, data rows holding the same values, typed total and subtotal rows inside the data, text with stray spaces, texts differing only in case or spaces, texts likely one value spelled several ways ("Acme Inc." and "ACME, Inc": case, accents, punctuation and word order ignored, near the fingerprint key of OpenRefine; a pair already named as differing only in case or spaces is not named again), outliers by the IQR rule, and numbers typed as text, each naming its cells. Use it to check a table built from data before reporting on it. Long profiles are cut short, saying which columns and sheets were left out.',
      },
      audit: {
        oneOf: [{ type: "boolean" }, { type: "array", items: { type: "string" } }],
        description:
          "Optional. true, or a list of sheet names: the reply then audits the formulas of every sheet, or of those named, by Excel's error-checking rules: a formula that differs from the pattern its neighbours in the row or column follow (with the formula the pattern gives there), a number typed or written into a formula where that pattern reads a cell, a formula whose range stops short of numbers next to it (=SUM(B2:B5) with B6 filled), a formula reading an empty cell, an exception in a table's calculated column, a text date with a two-digit year, and a formula cell left unlocked on a protected sheet; it also lists, to review, numbers written into every formula of a run (=B2*1.08 down a column) and calls to volatile functions (OFFSET, INDIRECT, NOW, TODAY, RAND…). Without it, the reply still names the first few cells the first three rules flag. A difference that is meant (a total row) can be left as it is.",
      },
      structure: {
        oneOf: [{ type: "boolean" }, { type: "array", items: { type: "string" } }],
        description:
          "Optional. true, or a list of sheet names: the reply then gives the structure of every sheet, or of those named, as Excel's Spreadsheet Inquire does. Each non-blank cell is an input (a value some formula reads, with its note), a calculation (a formula another formula reads), an output (a formula no formula reads: the results a reader looks at), an unused constant (a number no formula reads) or a label (text no formula reads), written as ranges. Also: for each pair of sheets, how many formulas on one read the other, and an order of the sheets from inputs to outputs when the links allow one; formula cells on a circular reference; and formulas calling INDIRECT or OFFSET, whose reads are known only when calculated. Use it first on a workbook someone else built. The workbook is not changed.",
      },
      insights: {
        oneOf: [{ type: "boolean" }, { type: "array", items: { type: "string" } }],
        description:
          "Optional. true, or a list of sheet names: the reply then tests the relationships in each sheet's table (a header row naming its columns, as profile reads it), as Excel's Analyze Data suggests them but with their statistics: the strongest Pearson correlations between number columns, with Spearman's beside them; each number column's least-squares trend per day over the first date column, with its r²; and, for each text column with a few levels, the number columns whose means differ across them (one-way ANOVA, with the group means). Each gives its p and n, and every p is adjusted by Holm's method for how many tests the sheet ran, so a pattern found by chance is not reported as significant. Constant columns, id-like text columns and pairs where one column's formulas read the other are left out and named. Use it to find what to report from data, then check a finding with CORREL.TEST or ANOVA.TEST in the sheet. The workbook is not changed.",
      },
      data: {
        type: "object",
        description:
          'Optional, alone (no sheets, xlsx, path or edits). Exactly one of: "import", a .csv, .tsv or .txt file under artifacts/ to keep as a dataset in artifacts/data with a description of what it holds (a first reading, none of it confirmed); "show", {"id", "path", "part"?, "fieldOffset"?, "excludeOffset"?} of a dataset, for its description and whether its files still match it (a cut view ends with the request that goes on); "list", a folder such as "artifacts/data", with "cursor" for the next page. See the "data" topic.',
        properties: {
          import: { type: "string" },
          show: {
            type: "object",
            properties: {
              id: { type: "string" },
              path: { type: "string" },
              part: { type: "string" },
              fieldOffset: { type: "integer", minimum: 0 },
              excludeOffset: { type: "integer", minimum: 0 },
            },
            required: ["id", "path"],
          },
          list: { type: "string" },
          cursor: { type: "string" },
        },
      },
      help: {
        type: "array",
        items: { type: "string" },
        description: `Optional. Topics or function names to read the guidance on, e.g. ["time-series", "XLOOKUP"] (at most ${HELP_NAMES}): the reply gives each topic's guidance, with examples, or what a function does and how many arguments it takes. Alone, without sheets, xlsx or path, it makes no workbook. Topics: ${guidanceTopicNames()}.`,
      },
    },
    required: ["title"],
  },
};

// One sentence per line, so guidance added by separate PRs touches separate lines.
const SYSTEM_PROMPT_SENTENCES = [
  `Use ${TOOL_NAME} whenever the user needs a spreadsheet-style table, multi-step math, or dynamic what-if analysis—do not summarize in text.`,
  `To change a workbook you already made (its reply named its saved path), call ${TOOL_NAME} with that "path" and "edits" naming only the cells and sheets that change, never the whole workbook again: resending it costs the whole workbook and risks changing cells by accident.`,
  `Build LIVE sheets where every cell is an object {"v": value, "f": format}.`,
  `For formulas, set "v" to a string starting with "=" (e.g., {"v": "=B2*1.05", "f": "$#,##0.00"}).`,
  `For dates, use date strings like "01/15/2025" or date formulas like "=TODAY()" or "=DATE(2025,1,15)".`,
  `Inside a formula, write a date as DATE(2025,1,15) or a cell reference, not in quotes: as in Excel, "01/15/2025" written in a formula is text, so comparing it with a date cell is FALSE.`,
  `Never pre-calculate; let the spreadsheet compute using cell refs, functions (SUM, AVERAGE, IF, TODAY, DATE, DATEDIF, etc.), and arithmetic.`,
  `Standard formats: "$#,##0.00" currency, "#,##0" integer, "0.00%" percent, "0.00" decimal, "MM/DD/YYYY" date, "DD-MMM-YYYY" date, "YYYY-MM-DD" ISO date.`,
  `To report or check what a summary, a spilled table or a dashboard shows, ask for its range in "values" (e.g. ["Dash!A1:C10"]): the reply gives the calculated rows, which the saved file, holding formulas, does not.`,
  `Open a file the user gave rather than retyping it: "xlsx" for an Excel or OpenDocument workbook, a sheet's "csv", "json" or "parquet" for data.`,
  `Most of Excel's and Google Sheets' functions work, and many as pandas, numpy, scipy, statsmodels and scikit-learn compute them, the capital names below among them: call the function in a cell, so the answer follows its inputs, rather than building the method by hand or typing in a value you or the reply worked out.`,
  `The guidance on each topic below, with arguments and examples of its main functions, is read on demand: before work a topic covers, call ${TOOL_NAME} with "help" naming topics or functions, e.g. {"title": "Help", "help": ["time-series", "XLOOKUP"]}, which alone makes no workbook.`,
  `To keep a CSV the user gave as a dataset with a description of what it holds, to show one or to list them, call ${TOOL_NAME} with "data" (the "data" topic), which alone makes no workbook.`,
  `Topics: ${guidanceTopicList()}.`,
];

/** Guidance for the model on using the tool, added to the host's system prompt. */
export const SYSTEM_PROMPT = SYSTEM_PROMPT_SENTENCES.join(" ");
