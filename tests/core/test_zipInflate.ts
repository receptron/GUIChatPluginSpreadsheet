import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import * as XLSX from "xlsx";
import { zipInflateProblem } from "../../src/core/zipInflate.js";
import { DATA_DESCRIPTOR_FLAG, DEFLATED, STORED, zip64Extra, zipPackage, type WrittenPart } from "./zipPackages.js";

const FIXTURES = new URL("./fixtures/", import.meta.url);
const WORKBOOK_FILE = /\.(?:xlsx|ods)$/;
const LOCAL_FLAGS = 6;
const DECLARED_BYTES = 1000;
const ZEROS_BYTES = 4 * 1024 * 1024;
const HUGE_BYTES = 0xfffffff0;
const PAST_ANY_FILE = 0xfffffff0;
const TEXT = new TextEncoder().encode("<sheet>a cell</sheet>".repeat(50));

/** Every workbook under the fixtures, by path. */
const workbookFixtures = (): string[] => readdirSync(FIXTURES, { recursive: true, encoding: "utf8" }).filter((path) => WORKBOOK_FILE.test(path));

const fixtureBytes = (path: string): Uint8Array => new Uint8Array(readFileSync(new URL(path, FIXTURES)));

/** Does the first local header of `bytes` carry the data-descriptor flag, as LibreOffice and Google Sheets write? */
const writesDescriptors = (bytes: Uint8Array): boolean =>
  (new DataView(bytes.buffer, bytes.byteOffset).getUint16(LOCAL_FLAGS, true) & DATA_DESCRIPTOR_FLAG) !== 0;

const onePart = (part: Partial<WrittenPart>): Uint8Array => zipPackage([{ name: "xl/part.xml", content: TEXT, ...part }]);

/** A part whose directory declares a small size, with its real size only after its data. */
const zeros = (): WrittenPart => ({
  name: "xl/media/zeros.bin",
  content: new Uint8Array(ZEROS_BYTES),
  flags: DATA_DESCRIPTOR_FLAG,
  declaredBytes: DECLARED_BYTES,
});

describe("zipInflateProblem", () => {
  it("passes every workbook in the fixtures, those whose sizes follow their data included", async () => {
    const paths = workbookFixtures();
    assert.ok(
      paths.some((path) => writesDescriptors(fixtureBytes(path))),
      "some fixture writes its sizes after its data",
    );
    const problems = await Promise.all(paths.map(async (path) => [path, await zipInflateProblem(fixtureBytes(path))]));
    assert.deepEqual(
      problems.filter(([, problem]) => problem !== null),
      [],
    );
  });

  it("passes a package SheetJS writes, compressed or stored", async () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([[1, "a"]]), "Data");
    const written = [true, false].map((compression) => new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx", compression })));
    assert.deepEqual(await Promise.all(written.map(zipInflateProblem)), [null, null]);
  });

  it("passes parts whose sizes follow their data, and stored parts", async () => {
    assert.equal(await zipInflateProblem(onePart({ flags: DATA_DESCRIPTOR_FLAG })), null);
    assert.equal(await zipInflateProblem(onePart({ method: STORED })), null);
    assert.equal(await zipInflateProblem(onePart({ content: new Uint8Array() })), null);
  });

  it("refuses a part that unpacks past the size its directory declares, stopping there", async () => {
    const problem = await zipInflateProblem(zipPackage([{ name: "xl/part.xml", content: TEXT }, zeros()]));
    assert.equal(problem, `part xl/media/zeros.bin unpacks past the ${DECLARED_BYTES} bytes its directory declares`);
  });

  it("refuses a part that unpacks to fewer bytes than declared", async () => {
    assert.match((await zipInflateProblem(onePart({ declaredBytes: TEXT.length + 1, flags: DATA_DESCRIPTOR_FLAG }))) ?? "", /unpacks to fewer bytes/);
  });

  it("refuses compressed bytes that are not one whole stream", async () => {
    const stream = new Uint8Array(deflateRawSync(TEXT));
    const cases = [stream.subarray(0, stream.length - 2), new Uint8Array([...stream, 0, 0, 0]), TEXT];
    const problems = await Promise.all(cases.map((compressed) => zipInflateProblem(onePart({ compressed }))));
    problems.forEach((problem) => assert.equal(problem, "part xl/part.xml is not one whole compressed stream"));
  });

  it("refuses a local header that disagrees with its directory", async () => {
    assert.match((await zipInflateProblem(onePart({ localBytes: TEXT.length + 1 }))) ?? "", /declares \d+ bytes in its local header and \d+ in the directory/);
    assert.match((await zipInflateProblem(onePart({ method: STORED, localMethod: DEFLATED }))) ?? "", /compressed one way in its local header and another/);
  });

  it("refuses a zip64 size record in either header", async () => {
    const huge = zip64Extra(HUGE_BYTES);
    assert.equal(await zipInflateProblem(onePart({ localExtra: huge })), "part xl/part.xml carries a zip64 size record");
    assert.equal(await zipInflateProblem(onePart({ directoryExtra: huge, method: STORED })), "part xl/part.xml carries a zip64 size record");
  });

  it("refuses a deflated part where the environment cannot unpack it, and passes stored parts there", async () => {
    const original: unknown = Reflect.get(globalThis, "DecompressionStream");
    const rejecting = class {
      constructor() {
        throw new TypeError("unsupported format");
      }
    };
    try {
      const verdicts = await Promise.all(
        [undefined, rejecting].map(async (replacement) => {
          Reflect.set(globalThis, "DecompressionStream", replacement);
          return [await zipInflateProblem(onePart({})), await zipInflateProblem(onePart({ method: STORED }))];
        }),
      );
      const refused = "this environment cannot unpack its parts to check them";
      assert.deepEqual(verdicts, [
        [refused, null],
        [refused, null],
      ]);
    } finally {
      Reflect.set(globalThis, "DecompressionStream", original);
    }
  });

  it("refuses a directory pointing nowhere, a part cut short, and no directory", async () => {
    assert.equal(await zipInflateProblem(onePart({ localOffset: 1 })), "part xl/part.xml has no local header");
    assert.equal(await zipInflateProblem(onePart({ localOffset: PAST_ANY_FILE })), "part xl/part.xml has no local header");
    assert.equal(await zipInflateProblem(onePart({ declaredCompressedBytes: TEXT.length * 2 })), "part xl/part.xml runs past the end of the file");
    assert.equal(await zipInflateProblem(TEXT), "its zip directory is missing or damaged");
  });
});
