// The tornado requests read from what an agent sent, every part that cannot be read named.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { askedTornadoes } from "../../src/core/askedTornado.js";

describe("the tornadoes asked for", () => {
  it("are read with only the fields a tornado uses", () => {
    assert.deepEqual(askedTornadoes([{ cell: "Model!B4" }, { cell: "B1", change: 0.25, inputs: [{ cell: "A1", low: 1, high: 2, extra: 1 }], other: 1 }]), {
      requests: [{ cell: "Model!B4" }, { cell: "B1", change: 0.25, inputs: [{ cell: "A1", low: 1, high: 2 }] }],
      problems: [],
    });
  });

  it("are none when absent, and an empty inputs list is none", () => {
    assert.deepEqual(askedTornadoes(undefined), { requests: [], problems: [] });
    assert.deepEqual(askedTornadoes(null), { requests: [], problems: [] });
    assert.deepEqual(askedTornadoes([{ cell: "B1", inputs: [] }]).requests, [{ cell: "B1" }]);
  });

  it("name each entry that cannot be run and keep the others", () => {
    const asked = askedTornadoes([
      "B1",
      { cell: 3 },
      { cell: "B1", change: 0 },
      { cell: "B1", change: 1.5 },
      { cell: "B1", change: "10%" },
      { cell: "B1", inputs: [{ cell: "A1", low: 1 }] },
      { cell: "B1", inputs: "A1" },
      { cell: "B2", change: 1 },
    ]);
    assert.deepEqual(asked.requests, [{ cell: "B2", change: 1 }]);
    assert.deepEqual(asked.problems, [
      'tornado entry 1 is the text "B1", not an object such as { "cell": "Model!B4", "change": 0.1 }.',
      'tornado entry 2: "cell" is the number 3, not a cell name.',
      'tornado entry 3: "change" is the number 0, not a number above 0 and at most 1.',
      'tornado entry 4: "change" is the number 1.5, not a number above 0 and at most 1.',
      'tornado entry 5: "change" is the text "10%", not a number above 0 and at most 1.',
      'tornado entry 6: "inputs" is not a list of { "cell": "Inputs!B1", "low": 80, "high": 120 } with finite numbers.',
      'tornado entry 7: "inputs" is not a list of { "cell": "Inputs!B1", "low": 80, "high": 120 } with finite numbers.',
    ]);
  });

  it("say a request that is not a list is not one", () => {
    assert.deepEqual(askedTornadoes({ cell: "B1" }).problems, ['tornado must be a list such as [{ "cell": "Model!B4", "change": 0.1 }], not an object.']);
  });
});
