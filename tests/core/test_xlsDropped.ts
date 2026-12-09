import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { xlsDroppedFeatures } from "../../src/core/xlsDropped.js";
import { record, u16 } from "./biffBooks.js";

const bof = (kind: number): number[] => record(0x0809, [...u16(0x0600), ...u16(kind), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const eof = record(0x000a, []);
const obj = (kind: number): number[] => record(0x005d, [...u16(0x0015), ...u16(0x0012), ...u16(kind), 0, 0]);
const worksheet = (...records: number[][]): number[] => [...bof(0x0010), ...records.flat(), ...eof];
const dropped = (stream: number[], names: string[] = []): string[] => xlsDroppedFeatures(Uint8Array.from(stream), names);

describe("xlsDroppedFeatures: what an .xls holds that is not kept", () => {
  it("names nothing for a workbook of cells only", () => {
    assert.deepEqual(
      dropped([
        ...bof(0x0005),
        ...eof,
        ...worksheet(
          record(
            0x0203,
            Array.from({ length: 14 }, () => 0),
          ),
        ),
      ]),
      [],
    );
    assert.deepEqual(dropped([]), []);
  });

  it("names each feature its records show, in the .xlsx list's order", () => {
    const stream = [
      ...bof(0x0005),
      ...record(0x01ae, [...u16(1), ...u16(3), 0, 0x61, 0x62, 0x63]),
      ...eof,
      ...worksheet(
        record(0x01be, []),
        record(0x01b0, []),
        record(0x00e5, u16(1)),
        record(0x001c, []),
        record(0x0012, u16(1)),
        record(0x00b0, []),
        obj(8),
        obj(2),
      ),
      ...bof(0x0020),
      ...eof,
      ...bof(0x0040),
      ...eof,
    ];
    assert.deepEqual(dropped(stream), [
      "charts",
      "pivot tables",
      "images",
      "shapes and form controls",
      "comments and notes",
      "macros",
      "links to other workbooks",
      "merged cells",
      "conditional formatting",
      "data validation",
      "sheet protection",
    ]);
  });

  it("names charts from a chart object, and conditional formats from Excel 2007's record", () => {
    assert.deepEqual(dropped(worksheet(obj(5), record(0x0879, []))), ["charts", "conditional formatting"]);
    assert.deepEqual(dropped(worksheet(record(0x005d, [0, 0]))), ["shapes and form controls"]);
  });

  it("names nothing for a note's box, no merged ranges, no protection, a workbook's own protection, or this workbook's references", () => {
    const stream = [
      ...bof(0x0005),
      ...record(0x0012, u16(1)),
      ...record(0x01ae, [...u16(1), ...u16(0x0401)]),
      ...record(0x01ae, [...u16(0), ...u16(0x3a01)]),
      ...eof,
    ];
    assert.deepEqual(dropped([...stream, ...worksheet(obj(0x19), record(0x00e5, u16(0)), record(0x0012, u16(0)))]), []);
  });

  it("names pivot tables and macros from the compound file's storages, in any case", () => {
    assert.deepEqual(dropped([], ["Workbook", "_sx_db_cur", "_VBA_PROJECT_CUR"]), ["pivot tables", "macros"]);
  });
});
