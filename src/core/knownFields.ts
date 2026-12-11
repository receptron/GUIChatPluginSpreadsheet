// The fields of an object that a reader does not read, so that a field an agent misspelled or invented is
// refused with its name instead of dropped while the reply says the edit was made. Pure.

import { cutText } from "./cutText";

/** The keys of `entry` that are not among `known`, in the order written. */
export const unknownFields = (entry: Record<string, unknown>, known: readonly string[]): string[] => Object.keys(entry).filter((key) => !known.includes(key));

/** The phrase refusing `entry`'s unknown fields, naming what `what` reads; null when every field is known. */
export function unknownFieldsProblem(entry: Record<string, unknown>, known: readonly string[], what: string): string | null {
  const unknown = unknownFields(entry, known);
  if (unknown.length === 0) return null;
  const named = unknown.map((key) => `"${cutText(key)}"`).join(", ");
  return `${named} ${unknown.length === 1 ? "is not a field" : "are not fields"} of ${what}, which reads ${known.join(", ")}`;
}
