// What the column filter menu does to a column holding a condition (filterCondition.ts). A row shows when its text is
// listed or its value meets the condition, so a tick edits the list and leaves the condition, and a value some row
// shows by meeting the condition stays shown. A condition applied to a column with a plain list replaces the list, as
// Excel's custom filter replaces its checkboxes. Pure.

import { meetsCondition, type ConditionJoin, type ConditionOperator, type ViewCondition } from "../core/filterCondition";
import type { ViewColumnFilter } from "../core/viewColumnFilter";

type Grid = readonly (readonly unknown[])[];
type Texts = readonly (readonly string[])[];

/** The texts of column `col` some data row shows by meeting `condition`. */
export function textsMeeting(condition: ViewCondition, col: number, values: Grid, texts: Texts): Set<string> {
  const rows = texts.slice(1).flatMap((row, index) => (meetsCondition(condition, values[index + 1]?.[col]) ? [row[col] ?? ""] : []));
  return new Set(rows);
}

/** `filter` after the menu asks to hide `hidden` among the column's texts `columnTexts`, `met` those the condition keeps:
 *  the list holds each text that shows and the condition does not keep, and keeps the texts the column no longer shows. */
export function tickedUnderCondition(
  filter: ViewColumnFilter,
  hidden: ReadonlySet<string>,
  columnTexts: readonly string[],
  met: ReadonlySet<string>,
): ViewColumnFilter {
  const inColumn = new Set(columnTexts);
  const absent = filter.shown.filter((text) => !inColumn.has(text));
  const ticked = columnTexts.filter((text) => !hidden.has(text) && !met.has(text));
  return { ...filter, shown: [...new Set([...absent, ...ticked])] };
}

/** Column `col` filtered by `condition`: an existing condition's list kept, a plain list (or none) replaced by none. */
export function withAppliedCondition(filter: ViewColumnFilter | null, col: number, condition: ViewCondition): ViewColumnFilter {
  const shown = filter?.condition === undefined ? [] : filter.shown;
  return { col, shown, condition };
}

/** The condition editor's fields: the first test, and the second one with its join, null for none. */
export interface ConditionDraft {
  operator: ConditionOperator;
  value: string;
  join: ConditionJoin | null;
  secondOperator: ConditionOperator;
  secondValue: string;
}

const NEW_OPERATOR: ConditionOperator = "=";

/** The editor's fields showing `condition`, or blank ones for none. */
export function draftOf(condition: ViewCondition | null): ConditionDraft {
  const second = condition?.second ?? null;
  return {
    operator: condition?.first.operator ?? NEW_OPERATOR,
    value: condition?.first.value ?? "",
    join: second?.join ?? null,
    secondOperator: second?.test.operator ?? NEW_OPERATOR,
    secondValue: second?.test.value ?? "",
  };
}

/** The condition the editor's fields say. */
export function conditionOfDraft({ operator, value, join, secondOperator, secondValue }: ConditionDraft): ViewCondition {
  const second = join === null ? null : { join, test: { operator: secondOperator, value: secondValue } };
  return { first: { operator, value }, second };
}
