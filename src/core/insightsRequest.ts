// What an agent asked the insights of: every sheet (`true`), the sheets it names, or none.

import { askedSheets, type AskedSheets } from "./sheetsRequest";

/** The insights asked for in `raw`. */
export const askedInsights = (raw: unknown): AskedSheets => askedSheets("insights", raw);
