// The shown sheet's data validation on the card: the cells whose value breaks their rule, marked with the
// rule's error; and, for the cell the editor is open on, its rule, a list's choices and whether a value
// would be let in. Rules are answered by the engine with the workbook's own functions (validationTests.ts).
// A sheet without rules calculates nothing more.

import { computed, type Ref } from "vue";
import { readValidations, validationAt, type DataValidation, type ListItem } from "../core/dataValidation";
import { extentOf } from "../core/conditionalLooks";
import type { RuleSheets, SheetCalculation } from "../core/ruleTests";
import type { SpreadsheetSheet } from "../core/types";
import { listChoices } from "../core/validationChoices";
import { acceptsCell, brokenCells } from "../core/validationTests";
import type { SpreadsheetCell } from "agentcalc/internal/index";
import { scratchCalculation } from "./scratchCalculation";
import type { Messages } from "../lang/messages";
import { cellIdOf, type CellCoord } from "./sheetHeadings";
import type { useCustomFunctions } from "./useCustomFunctions";

export interface ValidationSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  customFunctions: ReturnType<typeof useCustomFunctions>;
  locale: Ref<string>;
  values: Ref<unknown[][]>;
  editorCell: Ref<CellCoord | null>;
  messages: Ref<Messages>;
}

/** What a rule lets the editor do with a value: let it in, refuse it, or let it in and flag it; with the text to show. */
export type Verdict = { kind: "accepted" } | { kind: "refused" | "flagged"; text: string };

interface SheetRules {
  validations: DataValidation[];
  from: RuleSheets;
  calculate: SheetCalculation;
}

const NO_MARKS: ReadonlyMap<string, string> = new Map();

/** The rule's own error text, or the View's. */
const errorTextOf = (rule: DataValidation, messages: Messages): string => rule.error ?? messages.invalidValue;

export function useValidation({ resolvedSheets, activeSheetIndex, customFunctions, locale, values, editorCell, messages }: ValidationSources) {
  const rules = computed((): SheetRules | null => {
    const sheet = resolvedSheets.value[activeSheetIndex.value];
    if (sheet?.validations === undefined) return null;
    const { validations } = readValidations(sheet.validations, values.value.length);
    if (validations.length === 0) return null;
    const { sheets, calculate } = scratchCalculation(resolvedSheets.value, customFunctions.value, locale.value);
    return { validations, from: { sheetName: sheet.name, sheets, extent: extentOf(values.value) }, calculate };
  });

  /** Each cell breaking its rule, by id, with the rule's error as its tooltip line. */
  const brokenMarks = computed((): ReadonlyMap<string, string> => {
    const sheetRules = rules.value;
    if (sheetRules === null) return NO_MARKS;
    const broken = brokenCells(sheetRules.validations, sheetRules.from, sheetRules.calculate);
    return new Map(
      broken.flatMap(({ row, col, rule }) => {
        const named = sheetRules.validations[rule];
        return named ? [[cellIdOf({ row, col }), errorTextOf(named, messages.value)] as const] : [];
      }),
    );
  });

  const editorRule = computed((): DataValidation | null => {
    const cell = editorCell.value;
    return cell && rules.value ? (validationAt(rules.value.validations, cell.row, cell.col) ?? null) : null;
  });

  const editorChoices = computed((): ListItem[] => {
    const [rule, cell] = [editorRule.value, editorCell.value];
    return rule && cell && rules.value ? listChoices(rule, cell, rules.value.from, rules.value.calculate) : [];
  });

  /** What the rule at `place` does with `cell` written there. */
  function verdictOf(place: CellCoord, cell: SpreadsheetCell): Verdict {
    const sheetRules = rules.value;
    const rule = sheetRules ? validationAt(sheetRules.validations, place.row, place.col) : undefined;
    if (!sheetRules || !rule || acceptsCell(rule, place, cell, sheetRules.from, sheetRules.calculate)) return { kind: "accepted" };
    return { kind: rule.reject ? "refused" : "flagged", text: errorTextOf(rule, messages.value) };
  }

  return { brokenMarks, editorRule, editorChoices, verdictOf };
}
