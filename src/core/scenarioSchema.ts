// The tool schema of a sheet's `scenarios` (scenarios.ts reads them).

import { SCENARIO_LIMITS } from "./scenarios";

export const SCENARIOS_SCHEMA = {
  type: "array",
  description: `Optional. Named scenarios, as Excel's Scenario Manager keeps them: each a name and values for cells on this sheet (its changing cells, at most ${SCENARIO_LIMITS.changingCells}), e.g. [{"name": "Best case", "values": {"B2": 0.04, "B3": 240}, "comment": "lower rate"}]. The sheet's cells keep their own values; ask for "scenarioSummary" to see chosen result cells under each scenario, and write a scenario's values into "data" to show it.`,
  items: {
    type: "object",
    properties: {
      name: { type: "string", description: "The scenario's name, unique on the sheet." },
      values: {
        type: "object",
        description: 'Each changing cell on this sheet and the value it takes (a number, text or true/false), e.g. {"B2": 0.04}.',
      },
      comment: { type: "string", description: "Optional. A note shown beside the scenario's name." },
    },
    required: ["name", "values"],
  },
};
