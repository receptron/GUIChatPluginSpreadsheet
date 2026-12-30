// Whether a value is surely free of -0 where `JSON.stringify` writes it, found without recursion: a description may
// nest deeper than a recursive walk (or a `JSON.stringify` replacer) can go, though a plain `JSON.stringify` writes it. Pure.

/** What `JSON.stringify` writes of `item`, if the walk can tell: an array's elements by index (other properties it
 *  leaves out), an object's own enumerable values; `undefined` for an object with `toJSON`, whose output it cannot see. */
function writtenChildren(item: object): unknown[] | undefined {
  if (Array.isArray(item)) return Array.from(item);
  return "toJSON" in item && typeof item.toJSON === "function" ? undefined : Object.values(item);
}

/** True only when `value` surely holds no -0 that `JSON.stringify` would write; false when it does, or the walk cannot
 *  tell (a `toJSON` object). Each object is visited once, so shared or cyclic references cannot repeat the walk. */
export function surelyFreeOfNegativeZero(value: unknown): boolean {
  const pending: unknown[] = [value];
  const visited = new Set<object>();
  while (pending.length > 0) {
    const item = pending.pop();
    if (Object.is(item, -0)) return false;
    if (typeof item !== "object" || item === null || visited.has(item)) continue;
    visited.add(item);
    const children = writtenChildren(item);
    if (children === undefined) return false;
    children.forEach((child) => pending.push(child));
  }
  return true;
}
