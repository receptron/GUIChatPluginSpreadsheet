// The keys that fill a selection: Ctrl+D down and Ctrl+R right, Cmd on a Mac.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fillShortcut, type FillKeys } from "../../src/vue/fillShortcut.ts";

const keys = (key: string, held: Partial<FillKeys> = {}): FillKeys => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...held });

describe("fillShortcut", () => {
  it("reads Ctrl or Cmd with D as down and with R as right, either case", () => {
    assert.equal(fillShortcut(keys("d", { ctrlKey: true })), "down");
    assert.equal(fillShortcut(keys("D", { metaKey: true })), "down");
    assert.equal(fillShortcut(keys("r", { metaKey: true })), "right");
    assert.equal(fillShortcut(keys("R", { ctrlKey: true })), "right");
  });

  it("is no fill without Ctrl or Cmd, with Shift or Alt held, or for another key", () => {
    assert.equal(fillShortcut(keys("d")), null);
    assert.equal(fillShortcut(keys("d", { ctrlKey: true, shiftKey: true })), null);
    assert.equal(fillShortcut(keys("r", { metaKey: true, altKey: true })), null);
    assert.equal(fillShortcut(keys("c", { ctrlKey: true })), null);
    assert.equal(fillShortcut(keys("", { ctrlKey: true })), null);
    assert.equal(fillShortcut(keys("Dead", { ctrlKey: true })), null);
  });
});
