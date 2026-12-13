// The tool schema of the workbook's iterative-calculation setting (engine/iterationSettings.ts reads it).

import { DEFAULT_MAX_CHANGE, DEFAULT_MAX_ITERATIONS, MAX_ITERATIONS_LIMIT } from "agentcalc/internal/iterationSettings";

export const ITERATIVE_CALCULATION_SCHEMA = {
  type: "object",
  description: `Optional, on the first sheet: Excel's "Enable iterative calculation", for a model that is circular on purpose (interest on an average balance that the interest itself changes). On, a circular reference is calculated pass after pass, each from the values the last pass left (0 at the start), until no cell of it changes by more than maxChange or maxIterations passes are done; off (the default), its cells show #REF!. A pass goes sheet by sheet in workbook order, each sheet's loop cells row by row. The reply says whether it converged and in how many iterations. Kept when the workbook is saved and in the .xlsx download.`,
  properties: {
    enabled: { type: "boolean", description: "true to iterate circular references." },
    maxIterations: {
      type: "integer",
      minimum: 1,
      maximum: MAX_ITERATIONS_LIMIT,
      description: `The most passes (Excel's Maximum Iterations); ${DEFAULT_MAX_ITERATIONS} when left out.`,
    },
    maxChange: {
      type: "number",
      minimum: 0,
      description: `Stop once no loop cell changes by more than this between passes (Excel's Maximum Change); ${DEFAULT_MAX_CHANGE} when left out.`,
    },
  },
  required: ["enabled"],
};
