// The rule a sheet's `csv` and `json` share for where their text comes from: exactly one of `file` and `text`
// is given, and that one is a string. A field given with the wrong type is refused, not ignored. Pure.

/** Whether exactly one of `file` and `text` is present in `fields`, and that one is a string. */
export function isOneStringSource(fields: Record<string, unknown>): boolean {
  const given = [fields["file"], fields["text"]].filter((value) => value !== undefined);
  return given.length === 1 && typeof given[0] === "string";
}
