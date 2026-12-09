// The defined names an Excel download writes: each name Excel reads as this engine does, its definition in Excel's
// grammar with its references absolute, and for each sheet the spellings its formulas may keep. A named LAMBDA is
// written as Excel stores one (excelLambda.ts); a name spelled as a function never holds one (definedNames.ts). A
// circular name is left out, and so is one holding a 3-D reference no function reads (threeDReferences.ts).

import type * as XLSX from "xlsx";
import { everyName, isLambdaBody, namesSeenBy, namesSeenFrom, nameTableOf, type DefinedName, type NamedSheet, type NameTable } from "../engine/definedNames";
import { isCircularIn } from "../engine/definedNameScope";
import { functionRegistry } from "../engine/registry";
import { readsEverySpan } from "../engine/threeDReferences";
import { definedNameKey } from "./excelFormulaAllowlist";
import { excelStoredFormula } from "./xlsxFormula";

/** The names a workbook's download writes, and what each sheet's formulas may use of them. */
export interface WrittenNames {
  /** Each name written, as SheetJS writes `Workbook.Names`. */
  names: XLSX.DefinedName[];
  /** For each sheet, by index, the written names its formulas see, spelled as definedNameKey spells them. */
  seen: ReadonlySet<string>[];
  /** For each sheet, by index, those of `seen` that are LAMBDAs, which its formulas may only call. */
  lambdas: ReadonlySet<string>[];
}

const isLambdaName = (defined: DefinedName): boolean => isLambdaBody(defined.body);

const lambdasOf = (written: ReadonlySet<DefinedName>): ReadonlySet<DefinedName> => new Set([...written].filter(isLambdaName));

/** The keys of the names of `written` a formula seeing `seen` reads: those seen, and every sheet's own written with its sheet. */
function writtenSpellings(seen: ReadonlyMap<string, DefinedName>, written: ReadonlySet<DefinedName>): ReadonlySet<string> {
  const unqualified = [...seen].filter(([, defined]) => written.has(defined)).map(([spelling]) => spelling);
  const qualified = [...written].filter((defined) => defined.scope === "sheet").map((defined) => definedNameKey(defined.name, { first: defined.sheet }));
  return new Set([...unqualified, ...qualified].filter((key): key is string => key !== null));
}

/** `defined`'s definition as Excel stores it, with the names of `written` readable in it; null when Excel would not read it so. */
function storedDefinition(table: NameTable, defined: DefinedName, written: ReadonlySet<DefinedName>): string | null {
  // A formula reads a name's text in brackets, where a 3-D reference no function reads is this engine's own error.
  if (!readsEverySpan(`(${defined.body})`)) return null;
  const seen = namesSeenBy(table, defined);
  const definedNames = writtenSpellings(seen, written);
  const lambdaNames = writtenSpellings(seen, lambdasOf(written));
  return excelStoredFormula(defined.body, { definedNames, lambdaNames, absoluteReferences: true, namedLambda: isLambdaName(defined) });
}


/** Each of `candidates` Excel reads as written, by its stored definition: one using a name that is dropped is dropped too. */
function storedNames(table: NameTable, candidates: readonly DefinedName[]): ReadonlyMap<DefinedName, string> {
  const written = new Set(candidates);
  const stored = candidates.flatMap((defined): [DefinedName, string][] => {
    const ref = storedDefinition(table, defined, written);
    return ref === null ? [] : [[defined, ref]];
  });
  return stored.length === candidates.length
    ? new Map(stored)
    : storedNames(
        table,
        stored.map(([defined]) => defined),
      );
}

/** `defined` as SheetJS writes it, with its comment: a sheet's own name with the index of its sheet. */
function xlsxName(defined: DefinedName, ref: string, sheets: readonly NamedSheet[]): XLSX.DefinedName {
  const written = { Name: defined.name, Ref: ref, ...(defined.comment === undefined ? {} : { Comment: defined.comment }) };
  if (defined.scope === "workbook") return written;
  return { ...written, Sheet: sheets.findIndex((sheet) => sheet.name.toUpperCase() === defined.sheet.toUpperCase()) };
}

/** The defined names of `sheets` an Excel download writes, and the ones each sheet's formulas may keep. */
export function writtenNames(sheets: readonly NamedSheet[]): WrittenNames {
  const table = nameTableOf(sheets, (name) => functionRegistry.isBuiltIn(name));
  const candidates = everyName(table).filter((defined) => !isCircularIn(sheets, defined));
  const stored = storedNames(table, candidates);
  const written = new Set(stored.keys());
  return {
    names: [...stored].map(([defined, ref]) => xlsxName(defined, ref, sheets)),
    seen: sheets.map((sheet) => writtenSpellings(namesSeenFrom(table, sheet.name), written)),
    lambdas: sheets.map((sheet) => writtenSpellings(namesSeenFrom(table, sheet.name), lambdasOf(written))),
  };
}
