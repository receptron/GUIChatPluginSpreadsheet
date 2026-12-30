// Whether a JSON value holds -0 anywhere, found without recursion: a description may nest deeper than a recursive walk
// (or a `JSON.stringify` replacer) can go, though `JSON.parse` reads it and a plain `JSON.stringify` writes it. Pure.

/** Whether `value`, a parsed JSON value, holds -0 at any depth. */
export function holdsNegativeZero(value: unknown): boolean {
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const item = pending.pop();
    if (Object.is(item, -0)) return true;
    if (typeof item === "object" && item !== null) Object.values(item).forEach((child) => pending.push(child));
  }
  return false;
}
