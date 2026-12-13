// The shell the file-backed sheet sources (json, parquet) share: a sheet giving the source's key becomes a sheet of
// the cells loaded without that key, other sheets and holes pass as they are, and a problem names the sheet once.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sheetsFrom, type SheetSource } from "../../src/core/sourcedSheets.js";
import { ERROR_SAMPLES } from "../../src/core/listedFew.js";

const source = (load: SheetSource<string>["load"] = async (request, name) => ({ data: [[request]], note: ` ${name} loaded.` })): SheetSource<string> => ({
  key: "src",
  requestOf: (sheet, name) => {
    if (typeof sheet["src"] !== "string") throw new Error(`Sheet "${name}": src must be a text`);
    return sheet["src"];
  },
  load,
  more: (count) => ` ${count} more.`,
});

describe("sheetsFrom", () => {
  it("fills a sheet of the source without its key, keeping its other keys, and says so", async () => {
    const loaded = await sheetsFrom([{ name: "A", src: "x", freeze: { rows: 1 } }], source());
    assert.deepEqual(loaded, { sheets: [{ name: "A", freeze: { rows: 1 }, data: [["x"]] }], note: " A loaded." });
  });
  it("passes on other sheets, non-sheets and holes (as null), with no sentence", async () => {
    const sheets: unknown[] = [{ name: "D", data: [[1]] }, "x", 3, { name: "U", src: undefined }];
    sheets.length = 6;
    const loaded = await sheetsFrom(sheets, source());
    assert.deepEqual(loaded, { sheets: [{ name: "D", data: [[1]] }, "x", 3, { name: "U", src: undefined }, null, null], note: "" });
  });
  it("reads a name that is not a text as empty", async () => {
    const loaded = await sheetsFrom([{ name: 4, src: "y" }], source());
    assert.deepEqual(loaded.sheets, [{ name: 4, data: [["y"]] }]);
    assert.equal(loaded.note, "  loaded.");
  });
  it("names the sheet once: a load problem gets the name, a request problem already has it", async () => {
    const broken = source(async () => {
      throw new Error("no such file");
    });
    await assert.rejects(sheetsFrom([{ name: "B", src: "z" }], broken), { message: 'Sheet "B": no such file' });
    await assert.rejects(sheetsFrom([{ name: "B", src: 1 }], broken), { message: 'Sheet "B": src must be a text' });
    await assert.rejects(
      sheetsFrom(
        [{ name: "B", src: "z" }],
        source(async () => Promise.reject("text")),
      ),
      { message: 'Sheet "B": text' },
    );
  });
  it("names the first few sheets and counts the rest", async () => {
    const sheets = Array.from({ length: ERROR_SAMPLES + 2 }, (_, index) => ({ name: `S${index}`, src: "v" }));
    const { note } = await sheetsFrom(sheets, source());
    assert.ok(note.endsWith(" 2 more."), note);
    assert.ok(note.startsWith(" S0 loaded."), note);
  });
});
