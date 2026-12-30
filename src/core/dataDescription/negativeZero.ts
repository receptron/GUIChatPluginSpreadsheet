// Whether a JSON value holds -0 anywhere, found without recursion: a description may nest deeper than a recursive walk
// (or a `JSON.stringify` replacer) can go, though `JSON.parse` reads it and a plain `JSON.stringify` writes it. Pure.

/** What `JSON.stringify` writes of `item`: an array's elements by index (other properties it leaves out), an object's
 *  own enumerable values. */
const writtenChildren = (item: object): unknown[] => (Array.isArray(item) ? Array.from(item) : Object.values(item));

/** Whether `value` holds -0 where `JSON.stringify` writes it, at any depth. Each object is visited once, so a value
 *  shared or reached again (structuredClone keeps both) cannot make the walk repeat or run forever. */
export function holdsNegativeZero(value: unknown): boolean {
  const pending: unknown[] = [value];
  const visited = new Set<object>();
  while (pending.length > 0) {
    const item = pending.pop();
    if (Object.is(item, -0)) return true;
    if (typeof item !== "object" || item === null || visited.has(item)) continue;
    visited.add(item);
    writtenChildren(item).forEach((child) => pending.push(child));
  }
  return false;
}
