// The profile argument as an agent writes it, readable or not.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { askedProfile } from "../../src/core/profileRequest.js";

describe("askedProfile", () => {
  it("asks for nothing when absent or false", () => {
    [undefined, null, false].forEach((raw) => assert.deepEqual(askedProfile(raw), { request: null, problems: [] }));
  });

  it("asks for every sheet with true, and for the sheets a list names", () => {
    assert.deepEqual(askedProfile(true), { request: { sheets: "all" }, problems: [] });
    assert.deepEqual(askedProfile(["Sales", "Data"]), { request: { sheets: ["Sales", "Data"] }, problems: [] });
  });

  it("answers each entry that is not a sheet name, and keeps the ones that are", () => {
    const asked = askedProfile(["Sales", 3, null]);
    assert.deepEqual(asked.request, { sheets: ["Sales"] });
    assert.deepEqual(asked.problems, ["profile entry 2 is the number 3, not a sheet name.", "profile entry 3 is null, not a sheet name."]);
    assert.deepEqual(askedProfile([3]).request, null);
  });

  it("answers an empty list and any other value", () => {
    assert.match(askedProfile([]).problems[0] ?? "", /^profile is an empty list/);
    assert.deepEqual(askedProfile("Sales").problems, ['profile must be true, or a list of sheet names such as ["Sales"], not the text "Sales".']);
    assert.match(askedProfile({}).problems[0] ?? "", /not an object\.$/);
    assert.match(askedProfile(1).problems[0] ?? "", /not the number 1\.$/);
    assert.equal(askedProfile("true").request, null);
  });
});
