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

/** Whether every index of `list` is its own property and it has no other: `every` skips holes, and JSON writes them as null
 *  and drops named properties. */
const isDenseList = (list: unknown[]): boolean =>
  Object.keys(list).length === list.length && Array.from(list.keys()).every((index) => Object.hasOwn(list, index));

/** Whether every own property holds a value rather than a getter, which could answer differently each time it is read. */
const holdsDataOnly = (value: object): boolean => Object.values(Object.getOwnPropertyDescriptors(value)).every((descriptor) => "value" in descriptor);

/** Whether `value` is what JSON can hold, so it is written as it compares: plain objects and arrays, strings, finite numbers,
 *  booleans and null. A Date, a Map or an `undefined` would compare as one thing and be written as another. */
export function isJsonValue(value: unknown): boolean {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return isDenseList(value) && holdsDataOnly(value) && value.every(isJsonValue);
  const plain = typeof value === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(value));
  return plain && holdsDataOnly(value) && Object.values(value).every(isJsonValue);
}
