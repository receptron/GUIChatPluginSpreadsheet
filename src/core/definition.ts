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
    },
    required: ["title"],
  },
};

// One sentence per line, so guidance added by separate PRs touches separate lines.
const SYSTEM_PROMPT_SENTENCES = [
  `Use ${TOOL_NAME} whenever the user needs a spreadsheet-style table, multi-step math, or dynamic what-if analysis—do not summarize in text.`,
  `To change a workbook you already made (its reply named its saved path), call ${TOOL_NAME} with that "path" and "edits" naming only the cells and sheets that change, never the whole workbook again: resending it costs the whole workbook and risks changing cells by accident.`,
  `To add or remove rows or columns in the middle of a saved workbook, use the edits ops insertRows / deleteRows / insertColumns / deleteColumns with a range such as "Data!5:7" or "B:C" rather than rewriting the cells below: every formula, merged cell, conditional format and pivot that reads them moves with them, and references to deleted cells become #REF! as in Excel.`,
  `Other edits ops do in one edit what many cell writes would: {"op": "fill", "from": "Data!D2", "range": "Data!D3:D1000"} gives a column one formula pattern, relative references moved as Excel's Fill Down moves them; {"op": "sort", "range": "Data!A2:F500", "by": [{"column": "C", "descending": true}]} reorders a table's rows (header row left out) with their formats and notes; {"op": "move", "range": "Data!A1:C9", "to": "Archive!E1"} relocates a block, the formulas reading it following; and {"op": "pasteValues", "range": "Clean!A1:F5000"} turns each formula into the value it shows, so the raw data a cleaned sheet read can then be deleted.`,
  `To add or change a saved sheet's names, tables, conditional formats, validations, notes, columns, rows, freeze, merges, protection, pivots or filter views, send one {"op": "setSheet", "sheet": "Data", "<field>": …}, each field written as a new sheet writes it (null removes it), instead of resending the workbook; setSheet "hidden" (true or "veryHidden") hides a helper sheet, and groupRows / groupColumns group detail rows or columns as Excel's Group does.`,
  `To tidy a workbook, use the edits ops replace (find and replace; formulas only with includeFormulas), duplicateSheet, moveSheet, removeDuplicates (keeping each group's first row), splitColumn (Text to Columns) and trimWhitespace rather than many cell writes.`,
  `Rows appended right below a table (from its first column, with no totals row) join it, and every row a table gains through appendRows or insertRows gets each calculated column's formula, with its format and style, wherever you leave that cell empty; write a value there only to override it.`,
  `To hand the user a file, add "export" to a create or edit call, e.g. [{"file": "artifacts/out/clean.csv", "sheet": "Clean"}, {"file": "artifacts/out/report.xlsx"}]: an .xlsx (or .ods) holds the whole workbook, a .csv one sheet's values, and a .json, .jsonl or .ndjson file one sheet as pandas to_json records keyed by row 1.`,
  `To report or check what a summary, a spilled table or a dashboard shows, ask for its range in "values" (e.g. ["Dash!A1:C10"]): the reply gives the calculated rows, which the saved file, holding formulas, does not.`,
  `Build LIVE sheets where every cell is an object {"v": value, "f": format}.`,
  `For formulas, set "v" to a string starting with "=" (e.g., {"v": "=B2*1.05", "f": "$#,##0.00"}).`,
  `For dates, use date strings like "01/15/2025" or date formulas like "=TODAY()" or "=DATE(2025,1,15)".`,
  `The spreadsheet auto-parses common date formats (MM/DD/YYYY, YYYY-MM-DD, DD-MMM-YYYY) into date serial numbers for calculations.`,
  `Date arithmetic works: "=B2-TODAY()" calculates days between dates.`,
  `Inside a formula, write a date as DATE(2025,1,15) or a cell reference, not in quotes: as in Excel, "01/15/2025" written in a formula is text, so comparing it with a date cell is FALSE.`,
  `When the user's dates or numbers follow a locale (DD/MM dates, 1.234,56), give "settings": {"locale": "de-DE"} or {"dateOrder": "DMY"} on the call (or with "path") rather than rewriting the values; formulas still write 1234.5 with commas between arguments.`,
  `A workbook with settings.dateOrder "MDY" (or an en-US locale) reads date text in formulas month first as US Excel does (DATEVALUE("03/04/2025") is March 4); without settings, write dates in formulas as DATE(y,m,d) or ISO text ("2025-03-04") rather than slash text.`,
  `Never pre-calculate; let the spreadsheet compute using cell refs, functions (SUM, AVERAGE, IF, TODAY, DATE, DATEDIF, etc.), and arithmetic.`,
  `Standard formats: "$#,##0.00" currency, "#,##0" integer, "0.00%" percent, "0.00" decimal, "MM/DD/YYYY" date, "DD-MMM-YYYY" date, "YYYY-MM-DD" ISO date.`,
  `Format is optional for plain text/numbers.`,
  `A text cell's number format applies its text section (the @ section, e.g. @" kg") as TEXT does, and a negative that rounds to zero shows its minus (-0.4 under "0" shows -0), as in Excel; ROUND the value when a zero without a sign is wanted.`,
  `To work on data that arrives as a CSV or TSV file (an export, a log, an API dump), load it into a sheet with "csv": {"file": "artifacts/…/x.csv"} instead of writing its rows as cells, then build formulas on other sheets that read it.`,
  `A CSV with comment lines or a total line at the bottom takes "comment" ("#") and "skipFooter" (the rows to leave out at the end), and the reply names rows whose field count differs from the header's; fixed-width text (bank or mainframe statements) takes "fwf": {"colspecs": [[0, 8], [8, 20]]}, {"widths": [8, 12]}, or {} to infer the columns from the first lines.`,
  `An API dump loads with a sheet's "json" in place of "data": {"file": "artifacts/data/events.jsonl"} flattens the records as pandas json_normalize does (user.name columns, lists as JSON text).`,
  `When the user gives an Excel or OpenDocument file (.xlsx, .xlsm, .xls or .ods), open it with "xlsx": {"file": "artifacts/…/book.xlsx"} rather than copying its cells, then add analysis sheets in "sheets"; an .xls that is password-protected, saved by Excel 95 or earlier, or a web page or XML file under an .xls name is refused, and the reply lists what the file held that is not kept.`,
  `An opened .xlsx keeps the column widths and row heights set by hand, hidden rows and columns and frozen panes as the sheets' "columns", "rows" and "freeze"; keep them when writing a sheet back.`,
  `Opening an .xlsx reads a sheet's AutoFilter back as its active filter view "AutoFilter", and an Excel table's own filter, when it is its sheet's one filter, as a view named after the table, value lists and custom conditions alike; top 10, colour, icon, dynamic and date filters, a custom condition it cannot read, and a filter whose range does not start at row 1 or stops above rows it would hide are not read, their rows staying hidden as the file has them.`,
  `Opening an .xlsx reads an Excel table's slicers as slicers of its table's sheet ("slicers"), one per column, when the table's header is on row 1; a second slicer on a column and pivot-table slicers are not read, and the reply names them.`,
  `An opened .xlsx also keeps its cell styles, rich text, defined names, hidden sheets and outline levels, the conditional formats drawn here as written, and its pivot tables as live "pivots", which the Download writes back as Excel pivot tables that refresh on open; its cell links become HYPERLINK formulas, and what it cannot hold the same way (a pivot, name, rule or style part, print settings) is named in the reply.`,
  `Style the cells people read with "s": bold headers and totals, a fill for the input cells someone may change, borders, alignment, e.g. {"v": "Total", "s": {"bold": true, "border": {"top": "thin"}}}; a format colour shows negatives in red: "#,##0;[Red]-#,##0".`,
  `A style also takes "font" (a face such as "Arial"), "size" (points), "underline" ("single" or "double"), "strike", "indent" (levels) and "rotate" (Excel's text rotation), and "align" "justify", e.g. {"v": "Revenue", "s": {"size": 14, "bold": true}} for a header, {"indent": 1} for a sub-account.`,
  `A text cell can mix fonts: keep its whole text in "v" and add "runs": [{"t": "Note: ", "s": {"bold": true}}, {"t": "check Q3", "s": {"color": "red"}}], whose texts join to it, each run's "s" setting font parts over the cell's; runs whose texts no longer join to the cell's text are not drawn.`,
  `Say where an input or assumption comes from in the sheet's "notes", e.g. {"cell": "B3", "text": "Growth rate from the 2024 annual report"}: the note travels with the file into Excel, and asking to explain the cell reads back a note the user wrote.`,
  `Let the sheet point at what matters with "conditionalFormats" rather than fixed fills: a colour scale on a column of rates, data bars on amounts, a rule that highlights what breaks a limit, e.g. {"range": "D2:D20", "type": "formula", "formula": "=$D2>$C2", "style": {"fill": "#FFC7CE", "color": "#9C0006"}}.`,
  `An "iconSet" rule draws one of Excel's icon sets beside each number, e.g. {"range": "D2:D20", "type": "iconSet", "icons": "3Arrows"}, with optional "stops" (one threshold per icon above the lowest), "reverse" and "showValue".`,
  `Mark the inputs a person may change with "validations", so a what-if model gets the values its formulas expect: a scenario from a list, an option as a checkbox, a rate in a range, e.g. {"range": "B2", "type": "list", "values": ["Low", "Base", "High"]}, {"range": "B3", "type": "checkbox"}, {"range": "B4", "type": "decimal", "operator": "between", "value": 0, "value2": 1, "message": "A rate from 0 to 1"}; the reply names cells whose value breaks their rule.`,
  `When the person is meant to change only some inputs of a model, protect the sheet with "protection": {"unlocked": ["B1:B3"]} so the formulas cannot be typed over in the View.`,
  `To compare a model under named scenarios, as Excel's Scenario Manager > Summary, ask for "scenarioSummary": [{"sheet": "Model", "cells": ["Model!B5"], "scenarios": {"Best case": {"B2": 0.04}}}], giving the scenarios by name or keeping them in the sheet's "scenarios"; the workbook is not changed.`,
  `Before changing a workbook someone else built, ask for "structure": true to learn which cells are its inputs, calculations and outputs and how its sheets feed each other.`,
  `Before reporting a result, ask for its "precedents" to see which input cells it rests on through the formulas between, with the notes that say where they came from.`,
  `Before reporting on data you were given, ask for "profile": true: it names cells with stray spaces, texts that differ only in case or spaces, texts likely one value spelled several ways, outliers by the IQR rule, numbers typed as text, which break a GROUPBY or a lookup, and total rows typed inside the data; leave those total rows out of a sum, which would count them twice, and ask the user before rewriting the spellings of one value to one (SUBSTITUTE or a lookup table) so grouping and counting see one value.`,
  `When a reply says Excel's error checking would flag a formula cell, fix it as the finding says (to the pattern formula it gives, or the range widened) unless the cell is meant to differ; ask for "audit": true to see a sheet's findings (formulas reading empty cells, calculated-column exceptions in tables, two-digit-year text dates, unlocked formulas on protected sheets) and the numbers written into runs of formulas and volatile calls to review.`,
  `To find what is worth reporting in a table of data, ask for "insights": true and report only the relationships it calls significant after adjustment, with their p values and n.`,
  `Asked what drives a result, ask for a "tornado" on it: the number inputs it rests on are moved down and up in turn and the inputs are ranked by how far each moves the result.`,
  `To ask how likely a result is to fall below or above a value, pass "simulate" with the result cells and a distribution per input (normal, uniform, triangular, lognormal, discrete, gamma, weibull, expon, beta, pert, or "empirical" with a "source" range such as "Data!C2:C500"), giving inputs that move together "correlations": [{"cells": ["Inputs!B2", "Inputs!B3"], "rho": 0.6}]; the reply gives the mean, sd, percentiles, shares beyond thresholds and the inputs ranked by Spearman correlation, drawn as numpy's RandomState with the seed given.`,
  `To explain a linear Solver result with goal max or min and no int or bin cells, add "sensitivity": true to the solve entry: the reply then says which constraints are binding, each one's slack and shadow price, and each changing cell's reduced cost.`,
  `Lay a sheet out for reading with "columns" (widths, hidden helper columns), "rows" (heights, hidden rows) and "freeze" (the header rows and label columns that stay in view), e.g. "columns": [{"column": "A", "width": 180}, {"column": "F", "hidden": true}], "freeze": {"rows": 1, "columns": 1}.`,
  `A filter view's filter can hold a condition instead of, or beside, a value list, as Excel's custom filter: {"column": "D", "condition": {"operator": ">", "value": "20", "and": {"operator": "<=", "value": "50"}}} ("and" or "or", with = <> < <= > >=); a number value compares as a number, any other as text ignoring case, and * and ? are wildcards with = and <>.`,
  `In the View, a column's filter menu edits its condition as well as its values, and ticking values keeps the condition: a row shows when its text is ticked or its value meets the condition.`,
  `While a sheet's filter has a criterion, a row hidden by hand inside its range counts as filtered, as in Excel, so SUBTOTAL leaves it out with every function number (1–11 too) and AGGREGATE with its hidden-row options.`,
  `When an analysis needs a method no built-in function has, define it once in the sheet's "functions" and call it from formulas, rather than pasting a computed number: it then recalculates when the data changes.`,
  `Give the inputs and ranges a model reads more than once a defined name in "names" (TaxRate, Sales), and a calculation written in more than one formula a named LAMBDA, so a formula says what it computes and an input is changed in one place.`,
  `Make a block of records with a header row a table in "tables" and write its formulas with structured references (Sales[Amount], [@Price]), so a formula says which column it reads and keeps reading all of it when the table's range is widened for new rows.`,
  `Tables go both ways with Excel: Download to Excel writes each sheet's "tables" as Excel tables, and opening an .xlsx keeps its Excel tables as the sheets' "tables", with formulas keeping their structured references (Sales[Amount], [@Amount]) and recalculating, so rows added in Excel are read; a table the workbook cannot hold (one without a header row, say) stays plain cells, formulas reading it keep their saved values, and the reply names it.`,
  `A pivot value may add "showAs": "percentOfGrandTotal", "percentOfColumnTotal" or "percentOfRowTotal" to show shares, "runningTotalIn" with a "baseField", or "differenceFrom" / "percentDifferenceFrom" with a "baseField" and a "baseItem" (an item, "(previous)" or "(next)"), the base field being one of the pivot's row or column fields; a date row or column field written {"field": "Date", "group": "year"|"quarter"|"month"} groups the dates.`,
  `Google Sheets functions work too, so a formula written from Sheets habit calculates: text and array functions (SPLIT, JOIN, REGEXMATCH, FLATTEN, SORTN, ARRAY_CONSTRAIN, ARRAYFORMULA, QUERY), counting and statistics functions (COUNTUNIQUE, COUNTUNIQUEIFS, ISBETWEEN, AVERAGE.WEIGHTED, MARGINOFERROR), validation functions (ISDATE, ISEMAIL, ISURL), conversion functions (EPOCHTODATE, TO_DATE, TO_PERCENT, TO_DOLLARS, TO_PURE_NUMBER, TO_TEXT), operator functions (ADD, MINUS, MULTIPLY, DIVIDE, EQ, NE, GT, GTE, LT, LTE, UMINUS, UPLUS, UNARY_PERCENT) and complex-number functions (IMLOG, IMTANH, IMCOTH).`,
  `QUERY's select, where, group by, pivot and order by take expressions as Google's Query Language does: + - * / on numbers, year, month (0-based), day, quarter, dayOfWeek, hour, minute, second, dateDiff, toDate, now, upper and lower, and label and format clauses naming selected items, e.g. =QUERY(A1:C100, "select A, sum(C)*1.1 where C > 0 group by A label sum(C)*1.1 'Total'", 1).`,
  `pandas-style analysis takes one formula too: summary functions (DESCRIBE, VALUECOUNTS, CORRMATRIX, COVMATRIX, GROUPBY, PIVOTBY), series functions (CUMSUM, CUMPROD, CUMMAX, CUMMIN, FILLNA, INTERPOLATE, DIFF, PCTCHANGE, ROLLING, RESAMPLE, ROLLING2, EXPANDING, SHIFT, RANKS, EMA, ZSCORE, OUTLIERS, AUTOCORREL, PACF, CCF, ADFULLER, DECOMPOSE, CUMCOUNT) over a row or column, interpolation functions (INTERP, SPLINE) for y at a new x from known x and y, binning and encoding functions (CUT, QCUT, DUMMIES), table-cleaning functions (DROPNA, DUPLICATED, DROPDUPLICATES, EXPLODE) and fuzzy-matching functions (FUZZYSCORE, FUZZYLOOKUP), e.g. =DESCRIBE(A1:C100, TRUE), =VALUECOUNTS(B2:B100), =FILLNA(B2:B100, "ffill"), =ROLLING(B2:B100, 7, AVERAGE), =ROLLING(B2:B100, "7D", AVERAGE, , A2:A100) for a 7-day window over irregular dates in A, =RESAMPLE(A2:A100, B2:B100, "MS", SUM) for monthly totals that keep the empty months (also "W", "W-MON", "QS", "YE-MAR", "7D"), =CUT(B2:B100, {0,18,65,120}), =DUMMIES(B1:B100, TRUE, TRUE) for a 0/1 column per category but the first (left out so a regression with a constant can take them), =INTERP(D2:D10, A2:A100, B2:B100), =SPLINE(D2:D10, A2:A100, B2:B100, "natural"), =DROPNA(A1:C100, {2,3}, "any", TRUE), =FILTER(A2:C100, DUPLICATED(A2:C100)) to show the rows that repeat, =EXPLODE(A1:C100, 3, ";", TRUE) to give a row per item of a list like "a;b;c", =FUZZYLOOKUP(B2:B100, C2:C100) to match each name in B to its nearest spelling in C ("Jon Smith" to "John Smith").`,
  `CUMSUM, DIFF, PCTCHANGE, SHIFT, RANKS, ROLLING, EXPANDING, EWM, FILLNA, INTERPOLATE and ZSCORE take a by argument of group keys (a column, or several columns for one key), their last but RANKS' fourth, to run within each group, as pandas groupby does, RESAMPLE's fifth argument does the same, spilling each group's keys before its periods, and CUMCOUNT numbers each group's rows from 0, e.g. =CUMSUM(C2:C100, A2:A100) for a running total per region.`,
  `RANKS takes a fifth argument TRUE to give each rank as a fraction, as pandas' rank with pct=True does.`,
  `Tables with header rows take table functions (APPEND, MERGE, MERGE.INTERVAL, SAMPLE, TABLE.COMPARE) as pandas does: APPEND(table1, [table2], …, [join]) stacks tables by header name (join "outer", the default, keeps every header, "inner" only shared ones), not by position as VSTACK does; MERGE(left, right, left_key, [right_key], [how], [suffixes], [indicator], [validate]) also takes how "cross" with both keys left out (every pair of rows), indicator TRUE with how "outer" for a "_merge" column naming the rows matched on one side only, and validate "one_to_one", "many_to_one" or "one_to_many" for #VALUE! instead of a join that silently multiplies rows; MERGE.INTERVAL(left, right, value_col, lo_col, hi_col, how, [closed]) joins each row to every interval holding its value (a price tier by quantity, a rate valid between two dates) rather than an approximate XLOOKUP; SAMPLE(table, n_or_frac, [seed], [replace], [has_header]) takes a row count or a share of rows (has_header TRUE when the range starts with its header row), the same seed giving the same rows as pandas' random_state; and TABLE.COMPARE(old, new, key, [has_header], [atol], [rtol]) spills a row per row added or removed and per changed value between two versions of a table, two numbers within atol + rtol × |new| counting as unchanged, e.g. =TABLE.COMPARE(A1:C50, A1:C60, 1).`,
  `Running and expanding statistics follow pandas too: =EXPANDING(B2:B100, AVERAGE) for a year-to-date mean, =B2:B100/CUMMAX(B2:B100)-1 for the drawdown from the peak so far, =ROLLING2(B2:B100, C2:C100, 20, CORREL) for a rolling correlation of two series.`,
  `GROUPBY and PIVOTBY take several aggregations at once as a row (or column) of functions, one column (or row) per function under its name, e.g. =GROUPBY(A2:A100, C2:C100, HSTACK(SUM, AVERAGE, COUNT)) for the total, mean and count of each group.`,
  `Survey weights and pre-aggregated counts take the weighted functions (AVERAGE.WEIGHTED, MEDIAN.WEIGHTED, PERCENTILE.WEIGHTED, STDEV.WEIGHTED), the weights in a range beside the values, e.g. =PERCENTILE.WEIGHTED(B2:B100, C2:C100, 0.9).`,
  `Sampled data takes numerical functions as numpy computes them: calculus functions (TRAPEZOID, GRADIENT), e.g. =TRAPEZOID(B2:B100, A2:A100) for the area under a curve over unevenly spaced x, =GRADIENT(B2:B100, A2:A100) for the rate of change at each point.`,
  `Cycles in a series take Fourier functions (FFT, IFFT, PERIODOGRAM) as numpy.fft and scipy.signal.periodogram compute them, at any length: =FFT(B2:B100) spills each bin as complex text that IMREAL, IMAGINARY and IMABS read (split TRUE, its third argument, gives real and imaginary columns instead), IFFT is its inverse divided by the length, and =PERIODOGRAM(B2:B100, 24) spills a row per frequency from 0 to the Nyquist frequency with its power beside it (fs 24 gives cycles per day for hourly samples), the period being 1 over the frequency of the largest power past frequency 0; the range holds only the series, as a blank cell answers #VALUE!.`,
  `Matrices take linear algebra functions (MSOLVE, MEIGEN, MSVD, MCHOLESKY, MRANK, MTRACE, MNORM) as numpy.linalg computes them: solve a system with =MSOLVE(B3:C4, A3:A4), the x with B3:C4·x = A3:A4, rather than MMULT(MINVERSE(…)); MEIGEN (of a symmetric matrix) spills the eigenvalues in the first row with each eigenvector in the column below its value, and MSVD the singular values in the first row with the matching column of U and then of V below each, or one part with "values", "vectors", "U" or "V".`,
  `Timestamps from logs and APIs take timestamp functions (ISO.TODATE, TZ.CONVERT): =ISO.TODATE(A2) reads ISO 8601 text such as "2024-03-10T12:00:00Z" as the instant in UTC, and =TZ.CONVERT(ISO.TODATE(A2), "UTC", "America/New_York") moves it to a time zone with daylight saving, so grouping events by the user's local day or hour is right all year.`,
  `Whether a finding could be chance takes one formula as well: significance functions (CORREL.TEST, OLS, OLS.RESID, VIF, LOGIT, LOGIT.PREDICT, TTEST.1SAMP, KRUSKAL.TEST, LEVENE.TEST, BARTLETT.TEST, FISHER.TEST, TUKEY.HSD, CHISQ.CONTINGENCY, CRAMERS.V, PROPORTIONS.ZTEST, MCNEMAR.TEST, PADJUST), e.g. =CORREL.TEST(B2:B100, C2:C100, "spearman"), =LEVENE.TEST(A2:A100, B2:B100, C2:C100), =TUKEY.HSD(A2:A100, B2:B100, C2:C100) for which groups differ, =CHISQ.CONTINGENCY(B3:C6) for whether two categories in a table of counts are related (its p value on the second row), =PROPORTIONS.ZTEST({120,150}, {1000,1000}) for an A/B test of two conversion rates, =OLS(A1:A100, B1:C100, TRUE, TRUE) for each coefficient's t, p and interval, =OLS(A1:A100, DUMMIES(B1:B100, TRUE, TRUE), TRUE, TRUE) to regress on a category, =LOGIT(--(B2:B100>25), C2:C100) for a yes/no outcome (a 0/1 column such as churned, or a condition made one with --), =LOGIT.PREDICT(--(B2:B100>25), C2:C100, {10;40}) for its probability at new x.`,
  `How large a difference is, next to its p value: effect-size and bootstrap functions (COHEN.D, HEDGES.G, BOOTSTRAP.CI, the last an interval for any statistic, reproducible from its seed), e.g. =COHEN.D(B2:B100, C2:C100), =BOOTSTRAP.CI(B2:B100, MEDIAN, 0.95, 2000, 1) for the lower and upper limits.`,
  `When a sheet runs one test per column or segment, adjust the p-values for the number of tests with PADJUST(p_values, [method], [alpha]) ("holm" by default, "bonferroni", "sidak", "holm-sidak", "hochberg" or "hommel" for the chance of any false discovery; "bh", "by" or "fdr_tsbh" for the false discovery rate, the two-stage "fdr_tsbh" at alpha, 0.05 by default), e.g. =PADJUST({0.01;0.04;0.03}, "bh") <= 0.05 over the p-values, rather than comparing each raw p-value with 0.05.`,
  `The hypothesis test functions (T.TEST, TTEST.1SAMP, MANNWHITNEY.TEST, WILCOXON.TEST, KS.TEST, SHAPIRO.TEST, KRUSKAL.TEST, FRIEDMAN.TEST, LEVENE.TEST, BARTLETT.TEST, ANOVA.TEST, FISHER.TEST) take a last TRUE (KS.TEST in its two-sample form) that spills statistic and pvalue (and df for the t-tests) for reporting results like "U = 21, p = .14"; MANNWHITNEY.TEST, WILCOXON.TEST and the two-sample KS.TEST take "less" or "greater" before it, and the t-tests' tails take those words too.`,
  `More tests answer as scipy and statsmodels do: normality functions (NORMAL.TEST, SKEW.TEST, KURT.TEST), two-sample functions (FLIGNER.TEST, MOOD.TEST, ANSARI.TEST, BRUNNERMUNZEL.TEST), the first three for equal spreads and the last for two samples without equal variances, table test functions (COCHRANQ.TEST, TREND.TEST, MANTELHAENSZEL.TEST) for subjects × treatments, a trend across ordered groups and one a, b, c, d row per 2×2 stratum, and specification test functions (WHITE.TEST, RESET.TEST, GOLDFELDQUANDT.TEST) on a regression's known_y and known_x; NORMAL.TEST, SKEW.TEST, KURT.TEST, MOOD.TEST, ANSARI.TEST, BRUNNERMUNZEL.TEST, COCHRANQ.TEST and TREND.TEST answer p, and statistic and p with a last TRUE, e.g. =NORMAL.TEST(B2:B100, TRUE).`,
  `A rate from a small sample (conversions, defects) takes proportion functions (BINOM.TEST, PROPORTION.CI) rather than the normal approximation: =BINOM.TEST(7, 20, 0.5) for the exact binomial test's p value that the rate is 0.5 ("less" or "greater" after it for one side), =PROPORTION.CI(7, 20) for the Wilson score interval spilled as lower and upper (method "beta" for the exact Clopper-Pearson interval, "jeffreys", "agresti_coull" or "normal").`,
  `For sample size or power, power functions (POWER.TTEST, POWER.PROPORTIONS) answer the one of their arguments left out, as statsmodels' solve_power does: POWER.TTEST(effect_size, [nobs], [alpha], [power], [ratio], [alternative]) the effect size, nobs (the first group's n, the second's being ratio × nobs) or power, POWER.PROPORTIONS(p1, p2, [nobs], [alpha], [power]) the n per group or power, e.g. =POWER.TTEST(0.5, , 0.05, 0.8) for the n of each of two equal groups.`,
  `Summaries DESCRIBE leaves out take summary statistics functions (MAD, SEM, IQR, VARIATION, ENTROPY) as scipy.stats computes them: =MAD(B2:B100, "normal") for a spread resistant to outliers, =SEM(B2:B100) for the standard error of the mean, =VARIATION(B2:B100) for the coefficient of variation, =ENTROPY(B2:B10, , 2) for the entropy of a distribution in bits (a second distribution as q gives the divergence of one from the other).`,
  `A distribution of data takes numpy-style distribution functions (QUANTILE, HISTOGRAM, KDE): QUANTILE(data, q, [method]) with numpy's methods ("linear", the default, as PERCENTILE.INC, "lower", "higher", "midpoint", "nearest", "hazen", "weibull", "median_unbiased", "normal_unbiased" and the inverted-CDF ones), HISTOGRAM(data, [bins], [density]) with bins "auto" (the default), "fd", "sturges", "scott", "rice", "sqrt", "doane", a count or a row or column of edges, spilling each bin's left edge, right edge and count (or density), and KDE(data, x, [bw_method], [weights]) as scipy's gaussian_kde at each x, e.g. =HISTOGRAM(B2:B100, "sturges").`,
  `Which distribution a sample follows takes scipy.stats family functions (DIST, DIST.FIT, KS.1SAMP) for norm, lognorm, expon, gamma, weibull_min, cauchy, laplace, logistic, uniform, gumbel_r, gumbel_l, rayleigh, t, triang, pareto, genpareto, genextreme and truncnorm: DIST.FIT(data, dist, [loc]) spills the maximum-likelihood parameters (shapes first) with loglik and aic, the lowest aic fitting best; DIST(dist, x, [params], [kind]) answers the pdf, cdf, sf or ppf, params being DIST.FIT's spill itself if you like; KS.1SAMP(data, dist, [params]) spills kstest's statistic and p value, e.g. =DIST.FIT(A3:A100, "gamma").`,
  `A 2x2 table takes contingency functions (ODDSRATIO, RELATIVERISK) as scipy.stats.contingency: ODDSRATIO(table, ["conditional"|"sample"], [confidence], [alternative]) and RELATIVERISK(exposed_cases, exposed_total, control_cases, control_total, [confidence]) each spill the statistic, low and high, to report beside FISHER.TEST, e.g. =ODDSRATIO({12,5;3,9}); CHISQ.CONTINGENCY(observed, [correction], [lambda_], [residuals]) takes lambda_ "log-likelihood" for a G-test, and residuals TRUE adds Pearson and adjusted residuals, an adjusted one beyond 2 marking a cell that drives the association.`,
  `An analysis of variance table takes ANOVA functions (ANOVA.TABLE, ANOVA2, ANOVA.RM, MANOVA), each spilling its table: ANOVA.TABLE(range1, range2, …) for one factor as the Analysis ToolPak (a last "welch" for unequal variances, which ANOVA.TEST also takes), ANOVA2(table, [rows_per_sample], [effect_sizes]) for two factors, the row factor down with rows_per_sample rows per level and the column factor across, effect_sizes TRUE adding partial eta squared, ANOVA.RM(values, subjects, within1, [within2], [has_header]) for repeated measures in long format (a row per observation, a balanced design), and MANOVA(responses, groups, [has_header]) for several responses across groups (Wilks' lambda, Pillai's trace, the Hotelling-Lawley trace and Roy's root), e.g. =ANOVA.TABLE(B2:B30, C2:C30).`,
  `To show two groups are equivalent within a margin (not merely not different), use TOST(range1, range2, low, upp, [type], [detail]), statsmodels' two one-sided t-tests read like T.TEST (type 1 paired, 2 pooled, 3 Welch), p < 0.05 meaning the mean difference lies inside low to upp; to test a statistic no textbook test covers (a median, a trimmed mean, a ratio), use PERMUTATION.TEST(range1, range2, LAMBDA(a, b, …)), which spills statistic and pvalue as scipy.stats.permutation_test does, exact when resamples covers every split; both are resampling and equivalence functions (TOST, PERMUTATION.TEST), e.g. =TOST(B2:B50, C2:C50, -5, 5).`,
  `Survey and rater data (subjects in rows, items or raters in columns) take reliability functions (CRONBACH.ALPHA, ICC, FLEISS.KAPPA, KRIPPENDORFF.ALPHA, KENDALL.W): CRONBACH.ALPHA(items) for scale reliability, ICC(data, [type]) for intraclass correlation ("ICC1" to "ICC3k"; left out, the whole table), FLEISS.KAPPA(ratings) and KRIPPENDORFF.ALPHA(data, [level]) for agreement among several raters (Krippendorff taking blanks as missing ratings), and KENDALL.W(data) for agreement on rankings, COHEN.KAPPA staying for two raters, e.g. =CRONBACH.ALPHA(A2:C100).`,
  `A Bayesian estimate with a credible interval takes Bayesian functions (BAYES.BINOMIAL, BAYES.POISSON, BAYES.NORMAL, BAYES.ABTEST): BAYES.BINOMIAL for a rate from successes and trials, BAYES.POISSON for a count rate over an exposure, BAYES.NORMAL for the mean of a range, and BAYES.ABTEST(successes_a, trials_a, successes_b, trials_b) to compare two conversion rates, answering the probability that B beats A by default, or with its part "expected_loss" the rate lost by choosing B, or "lift_interval" the interval of B/A − 1, e.g. =BAYES.ABTEST(120, 1000, 150, 1000).`,
  `Durations where some subjects have not had the event yet (churn, time to failure) take survival functions (KAPLANMEIER, LOGRANK.TEST, COXPH, COXPH.PREDICT), events being 1 for the event and 0 for censored: KAPLANMEIER(durations, events, [has_header], [part]) for the survival curve (part "median" for the median survival time), LOGRANK.TEST(durations, events, groups) to compare groups, COXPH(durations, events, covariates, [ties], [has_header], [strata]) for the Cox proportional hazards regression's hazard ratios with their intervals, as statsmodels' PHReg, and COXPH.PREDICT(durations, events, covariates, new_covariates, [part]) for each new row's hazard ratio relative to all covariates at zero, or with part "survival" its survival curve.`,
  `Regression beyond OLS takes statsmodels' and scipy's regression functions (OLS.PREDICT, OLS.INFLUENCE, WLS, POISSON.REG, GLM, RLM, QUANTREG, QUANTREG.PREDICT, THEILSLOPES, SIEGELSLOPES): OLS.PREDICT(known_y, [known_x], [new_x], [alpha]) spills the mean at each new x, its standard error, the mean's interval and the interval for a new observation; OLS.INFLUENCE(known_y, [known_x]) spills each row's Cook's distance, studentized residuals, leverage and DFFITS, to find the points that move a regression; WLS(known_y, [known_x], weights) fits observations of unequal weight, POISSON.REG(known_y, [known_x]) counts (orders, defects, visits), and GLM(known_y, [known_x], [family], [link], …, [trials_or_alpha]) "gaussian", "binomial" (known_y successes of trials), "poisson", "gamma" or "negativebinomial" with any link the family takes; RLM(known_y, known_x, [norm], [tuning]) (Huber or bisquare) and THEILSLOPES(known_y, known_x, [alpha]) or SIEGELSLOPES(known_y, known_x, [method]) fit a line one outlier should not drag; QUANTREG(known_y, known_x, q) and QUANTREG.PREDICT(known_y, known_x, q, [new_x]) a conditional quantile such as the 90th percentile of y given x, e.g. =THEILSLOPES(B2:B50, A2:A50).`,
  `OLS(known_y, known_x, , , "cluster", groups) gives cluster-robust standard errors and OLS(known_y, known_x, , , "HAC:L") Newey-West ones with maxlags L, both tested by z as statsmodels does; WLS takes the same cov_type after its summary argument.`,
  `With many correlated predictors or more predictors than rows, prefer penalised regression functions (RIDGE, LASSO, ELASTICNET, ELASTICNET.CV) to OLS: RIDGE and LASSO(known_y, known_x, alpha, [standardize]) and ELASTICNET(known_y, known_x, alpha, l1_ratio, [standardize]) on scikit-learn's penalty scale (standardize TRUE puts the x on one scale), with LASSO's or ELASTICNET's alpha (l1_ratio above 0) picked by ELASTICNET.CV(known_y, known_x, l1_ratio), e.g. =ELASTICNET(A2:A100, B2:C100, 0.1, 0.5).`,
  `Classes, groups and panels take model functions (MNLOGIT, MNLOGIT.PREDICT, ORDLOGIT, MIXEDLM, MIXEDLM.RANDOM, IV2SLS, PANELOLS): MNLOGIT(known_y, known_x) for an outcome of three or more classes (statsmodels' MNLogit, the first sorted class the reference) and MNLOGIT.PREDICT for each class's probability; ORDLOGIT(known_y, known_x, [distr], [has_header], [order]) for an ordered outcome such as a 1-5 rating, order giving text classes' order; MIXEDLM(known_y, known_x, groups, [random_x], [reml], [has_header]) for grouped or repeated data (a random intercept per group and optional random slopes, REML by default) and MIXEDLM.RANDOM with the same arguments for each group's random effects; IV2SLS(known_y, [exog], endog, instruments) for two-stage least squares and PANELOLS(known_y, known_x, entity, [time], [entity_effects], [time_effects]) for the fixed-effects panel estimator, as linearmodels with cov_type "unadjusted", "robust" or "clustered".`,
  `For a curve not linear in its parameters (saturating growth, an exponential with an offset, dose-response) fit CURVEFIT(known_y, known_x, model, [initial]) with model "exp", "exp_offset", "power", "logistic", "gompertz" or a LAMBDA(x, a, b, …) written to work on the whole x column: it spills each parameter with its standard error as scipy's curve_fit, and answers #NUM! when it does not converge, which a closer initial guess usually cures; with it, curve-fitting functions (CURVEFIT, POLYFIT, POLYVAL, POLYROOTS, POLYDER, POLYINT) include numpy.polynomial's, POLYFIT(x, y, degree, [weights]) and POLYVAL(x, coefficients) among them, with coefficients lowest degree first, the reverse of LINEST's order, e.g. =POLYFIT(A2:A100, B2:B100, 2).`,
  `To score a model, use scikit-learn's scoring functions (CONFUSION.MATRIX, CLASSIFICATION.SCORE, COHEN.KAPPA, ROC.AUC, AVERAGE.PRECISION, CLASSIFICATION.CURVE, LOG.LOSS, BRIER.SCORE, REGRESSION.SCORE): CONFUSION.MATRIX(actual, predicted) counts with the labels sorted; CLASSIFICATION.SCORE(actual, predicted, [metric], [average]) is "accuracy", "balanced_accuracy", "mcc", "precision", "recall" or "f1", average "binary" (1 the positive class) or "macro", "weighted" or "micro" for text or multi-class labels; COHEN.KAPPA(rater1, rater2, [weights]) is agreement beyond chance; ROC.AUC and AVERAGE.PRECISION(actual, scores) score ranking scores, and CLASSIFICATION.CURVE(actual, scores, ["roc"|"pr"]) spills the points behind them to chart; LOG.LOSS and BRIER.SCORE score predicted probabilities; REGRESSION.SCORE(actual, predicted, [metric]) is "r2", "mae", "rmse" or "mape"; a pair with a blank cell is left out, e.g. =ROC.AUC(--(B2:B100>25), C2:C100).`,
  `Quick supervised classification beside the data takes classifier functions (LDA, QDA, NAIVEBAYES, KNN, KNN.REGRESS) as scikit-learn: LDA, QDA and NAIVEBAYES(known_x, known_y, [new_x], [output]) and KNN(known_x, known_y, new_x, k, [weights], [output]) spill each predicted label, or with output "proba" a header of classes over each row's probabilities (LDA also "transform" for the discriminant projection), and KNN.REGRESS averages the k nearest numeric y; use MNLOGIT when coefficients and p-values are wanted, e.g. =KNN(B2:C100, --(A2:A100>50), B2:C3, 5).`,
  `Segmentation takes clustering functions (KMEANS, CLUSTERS, DBSCAN, DISTANCE.MATRIX, MAHALANOBIS, CLUSTER.SCORE, CLUSTER.AGREEMENT) as scikit-learn and scipy compute them: KMEANS(data, k, [seed]) (a seed reproduces scikit-learn's random_state), CLUSTERS(data, n) hierarchical as scipy's fcluster, DBSCAN(data, eps, [min_samples]), DISTANCE.MATRIX(a, [b], [metric]), MAHALANOBIS(x, data) for a multivariate outlier, CLUSTER.SCORE(data, labels, [metric], [distance]) to judge a clustering ("silhouette", the default, "silhouette_samples", "calinski_harabasz" or "davies_bouldin") and CLUSTER.AGREEMENT(labels_true, labels_pred, [metric]) to compare one with known groups ("ari", the default, "nmi", "mi", "homogeneity", "completeness" or "v_measure"), e.g. =CLUSTER.SCORE(B2:C100, KMEANS(B2:C100, 3)).`,
  `Dimension reduction and missing values take data-preparation functions (PCA, FACTOR.ANALYSIS, IMPUTE): PCA(data, [n_components], [standardize], [part], [has_header]) (part "summary", "loadings" or "scores") and FACTOR.ANALYSIS(data, n_factors, [rotation], [part], [has_header]) (rotation "varimax", "promax" or "none") rather than MEIGEN of CORRMATRIX by hand, and IMPUTE(data, [method], [k], [has_header]) to fill blanks in a numeric table before a regression or a clustering ("mean", "median", "most_frequent" or "knn", as scikit-learn's imputers), e.g. =PCA(A1:C100, 2, TRUE, "loadings", TRUE), =IMPUTE(A1:C100, "knn", 5, TRUE).`,
  `To tame outliers or skew before a regression, transform functions (WINSORIZE, BOXCOX, YEOJOHNSON) apply scipy's: WINSORIZE(data, lower, [upper]) clips each tail as mstats.winsorize, and BOXCOX(data, [lambda], [part]) and YEOJOHNSON(data, [lambda], [part]) are the power transforms, lambda by maximum likelihood when left out (part "lambda" answers it), e.g. =BOXCOX(A3:A50).`,
  `A noisy series takes smoothing functions (EWM, LOWESS, SAVGOL, CONVOLVE, FINDPEAKS): EWM(values, decay, [kind], [function], [adjust], [min_periods]) is pandas' ewm, the exponentially weighted "mean" (the default), "std" or "var", decay read by kind "alpha" (the default), "span", "com" or "halflife"; LOWESS(known_y, [known_x], [frac], [iterations], [delta]) smooths as statsmodels' lowess, spilling the fitted y; SAVGOL(values, window_length, polyorder, [deriv], [delta], [mode]) is scipy's savgol_filter and CONVOLVE(a, v, [mode]) numpy's convolve; and FINDPEAKS(values, [height], [distance], [prominence]) spills each peak's position, value and prominence as scipy's find_peaks, to find spikes or seasonal highs, e.g. =FINDPEAKS(B2:B100, , 7, 10).`,
  `Forecasting a series takes time-series model functions (AUTOREG, ARIMA, ARIMA.FILTER, STATESPACE.LEVEL, ETS, HOLTWINTERS, THETA, VECTOR.AUTOREG, GARCH) as statsmodels and the arch package fit them: AUTOREG(values, lags, [horizon], [trend]) for a quick baseline from the series' own past, spilling each coefficient and then the forecasts; ARIMA(values, order, [seasonal_order], [horizon], [exog], [future_exog], [trend], [part]) for ARIMA or SARIMAX by exact likelihood (part "forecast" for the mean, standard error and 95% bounds, or "residuals"), ARIMA.FILTER(values, order, params, …) for the forecast at given parameters and STATESPACE.LEVEL(values, [trend], [part], [horizon]) for a local level's smoothed level; ETS(values, model, [period], [horizon], [part], [seed]) by its code ("ANN", "AAdN", "MAdM", …), HOLTWINTERS(values, [model], [period], [horizon], [part]) and THETA(values, [period], [horizon], [theta], [part]); VECTOR.AUTOREG(data, [lags], [trend], [horizon], [part], [has_header]) for several series one per column (lags a number, "aic" or "bic"; part "coefficients", "forecast" or "irf"); GARCH(returns, [p], [q], [dist], [horizon], [part]) for volatility, returns best in percent (part "volatility" or "forecast"), e.g. =AUTOREG(B2:B100, 2, 5).`,
  `Before modelling a series, check it with series diagnostic functions (ADFULLER, KPSS.TEST, GRANGER.TEST, COINT.TEST, JOHANSEN.TEST, STL, MSTL, CHANGEPOINTS): read ADFULLER (null: a unit root) together with KPSS.TEST(values, ["c"|"ct"], [nlags]) (null: stationary), and DIFF a series with a unit root; GRANGER.TEST(y, x, maxlag) asks whether past x helps predict y, the series tested for being caused coming first; COINT.TEST(y, x, [trend], [maxlag], [autolag]) is the Engle-Granger cointegration test and JOHANSEN.TEST(data, det_order, k_ar_diff) spills Johansen's trace and max-eigenvalue statistics per rank with their critical values; STL(values, period, [robust]) splits a series into trend, season and residual with a value at every point (MSTL(values, {24, 168}) for several seasonal periods at once); and CHANGEPOINTS(values, "pelt", penalty), or CHANGEPOINTS(values, "dynp", count) for exactly count changes, spills where each new segment starts, counted from 1, e.g. =STL(B2:B100, 7).`,
  `Calculus on a LAMBDA takes calculus functions (INTEGRATE, INTEGRATE2, ROOT, DERIVATIVE, DERIV.TEXT, TAYLOR, ODE.SOLVE, SIMPSON, CUMTRAPZ): INTEGRATE(LAMBDA(x, …), lower, upper) (limits may be "inf" or "-inf"), ROOT(LAMBDA(x, …), lower, upper) for a root in a bracket that changes sign (or ROOT(lambda, guess) from one guess) and DERIVATIVE(LAMBDA(x, …), x, [order]) for a first or second derivative each answer #NUM! when its method does not converge; INTEGRATE2(lambda, a, b, g, h) is a double integral of a LAMBDA(x, y), g and h numbers or LAMBDAs of x; DERIV.TEXT(lambda, [parameter], [order]) writes a LAMBDA's derivative as formula text (DERIV.TEXT(LAMBDA(x, x^2)) is "2*x") and TAYLOR(lambda, x0, order) spills the Taylor coefficients, both over arithmetic, comparisons, IF and the elementary functions (a cell or a name being a constant) and #VALUE! for anything else; ODE.SOLVE(lambda, t_span, y0, [t_eval], [method], [rtol], [atol]) solves dy/dt for a LAMBDA of t and the row y as scipy's solve_ivp, a row per time; and SIMPSON(y, [x]) and the running total CUMTRAPZ(y, [x]) integrate sampled data, e.g. =SIMPSON(B2:B100, A2:A100).`,
  `Optimisation as a live formula takes optimisation functions (MINIMIZE.SCALAR, MINIMIZE, MAXIMIZE.SCALAR, MAXIMIZE, LINPROG, MILP): MINIMIZE.SCALAR(lambda, [lower], [upper]) spills the x minimising a LAMBDA and the minimum; MINIMIZE(lambda, start, [lower_bounds], [upper_bounds], [method]) passes the LAMBDA one table shaped as start and spills x, the minimum and the evaluations used; linear constraints A_ub·x ≤ b_ub and A_eq·x = b_eq follow method as [A_ub], [b_ub], [A_eq], [b_eq], solved by method "slsqp" (the default with them), e.g. =MINIMIZE(LAMBDA(p, SUMSQ(p)), {3,-1}, , , , , , {1,1}, 1), #N/A when infeasible, and that search can stop short of the minimum without an error, so check it from another start; MAXIMIZE.SCALAR and MAXIMIZE find the maximum; each is #NUM! when the search does not converge; LINPROG(c, [A_ub], [b_ub], [A_eq], [b_eq], [bounds], [duals]) minimises c·x under A_ub·x ≤ b_ub, A_eq·x = b_eq and bounds (x ≥ 0 by default) as scipy's linprog, spilling x then the objective (and the marginals with duals TRUE), and MILP takes integrality (1 whole, 0 continuous) in place of duals, both #NUM! when infeasible or unbounded, for live transport, blending and assignment models, e.g. =LINPROG({-1,-2}, {1,1;1,3}, {4;6}).`,
  `Beyond INTERP, SPLINE's method "pchip" keeps a curve's shape (monotone, no overshoot) and "akima" follows it with less wiggle, and scipy's interpolation functions (INTERP2, SMOOTHSPLINE, ISOTONIC, GRIDDATA, RBF) cover the rest: INTERP2(x, y, grid_x, grid_y, grid_values, [method], [extrapolate]) reads a two-key table (rates by term and amount), grid_x along the top, grid_y down the side and grid_values a row per y, by "linear", "nearest" or "cubic", a point outside the grid #N/A unless extrapolate is TRUE; SMOOTHSPLINE fits a smoothing spline to noisy data, ISOTONIC a non-decreasing (or non-increasing) fit, and GRIDDATA or RBF interpolate scattered 2-D points, e.g. =ISOTONIC(B2:B100).`,
  `Signals take scipy.signal functions (BUTTER, CHEBY1, FIRWIN, LFILTER, FILTFILT, MEDFILT, DETREND, WELCH, CSD, COHERENCE, RFFT, FFTFREQ, RFFTFREQ, HILBERT, CORRELATE, WINDOW): BUTTER(N, Wn, [btype], [fs]) and CHEBY1(N, rp, Wn, [btype], [fs]) design an IIR filter as second-order sections and FIRWIN(numtaps, cutoff, [window], [pass_zero], [fs]) a FIR filter, applied with LFILTER(sos, x) or LFILTER(b, a, x), or with no phase shift by FILTFILT; MEDFILT(x, [kernel_size]) removes spikes and DETREND(x, ["linear"|"constant"]) a trend; WELCH(x, [fs], [nperseg]) gives the averaged power spectral density (CSD and COHERENCE for two signals), RFFT with RFFTFREQ (or FFT with FFTFREQ) the bins and their frequencies, HILBERT(x, "envelope") the amplitude envelope, CORRELATE(a, b) each lag beside its cross-correlation, to find a delay, and WINDOW(name, N) a taper, e.g. =FILTFILT(BUTTER(4, 0.1), B2:B100).`,
  `Matrices beyond those take more matrix functions (MEIG, MQR, MLU, MPINV, MLSTSQ, MPOWER, MEXP, MKRON, MCOND, MNULL, MORTH) as numpy.linalg and scipy.linalg compute them: MEIG(A, [part]) gives the eigenvalues and vectors of any square matrix, complex ones as IM text, MPINV(A, [rcond]) the pseudo-inverse, MLSTSQ(A, B, [rcond]) least squares with the rank below, MPOWER(A, n) and MEXP(A) the matrix power and exponential, e.g. =MLSTSQ(B2:C100, A2:A100).`,
  `scipy.special's special functions (ZETA, DIGAMMA, POLYGAMMA, BETA, GAMMAINC, BETAINC, EXPINT, EI, LAMBERTW, LEGENDRE, ELLIPK, ELLIPE, HYP2F1, AIRY, FRESNEL, SICI, SHICHI, DAWSON, ERFINV, ERFCINV, ERFCX, SPHBESSELJ, SPHBESSELY, STRUVE, HERMITE, LAGUERRE, CHEBYSHEVT, CHEBYSHEVU, JACOBIP, GEGENBAUER, GAUSSNODES) are formulas too: ELLIPK and ELLIPE take m = k², LAMBERTW(x, [branch]) branch 0 or -1, and a pole or an argument outside the real domain is #NUM!, e.g. =ZETA(2).`,
  `Exact integer number theory takes number-theory functions (ISPRIME, FACTORINT, PRIMES, NEXTPRIME, TOTIENT, MODPOW, MODINV, RATIONAL) as sympy computes them: FACTORINT spills prime and exponent rows, PRIMES(lower, upper) spills the primes with both ends included, MODPOW(base, exponent, modulus), MODINV(a, modulus) and RATIONAL(x, [max_denominator], ["text"|"numerator"|"denominator"]); give an integer past 2^53 as quoted digit text, and an answer past 2^53 comes back as digit text, e.g. =FACTORINT(360).`,
  `To list choices rather than count them, combinatorics functions (COMBINATIONS, PERMUTATIONS, CARTESIAN, SETUNION, SETINTERSECT, SETDIFF, STIRLING2, BELL, CATALAN) spill a row per tuple from COMBINATIONS(items, k), PERMUTATIONS(items, [k]) or CARTESIAN(list1, [list2], …) (#NUM! when the rows would not fit the sheet), a column from SETUNION, SETINTERSECT and SETDIFF(a, b, [sorted]), comparing as UNIQUE does, and STIRLING2(n, k) and BELL(n) count set partitions and CATALAN(n) noncrossing ones, exactly up to 2^53, e.g. =COMBINATIONS(A2:A6, 2).`,
  `Random numbers in cells take random-draw functions (RANDOM.DRAW, SOBOL, HALTON, LHS): RANDOM.DRAW(family, params, n, [seed]) spills numpy-identical draws from "normal", "uniform", "triangular", "pert", "lognormal", "gamma", "weibull", "expon" or "beta", as the simulate request draws them, and SOBOL, HALTON and LHS spill quasi-random or Latin-hypercube points in d dimensions for a design of experiments; a seed makes RANDOM.DRAW's and LHS's draws repeatable, and SOBOL and HALTON are fixed sequences, e.g. =RANDOM.DRAW("gamma", {2, 3}, 10, 42).`,
  `Risk over a price or return column takes risk functions (MAXDRAWDOWN, CAGR, VOLATILITY, SHARPE, SORTINO, VAR.HIST, VAR.PARAM, CVAR, CAPM.BETA) instead of building them from STDEV and PERCENTILE: MAXDRAWDOWN(prices), CAGR(prices, [periods_per_year]), VOLATILITY(returns, [periods_per_year]), SHARPE(returns, [risk_free], [periods_per_year]), SORTINO(returns, [target], [periods_per_year]), VAR.HIST and VAR.PARAM(returns, [confidence]), CVAR(returns, [confidence], ["historical"|"parametric"]) and CAPM.BETA(returns, benchmark) follow pandas and numpy (the sample deviation, numpy's linear quantile), report VaR as a return (a loss is negative), and annualise only when periods_per_year is given (252 for daily, 12 for monthly), e.g. =SHARPE(B2:B100, 0, 252).`,
  `Options take option functions (BLACKSCHOLES, IMPLIEDVOL, BINOMIAL.OPTION) as QuantLib prices them: BLACKSCHOLES("call"|"put", S, K, T, r, σ, [q], [output]) the price or, by output, "delta", "gamma", "vega", "theta" or "rho"; IMPLIEDVOL("call"|"put", price, S, K, T, r, [q]) the volatility backed out of a price; BINOMIAL.OPTION(type, S, K, T, r, σ, [q], [steps], ["american"|"european"]) an American option; T is in years, r and q are annual and continuously compounded and σ is the annual volatility, and each answers element by element over a range of strikes or expiries, e.g. =BLACKSCHOLES("call", 100, 105, 0.5, 0.03, 0.2).`,
  `Places take geometry functions (GEODIST, NEAREST, POLYGON.AREA, POLYGON.CENTROID, POINT.IN.POLYGON, CONVEXHULL): GEODIST(lat1, lon1, lat2, lon2, ["km"|"m"|"mi"|"nmi"], ["wgs84"|"sphere"]) on the WGS84 ellipsoid by default, element by element over ranges, instead of a hand-typed haversine; NEAREST(points, queries, [k], ["euclidean"|"haversine"]) spills each query's k nearest point row numbers then distances; and POLYGON.AREA, POLYGON.CENTROID, POINT.IN.POLYGON(polygon, points, [boundary]) and CONVEXHULL(points) work over x, y rows, e.g. =GEODIST(35.68, 139.77, 51.51, -0.13).`,
  `A network held as an edge table (source, target, optional weight) takes graph functions (GRAPH.PATH, GRAPH.DISTANCES, GRAPH.CENTRALITY, GRAPH.COMPONENTS, GRAPH.TOPOSORT, GRAPH.MST) as networkx answers them: GRAPH.PATH(edges, source, target, [directed]) the shortest route and its total, GRAPH.DISTANCES(edges, source, [directed]) the distance to every reachable node, GRAPH.CENTRALITY(edges, [measure], [directed]) "betweenness", "degree", "closeness" or "pagerank" per node, GRAPH.COMPONENTS(edges) the group each node belongs to, GRAPH.TOPOSORT(edges) an order that respects every dependency and GRAPH.MST(edges) the minimum spanning tree (a forest when the graph is disconnected), e.g. =GRAPH.COMPONENTS(A2:B20).`,
  `Working days take calendar functions (HOLIDAYS): HOLIDAYS(country, first_year, [last_year], [names]) spills a country's public holidays for 1980–2050 as the Python holidays package lists them ("JP" with its substitute and citizens' holidays, "US" federal, a US state or territory as "US-" and its postal code, "GB", "GB-ENG", "GB-NIR", "GB-SCT" or "GB-WLS"; "US-CA" only to 2035), a column of dates to pass straight to WORKDAY or NETWORKDAYS instead of typing holiday lists, names TRUE adding the names, e.g. =HOLIDAYS("US-TX", 2026), =WORKDAY(A2, 10, HOLIDAYS("JP", 2026, 2027)).`,
  `Text to match or de-duplicate takes Unicode functions (UNICODE.NORMALIZE, HIRAGANA, KATAKANA), each element by element over a range: UNICODE.NORMALIZE(text, form) gives "NFC", "NFD", "NFKC" or "NFKD" as Python's unicodedata.normalize, NFKC turning half-width katakana and full-width letters and digits into their standard forms before matching, and HIRAGANA(text) and KATAKANA(text) convert full-width katakana to hiragana and back as jaconv does, e.g. =UNICODE.NORMALIZE(A1:A10, "NFKC").`,
];

/** Guidance for the model on using the tool, added to the host's system prompt. */
export const SYSTEM_PROMPT = SYSTEM_PROMPT_SENTENCES.join(" ");
