// The history keys, over every combination of the modifiers with the letters that matter and others.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { historyShortcut, type HistoryDirection, type ShortcutKeys } from "../../src/vue/historyShortcut.ts";

const MODIFIERS = ["ctrlKey", "metaKey", "shiftKey", "altKey"] as const;
const KEYS = ["z", "Z", "y", "Y", "x", "Enter", "", "zz"];

const combinations = (key: string): ShortcutKeys[] =>
  Array.from({ length: 2 ** MODIFIERS.length }, (_, mask) => ({
    key,
    ctrlKey: (mask & 1) !== 0,
    metaKey: (mask & 2) !== 0,
    shiftKey: (mask & 4) !== 0,
    altKey: (mask & 8) !== 0,
  }));

function expected({ key, ctrlKey, metaKey, shiftKey, altKey }: ShortcutKeys): HistoryDirection | null {
  if (!(ctrlKey || metaKey) || altKey) return null;
  if (key === "z" || key === "Z") return shiftKey ? "redo" : "undo";
  if ((key === "y" || key === "Y") && !shiftKey) return "redo";
  return null;
}

describe("historyShortcut", () => {
  it("names the common forms", () => {
    const plain = { key: "z", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };
    assert.equal(historyShortcut({ ...plain, ctrlKey: true }), "undo");
    assert.equal(historyShortcut({ ...plain, metaKey: true }), "undo");
    assert.equal(historyShortcut({ ...plain, key: "Z", metaKey: true, shiftKey: true }), "redo");
    assert.equal(historyShortcut({ ...plain, key: "y", ctrlKey: true }), "redo");
    assert.equal(historyShortcut(plain), null);
    assert.equal(historyShortcut({ ...plain, ctrlKey: true, altKey: true }), null);
    assert.equal(historyShortcut({ ...plain, key: "Y", ctrlKey: true, shiftKey: true }), null);
  });

  it("answers every modifier combination as the rule says", () => {
    KEYS.flatMap(combinations).forEach((keys) => assert.equal(historyShortcut(keys), expected(keys), JSON.stringify(keys)));
  });
});
