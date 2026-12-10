// What an agent asked to profile: every sheet (`true`), the sheets it names, or none.

import { askedSheets, type AskedSheets, type SheetsRequest } from "./sheetsRequest";

/** Which sheets to profile: every one, the ones named, or none. */
export type ProfileRequest = SheetsRequest;

/** The profile asked for in `raw`. */
export const askedProfile = (raw: unknown): AskedSheets => askedSheets("profile", raw);
