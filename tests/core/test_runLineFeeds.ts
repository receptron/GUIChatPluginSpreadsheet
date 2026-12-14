// A string's runs read with SheetJS's line ends: each CRLF of their joined text as LF.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withLineFeeds } from "../../src/core/runLineFeeds.ts";

describe("withLineFeeds", () => {
  it("reads a CRLF as LF within a run, and across runs, dropping a run left empty", () => {
    assert.deepEqual(withLineFeeds([{ t: "a\r\nb", s: { bold: true } }]), [{ t: "a\nb", s: { bold: true } }]);
    assert.deepEqual(withLineFeeds([{ t: "a\r" }, { t: "\nb" }]), [{ t: "a" }, { t: "\nb" }]);
    assert.deepEqual(withLineFeeds([{ t: "a" }, { t: "\r", s: { italic: true } }, { t: "\n" }]), [{ t: "a" }, { t: "\n" }]);
    assert.deepEqual(withLineFeeds([{ t: "\r" }, { t: "" }, { t: "\nx" }]), [{ t: "\nx" }]);
  });

  it("keeps a carriage return no line feed follows, and runs without one as they are", () => {
    assert.deepEqual(withLineFeeds([{ t: "a\rb\r" }, { t: "c" }]), [{ t: "a\rb\r" }, { t: "c" }]);
    assert.deepEqual(withLineFeeds([{ t: "\n\r" }]), [{ t: "\n\r" }]);
    assert.deepEqual(withLineFeeds([{ t: "x" }, { t: "" }]), [{ t: "x" }, { t: "" }]);
    assert.deepEqual(withLineFeeds([]), []);
  });

  it("joins to SheetJS's reading of the joined text for each split of a generated text", () => {
    const pieces = ["\r", "\n", "a", "\r\n"];
    const texts = pieces.flatMap((first) => pieces.flatMap((second) => pieces.map((third) => `${first}${second}${third}`)));
    texts.forEach((text) =>
      Array.from({ length: text.length + 1 }, (_, cut) => {
        const runs = [{ t: text.slice(0, cut) }, { t: text.slice(cut) }].filter((run) => run.t !== "");
        assert.equal(
          withLineFeeds(runs)
            .map((run) => run.t)
            .join(""),
          text.replace(/\r\n/g, "\n"),
          JSON.stringify([text, cut]),
        );
      }),
    );
  });
});
