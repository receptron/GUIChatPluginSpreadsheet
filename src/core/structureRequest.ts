// What an agent asked the structure of: every sheet (`true`), the sheets it names, or none.

import { askedSheets, type AskedSheets } from "./sheetsRequest";

/** The structure asked for in `raw`. */
export const askedStructure = (raw: unknown): AskedSheets => askedSheets("structure", raw);
