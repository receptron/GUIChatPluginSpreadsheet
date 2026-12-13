// What the cell editor offers for a cell under a data validation rule, and the cell a choice saves. Pure.

import type { DataValidation, ListItem } from "../core/dataValidation";
import type { SpreadsheetCell } from "agentcalc/internal/index";

/** The attribute that circles a cell whose value breaks its rule. */
export const INVALID_ATTRIBUTE = "data-invalid";

/** The editor's control for a rule: a dropdown of its choices, a checkbox, or the usual text fields. */
export type EditorControl = { kind: "list"; choices: ListItem[] } | { kind: "checkbox" } | { kind: "fields" };

/** The control the editor shows for `rule`: a list with no choices to offer falls back to the text fields. */
export function editorControl(rule: DataValidation | null, choices: readonly ListItem[]): EditorControl {
  if (rule?.type === "checkbox") return { kind: "checkbox" };
  if (rule?.type === "list" && choices.length > 0) return { kind: "list", choices: [...choices] };
  return { kind: "fields" };
}

/** The cell a dropdown choice or a checkbox saves: the value itself, typed as chosen, in the cell's format. */
export const chosenCell = (choice: ListItem | boolean, format: string): SpreadsheetCell => (format === "" ? { v: choice } : { v: choice, f: format });

/** The value the dropdown or checkbox shows as the cell's own: what it calculates to, so a formula shows the value
 *  its rule checks; nothing for a blank cell. */
export const shownValue = (stored: unknown, calculated: unknown): unknown =>
  stored === null || stored === undefined || stored === "" ? undefined : calculated;

/** Which of `choices` the cell's value is, as the list compares (case aside); -1 for none. */
export function chosenIndex(choices: readonly ListItem[], value: unknown): number {
  return choices.findIndex((choice) =>
    typeof choice === "number" ? value === choice : typeof value === "string" && value.toLowerCase() === choice.toLowerCase(),
  );
}

// A sentence already ends at one of these, in the scripts the card is translated into.
const SENTENCE_END = /[.!?。！？]$/u;

/** A rule's error text as a sentence, so the editor's own sentence can follow it: a stop added where it has none. */
export const asSentence = (text: string): string => (SENTENCE_END.test(text.trim()) || text.trim() === "" ? text.trim() : `${text.trim()}.`);
