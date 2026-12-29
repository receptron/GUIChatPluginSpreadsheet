// Which confirmations survive `accept` (Revision 25, §5 line 71, invariant 3): the ones the caller established are
// re-derived unchanged from the same cells. Whether the cells are the same needs the reader, so it is the caller's
// claim; what the two readings show is checked here. Pure.

import { isRecord, sameValue } from "./checks.js";
import { changeProblem, type ConfirmChange, type FieldAnswer, type PartAnswer } from "./confirmEdit.js";
import { uuidKey } from "./guards.js";
import { TABLE1_ID } from "./table1.js";
import type { DataPart } from "./types.js";

type Table = Record<string, unknown>;

/** Properties whose absence is itself a reading that can be confirmed: no exclusions, no missing-value texts, no type or unit. */
const ABSENCE_IS_A_READING: ReadonlySet<string> = new Set(["exclude", "missingValues", "type", "unit"]);

const tableIn = (part: DataPart | undefined): Table | undefined => {
  const table: unknown = part?.extensions[TABLE1_ID];
  return isRecord(table) ? table : undefined;
};

const byId = (parts: readonly DataPart[] | undefined): Map<string, DataPart> => new Map((parts ?? []).map((part) => [uuidKey(part.id), part]));

/** The one field reading `column`, letter case aside; undefined when none does or several do, so order never decides. */
function fieldAt(table: Table, column: string): Table | undefined {
  const fields: unknown[] = Array.isArray(table["fields"]) ? table["fields"] : [];
  const matching = fields.filter(isRecord).filter((item) => typeof item["column"] === "string" && item["column"].toUpperCase() === column.toUpperCase());
  return matching.length === 1 ? matching[0] : undefined;
}

/** Whether an answer about `claim`'s part sets values rather than only naming what was answered. */
export const setsValues = (claim: PartAnswer): boolean => claim.set !== undefined || (claim.fields ?? []).some((item) => item.set !== undefined);

/** Column letters compare without regard to case, as fields are matched. */
const comparable = (name: string, value: unknown): unknown => (name === "column" && typeof value === "string" ? value.toUpperCase() : value);

/** Why `name` on `stored` cannot be kept onto `rebuilt`, or null. */
function heldProblem(stored: Table, rebuilt: Table, name: string, at: string): string | null {
  const confirmed: unknown[] = Array.isArray(stored["confirmed"]) ? stored["confirmed"] : [];
  if (!confirmed.includes(name)) return `${at} was not confirmed`;
  if (stored[name] === undefined && rebuilt[name] === undefined) return ABSENCE_IS_A_READING.has(name) ? null : `${at} is not held`;
  return sameValue(comparable(name, stored[name]), comparable(name, rebuilt[name])) ? null : `${at} changed`;
}

function fieldProblem(stored: Table, rebuilt: Table, claim: FieldAnswer, at: string): string | null {
  const [storedField, rebuiltField] = [fieldAt(stored, claim.column), fieldAt(rebuilt, claim.column)];
  if (storedField === undefined || rebuiltField === undefined) return `${at} column ${claim.column} is not exactly one field of each reading`;
  const problems = (claim.confirm ?? []).map((name) => heldProblem(storedField, rebuiltField, name, `${at} column ${claim.column} ${name}`));
  return problems.find((problem) => problem !== null) ?? null;
}

function partProblem(stored: Table | undefined, rebuilt: Table | undefined, claim: PartAnswer): string | null {
  const at = `part ${claim.part}`;
  if (setsValues(claim)) return `${at} sets values; a kept confirmation only names`;
  if (stored === undefined || rebuilt === undefined) return `${at} is not a ${TABLE1_ID} part of both readings`;
  if (!sameValue(stored["sheet"], rebuilt["sheet"])) return `${at} reads another sheet`;
  const problems = [
    ...(claim.settings ?? []).map((name) => heldProblem(stored, rebuilt, name, `${at} ${name}`)),
    ...(claim.fields ?? []).map((item) => fieldProblem(stored, rebuilt, item, at)),
  ];
  return problems.find((problem) => problem !== null) ?? null;
}

/** Why a confirmation the caller claims to keep does not hold between the stored and the rebuilt parts, or null. */
export function keptProblem(stored: readonly DataPart[] | undefined, rebuilt: readonly DataPart[] | undefined, keep: ConfirmChange): string | null {
  const malformed = changeProblem(keep);
  if (malformed !== null) return malformed;
  const [storedParts, rebuiltParts] = [byId(stored), byId(rebuilt)];
  const problems = keep.parts.map((claim) => partProblem(tableIn(storedParts.get(uuidKey(claim.part))), tableIn(rebuiltParts.get(uuidKey(claim.part))), claim));
  return problems.find((problem) => problem !== null) ?? null;
}
