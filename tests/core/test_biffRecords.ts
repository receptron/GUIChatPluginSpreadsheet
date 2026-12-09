import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { biffRecordAt, forEachBiffRecord, type BiffRecord } from "../../src/core/biffRecords.js";
import { record } from "./biffBooks.js";

const walked = (stream: number[]): BiffRecord[] => {
  const found: BiffRecord[] = [];
  forEachBiffRecord(Uint8Array.from(stream), (each) => found.push(each));
  return found;
};

describe("forEachBiffRecord: a BIFF stream's records, CONTINUE records joined", () => {
  it("joins each kind of CONTINUE record to the record before it, less the bytes SheetJS skips", () => {
    const stream = [
      ...record(0x00fc, [1, 2]),
      ...record(0x003c, [3]),
      ...record(0x0812, [9, 9, 9, 9, 4]),
      ...record(0x0875, [...Array.from({ length: 12 }, () => 9), 5]),
      ...record(0x0203, [6]),
    ];
    const [first, second] = walked(stream);
    assert.deepEqual([...(first?.body ?? [])], [1, 2, 3, 4, 5]);
    assert.deepEqual(first?.continues, [6, 11, 20]);
    assert.equal(first?.end, 37);
    assert.equal(second?.type, 0x0203);
    assert.equal(second?.offset, 37);
  });

  it("leaves out a last header the stream cuts short and gives a cut record the data there is", () => {
    assert.deepEqual(
      walked([...record(0x0203, [1]), 0x0a]).map((each) => each.type),
      [0x0203],
    );
    const cut = walked([0x03, 0x02, 9, 0, 1, 2]);
    assert.deepEqual([...(cut[0]?.body ?? [])], [1, 2]);
    assert.equal(cut[0]?.end, 6);
    assert.deepEqual(walked([]), []);
  });

  it("reads a record whose CONTINUE record is cut short, and a CONTINUE record with nothing before it as its own", () => {
    assert.deepEqual([...biffRecordAt(Uint8Array.from([...record(0x0203, [1]), 0x3c, 0, 5, 0, 2]), 0).body], [1, 2]);
    assert.deepEqual(
      walked(record(0x003c, [7])).map((each) => each.type),
      [0x003c],
    );
  });
});
