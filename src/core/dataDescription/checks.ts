// The building blocks of the description guards: each check returns the first problem it finds, or null. Pure.

export type Problem = string | null;
type Check = () => Problem;

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0;

export const firstProblem = (...checks: Check[]): Problem => checks.reduce<Problem>((found, check) => found ?? check(), null);

/** `check` when `value` is present; nothing to report when it is absent. */
export const optional = (value: unknown, check: Check): Problem => (value === undefined ? null : check());

export const optionalText = (value: unknown, at: string): Problem => optional(value, () => (typeof value === "string" ? null : `${at} must be a string`));

export function checkList(value: unknown, at: string, checkItem: (item: unknown, itemAt: string) => Problem): Problem {
  if (!Array.isArray(value)) return `${at} must be an array`;
  const index = value.findIndex((item, itemIndex) => checkItem(item, `${at}[${itemIndex}]`) !== null);
  return index < 0 ? null : checkItem(value[index], `${at}[${index}]`);
}

export const checkTexts = (value: unknown, at: string): Problem =>
  checkList(value, at, (item, itemAt) => (isText(item) ? null : `${itemAt} must be a non-empty string`));

/** The own keys a JSON object of this kind has: an array its indices and `length`, an object any string. */
const ARRAY_INDEX = /^(?:0|[1-9]\d*)$/;

const expectedKey = (value: object, key: string | symbol): boolean =>
  Array.isArray(value) ? key === "length" || (typeof key === "string" && ARRAY_INDEX.test(key) && Number(key) < value.length) : typeof key === "string";

/** Whether every own property of `value` is one JSON writes: a string-keyed, enumerable value (not a getter, not hidden),
 *  and for an array exactly one per index, so a hole cannot be made up for by another key. */
function holdsJsonProperties(value: object): boolean {
  const keys = Reflect.ownKeys(value);
  const count = Array.isArray(value) ? value.length + 1 : keys.length;
  return (
    keys.length === count &&
    keys.every((key) => {
      const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
      return (
        expectedKey(value, key) &&
        descriptor !== undefined &&
        "value" in descriptor &&
        ((Array.isArray(value) && key === "length") || descriptor.enumerable === true)
      );
    })
  );
}

const JSON_PROTOTYPES: readonly unknown[] = [Object.prototype, Array.prototype, null];

/** Comparing, copying and checking recurse, so a deeper value (a cycle included) would overflow the stack. */
export const MAX_JSON_DEPTH = 64;

/** Whether `value` is what JSON can hold, so it is checked, copied and written as one thing: plain objects and arrays,
 *  strings, finite numbers, booleans and null, with nothing JSON would drop or change, nested at most `MAX_JSON_DEPTH`. */
export function isJsonValue(value: unknown, depth = 0): boolean {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  // JSON writes -0 as 0.
  if (typeof value === "number") return Number.isFinite(value) && !Object.is(value, -0);
  if (depth >= MAX_JSON_DEPTH || typeof value !== "object" || !JSON_PROTOTYPES.includes(Object.getPrototypeOf(value))) return false;
  if (Array.isArray(value) !== (Object.getPrototypeOf(value) === Array.prototype)) return false;
  return holdsJsonProperties(value) && Object.values(value).every((item) => isJsonValue(item, depth + 1));
}

const sameKeys = (a: Record<string, unknown>, b: Record<string, unknown>): boolean =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((key) => Object.hasOwn(b, key));

/** JSON values compared by structure, key order aside; numbers by `Object.is`, so `-0` is not `0`. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b))
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => sameValue(item, b[index]));
  if (isRecord(a) || isRecord(b)) return isRecord(a) && isRecord(b) && sameKeys(a, b) && Object.keys(a).every((key) => sameValue(a[key], b[key]));
  return Object.is(a, b);
}
