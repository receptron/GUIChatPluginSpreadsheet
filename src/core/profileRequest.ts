// What an agent asked to profile: every sheet (`true`), the sheets it names, or none. Anything else is
// answered with a line, since an agent reads silence as "nothing to report".

import { describeValue } from "./askedRequests";

/** Which sheets to profile: every one, the ones named, or none. */
export type ProfileRequest = { sheets: "all" } | { sheets: string[] } | null;

export interface AskedProfile {
  request: ProfileRequest;
  problems: string[];
}

const PROFILE_SHAPE = 'true, or a list of sheet names such as ["Sales"]';

/** The sheet names in a list, with a line for each entry that is not one. */
function namedSheets(list: unknown[]): AskedProfile {
  const entries = Array.from(list);
  const names = entries.filter((entry): entry is string => typeof entry === "string");
  const problems = entries.flatMap((entry, index) =>
    typeof entry === "string" ? [] : [`profile entry ${index + 1} is ${describeValue(entry)}, not a sheet name.`],
  );
  return { request: names.length > 0 ? { sheets: names } : null, problems };
}

/** The profile asked for in `raw`. */
export function askedProfile(raw: unknown): AskedProfile {
  if (raw === undefined || raw === null || raw === false) return { request: null, problems: [] };
  if (raw === true) return { request: { sheets: "all" }, problems: [] };
  if (Array.isArray(raw) && raw.length === 0) return { request: null, problems: [`profile is an empty list; give ${PROFILE_SHAPE}.`] };
  if (Array.isArray(raw)) return namedSheets(raw);
  return { request: null, problems: [`profile must be ${PROFILE_SHAPE}, not ${describeValue(raw)}.`] };
}
