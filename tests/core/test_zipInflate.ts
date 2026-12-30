import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import * as XLSX from "xlsx";
import { zipInflateProblem } from "../../src/core/zipInflate.js";
import { zipEndRecordAt } from "../../src/core/zipSize.js";
import { DATA_DESCRIPTOR_FLAG, DEFLATED, STORED, zip64Extra, zipPackage, type WrittenPart } from "./zipPackages.js";

const FIXTURES = new URL("./fixtures/", import.meta.url);
const WORKBOOK_FILE = /\.(?:xlsx|ods)$/;
const LOCAL_FLAGS = 6;
const DECLARED_BYTES = 1000;
const ZEROS_BYTES = 4 * 1024 * 1024;
const HUGE_BYTES = 0xfffffff0;
const PAST_ANY_FILE = 0xfffffff0;
const END_SIGNATURE = 0x06054b50;
const END_COMMENT_LENGTH = 20;
const END_DISK_ENTRIES = 8;
/** A comment whose last bytes begin an end record: SheetJS searches from four bytes before the end of the file. */
const END_SIGNATURE_TAIL = 21;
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

/** A decompressor that takes no format, as an environment without `deflate-raw` gives. */
class RejectingDecompressor {
  constructor() {
    throw new TypeError("unsupported format");
  }
}

/** The verdicts on a deflated and a stored part while `replacement` stands in for `DecompressionStream`. */
async function verdictsWith(replacement: unknown): Promise<(string | null)[]> {
  const original: unknown = Reflect.get(globalThis, "DecompressionStream");
  Reflect.set(globalThis, "DecompressionStream", replacement);
  try {
    return [await zipInflateProblem(onePart({})), await zipInflateProblem(onePart({ method: STORED }))];
  } finally {
    Reflect.set(globalThis, "DecompressionStream", original);
  }
}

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
    const refused = "this environment cannot unpack its parts to check them";
    assert.deepEqual(await verdictsWith(undefined), [refused, null], "no decompressor");
    assert.deepEqual(await verdictsWith(RejectingDecompressor), [refused, null], "one that rejects the format");
  });

  it("refuses an end record SheetJS would find or count otherwise", async () => {
    const book = onePart({});
    const end = zipEndRecordAt(book);
    const fake = new Uint8Array(END_SIGNATURE_TAIL);
    new DataView(fake.buffer).setUint32(fake.length - END_SIGNATURE_TAIL, END_SIGNATURE, true);
    const commented = new Uint8Array([...book, ...fake]);
    new DataView(commented.buffer).setUint16(end + END_COMMENT_LENGTH, fake.length, true);
    assert.equal(await zipInflateProblem(commented), "it has a second end-of-directory record in its last bytes");
    const recounted = book.slice();
    new DataView(recounted.buffer).setUint16(end + END_DISK_ENTRIES, 2, true);
    assert.equal(await zipInflateProblem(recounted), "its end-of-directory record counts its parts two ways");
  });

  it("refuses a directory pointing nowhere, a part cut short, and no directory", async () => {
    assert.equal(await zipInflateProblem(onePart({ localOffset: 1 })), "part xl/part.xml has no local header");
    assert.equal(await zipInflateProblem(onePart({ localOffset: PAST_ANY_FILE })), "part xl/part.xml has no local header");
    assert.equal(await zipInflateProblem(onePart({ declaredCompressedBytes: TEXT.length * 2 })), "part xl/part.xml runs past the end of the file");
    assert.equal(await zipInflateProblem(TEXT), "its zip directory is missing or damaged");
  });
});
