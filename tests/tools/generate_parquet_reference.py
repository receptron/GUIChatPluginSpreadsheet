"""Parquet files and the cells a parquet sheet must take from them, for tests/core/test_parquetImport.ts.

Run from the repository root:
    uv run --with pyarrow==26.0.1 --with pandas==3.1.2 python3 -I tests/tools/generate_parquet_reference.py && yarn format
It rewrites tests/core/fixtures/parquet/. The seed is fixed and printed.

pyarrow writes each file; pandas reads it back with dtype_backend="pyarrow", so every value is exact, and each value
pandas gives is turned into the cell the import must make by the rules in docs/import-export.md (Parquet).
"""

import datetime
import decimal
import json
import math
import random
import sys
from pathlib import Path

import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

SEED = 1761
RANDOM_ROWS = 600
ROW_GROUP_ROWS = 64
OUT = Path(__file__).resolve().parents[1] / "core" / "fixtures" / "parquet"
EPOCH_MS = -2209161600000  # 1899-12-30T00:00:00Z
MS_PER_DAY = 86400000
FIRST_SERIAL_MS = -2203891200000  # 1900-03-01T00:00:00Z
NS_PER_UNIT = {"s": 10**9, "ms": 10**6, "us": 10**3, "ns": 1}
UNITS_PER_DAY = {"s": 86400, "ms": 86400 * 10**3, "us": 86400 * 10**6, "ns": 86400 * 10**9}
DATE_FORMAT = "yyyy-mm-dd"
TIMESTAMP_FORMAT = "yyyy-mm-dd h:mm:ss"
TIME_FORMAT = "h:mm:ss"


def missing(value):
    return value is None or value is pd.NA or value is pd.NaT


def exact_number(value):
    """An integer as a number when JavaScript writes the double back as the same digits (its shortest round-trip
    digits, zero-padded below 1e21); else its digits, as the CSV import keeps a code."""
    shortest = decimal.Decimal(repr(float(value)))
    return value if abs(value) < 10**21 and int(shortest) == value else str(value)


def iso_ms(ms):
    stamp = datetime.datetime(1970, 1, 1) + datetime.timedelta(milliseconds=ms)
    return stamp.strftime("%Y-%m-%dT%H:%M:%S.") + f"{stamp.microsecond // 1000:03d}Z"


def stamp_ms(value):
    """A pandas Timestamp or datetime as UTC milliseconds, floored."""
    if isinstance(value, pd.Timestamp):
        return value.tz_convert("UTC").value // 10**6 if value.tzinfo else value.value // 10**6
    if isinstance(value, datetime.datetime):
        moment = value.astimezone(datetime.timezone.utc).replace(tzinfo=None) if value.tzinfo else value
        delta = moment - datetime.datetime(1970, 1, 1)
        return (delta.days * 86400 + delta.seconds) * 1000 + delta.microseconds // 1000
    delta = value - datetime.date(1970, 1, 1)
    return delta.days * MS_PER_DAY


def items_of(value):
    return value.tolist() if hasattr(value, "tolist") else list(value)


def json_value(value, arrow_type):
    """A value inside a list, struct or map, as the import writes it in JSON text; its Arrow type says which."""
    if missing(value):
        return None
    if pa.types.is_map(arrow_type):
        return {str(key): json_value(item, arrow_type.item_type) for key, item in items_of(value)}
    if pa.types.is_struct(arrow_type):
        return {field.name: json_value(value[field.name], field.type) for field in arrow_type}
    if pa.types.is_list(arrow_type) or pa.types.is_large_list(arrow_type):
        return [json_value(item, arrow_type.value_type) for item in items_of(value)]
    if pa.types.is_timestamp(arrow_type) or pa.types.is_date(arrow_type):
        return iso_ms(stamp_ms(value))
    if pa.types.is_binary(arrow_type) or pa.types.is_fixed_size_binary(arrow_type):
        return value.hex()
    if isinstance(value, bool) or isinstance(value, str):
        return value
    if isinstance(value, int):
        return exact_number(value)
    if isinstance(value, float):
        return None if math.isnan(value) or math.isinf(value) else value
    if isinstance(value, decimal.Decimal):
        return float(value)
    raise TypeError(f"no JSON rule for {arrow_type}")


def plain_iso(ms, with_time):
    stamp = datetime.datetime(1970, 1, 1) + datetime.timedelta(milliseconds=ms)
    if not with_time:
        return f"{stamp.year:04d}-{stamp.month:02d}-{stamp.day:02d}"
    fraction = f".{stamp.microsecond // 1000:03d}" if stamp.microsecond else ""
    return f"{stamp.year:04d}-{stamp.month:02d}-{stamp.day:02d} {stamp.hour:02d}:{stamp.minute:02d}:{stamp.second:02d}{fraction}"


def moment_cell(ms, with_time):
    if ms < FIRST_SERIAL_MS:
        return {"t": plain_iso(ms, with_time)}
    return {"n": (ms - EPOCH_MS) / MS_PER_DAY, "f": TIMESTAMP_FORMAT if with_time else DATE_FORMAT}


def time_cell(value, unit):
    count = ((value.hour * 60 + value.minute) * 60 + value.second) * 10**6 + value.microsecond
    in_unit = count * 1000 // NS_PER_UNIT[unit]
    return {"n": in_unit / UNITS_PER_DAY[unit], "f": TIME_FORMAT}


def float_cell(value):
    if math.isnan(value):
        return None
    if math.isinf(value):
        return {"t": "inf" if value > 0 else "-inf"}
    return {"n": value}


def cell(value, arrow_type):
    """The cell one top-level value makes."""
    if missing(value):
        return None
    if pa.types.is_time(arrow_type):
        return time_cell(value, arrow_type.unit)
    if pa.types.is_date(arrow_type):
        return moment_cell(stamp_ms(value), False)
    if pa.types.is_timestamp(arrow_type):
        return moment_cell(stamp_ms(value), True)
    if isinstance(value, bool):
        return {"b": value}
    if isinstance(value, int):
        number = exact_number(value)
        return {"n": number} if isinstance(number, int) else {"t": number}
    if isinstance(value, float):
        return float_cell(value)
    if isinstance(value, decimal.Decimal):
        return {"n": float(value)}
    if isinstance(value, str):
        return {"t": value} if value else None
    if isinstance(value, bytes):
        return {"t": value.hex()} if value else None
    return {"j": json_value(value, arrow_type)}


def expected(path, arrow_schema):
    frame = pd.read_parquet(path, dtype_backend="pyarrow")
    types = [arrow_schema.field(name).type for name in frame.columns]
    rows = [[cell(frame.iat[r, c], types[c]) for c in range(len(types))] for r in range(len(frame))]
    return {"columns": [str(name) for name in frame.columns], "rows": rows}


def utc(*parts):
    return datetime.datetime(*parts, tzinfo=datetime.timezone.utc)


def types_table():
    stamps = [datetime.datetime(2024, 2, 29, 13, 45, 30, 123456), datetime.datetime(1969, 12, 31, 23, 59, 59, 999999), None,
              datetime.datetime(1899, 12, 31, 12, 0, 0), datetime.datetime(1900, 3, 1), datetime.datetime(2262, 4, 11)]
    return pa.table({
        "i8": pa.array([-128, 127, None, 0, 1, -1], pa.int8()),
        "i16": pa.array([-32768, 32767, 5, None, 0, 7], pa.int16()),
        "i32": pa.array([-2**31, 2**31 - 1, None, 42, 0, -7], pa.int32()),
        "i64": pa.array([2**53, 2**53 + 1, -2**63, 2**63 - 1, None, 2**60], pa.int64()),
        "u8": pa.array([255, 0, None, 1, 2, 3], pa.uint8()),
        "u32": pa.array([4294967295, 0, None, 1, 2147483648, 3], pa.uint32()),
        "u64": pa.array([2**64 - 1, 0, None, 2**53 + 2, 1, 2**63], pa.uint64()),
        "f16": pa.array([0.5, -2.0, None, 65504.0, 0.0999755859375, 1.0], pa.float16()),
        "f32": pa.array([0.1, -1.5, None, float("nan"), 3.4028234663852886e38, 1e-45], pa.float32()),
        "f64": pa.array([0.1, float("nan"), float("inf"), float("-inf"), None, 1e308], pa.float64()),
        "dec": pa.array([decimal.Decimal("12345678.91"), decimal.Decimal("-0.01"), None, decimal.Decimal("0.30"),
                         decimal.Decimal("99999999.99"), decimal.Decimal("0")], pa.decimal128(10, 2)),
        "dec18": pa.array([decimal.Decimal("123456789012.345678"), None, decimal.Decimal("-0.000001"), decimal.Decimal("1"),
                           decimal.Decimal("0.1"), decimal.Decimal("2.5")], pa.decimal128(18, 6)),
        "s": pa.array(["text", "", "007", "=x", None, "東京 😀"], pa.string()),
        "ls": pa.array(["1.5", "TRUE", None, "a\nb", " pad ", "-0"], pa.large_string()),
        "cat": pa.array(["red", "blue", "red", None, "blue", "red"]).dictionary_encode(),
        "flag": pa.array([True, False, None, True, False, True], pa.bool_()),
        "day": pa.array([datetime.date(2024, 2, 29), datetime.date(1899, 12, 31), datetime.date(1900, 3, 1), None,
                         datetime.date(1, 1, 1), datetime.date(9999, 12, 31)], pa.date32()),
        "ts_ms": pa.array(stamps, pa.timestamp("ms")),
        "ts_us": pa.array(stamps, pa.timestamp("us")),
        "ts_ns": pa.array([s if s is None or s.year < 2262 else None for s in stamps], pa.timestamp("ns")),
        "ts_tz": pa.array([utc(2024, 1, 1, 0, 30), None, utc(2023, 12, 31, 15, 0, 0, 500000), utc(2000, 6, 15),
                           utc(1970, 1, 1), utc(2100, 1, 1)], pa.timestamp("us", tz="Asia/Tokyo")),
        "t_ms": pa.array([datetime.time(0, 0), datetime.time(23, 59, 59, 999000), None, datetime.time(12),
                          datetime.time(6, 30), datetime.time(0, 0, 1)], pa.time32("ms")),
        "t_us": pa.array([datetime.time(13, 14, 15, 161718), None, datetime.time(0), datetime.time(23, 59, 59, 999999),
                          datetime.time(1), datetime.time(2)], pa.time64("us")),
        "bin": pa.array([b"\x00\xff", b"", None, b"abc", b"\x80", b"\x01\x02"], pa.binary()),
        "fixed": pa.array([b"\x00\x01\x02\x03", None, b"abcd", b"\xff\xff\xff\xff", b"wxyz", b"\x10\x20\x30\x40"],
                          pa.binary(4)),
        "nulls": pa.array([None] * 6, pa.null()),
    })


def nested_table():
    point = pa.struct([("x", pa.int64()), ("label", pa.string()), ("tags", pa.list_(pa.string()))])
    return pa.table({
        "ints": pa.array([[1, 2, 3], [], None, [2**53 + 1, None], [-1], [0]], pa.list_(pa.int64())),
        "words": pa.array([["a", "b"], ["東京"], None, [None, ""], [], ["=x"]], pa.list_(pa.string())),
        "point": pa.array([{"x": 1, "label": "p", "tags": ["t"]}, None, {"x": None, "label": None, "tags": []},
                           {"x": 2**62, "label": "q", "tags": None}, {"x": 0, "label": "", "tags": ["u", "v"]},
                           {"x": -5, "label": "z", "tags": [None]}], point),
        "scores": pa.array([[("math", 90), ("art", 75)], [], None, [("x", None)], [("a", 1)], [("b", 2), ("c", 3)]],
                           pa.map_(pa.string(), pa.int64())),
        "when": pa.array([[datetime.datetime(2024, 1, 2, 3, 4, 5, 6000)], [], None, [None], [datetime.datetime(1960, 1, 1)],
                          [datetime.datetime(2000, 1, 1)]], pa.list_(pa.timestamp("ms"))),
        "floats": pa.array([[0.5, float("nan")], [float("inf")], None, [1e21], [-0.25], [1.0]], pa.list_(pa.float64())),
        "blobs": pa.array([[b"\x00\x01"], [], None, [None], [b"z"], [b""]], pa.list_(pa.binary())),
        "nested": pa.array([[[1], [2, 3]], [[]], None, [None], [[4]], []], pa.list_(pa.list_(pa.int32()))),
        "days": pa.array([[datetime.date(2024, 2, 29), None], [], None, [datetime.date(1899, 12, 31)], [datetime.date(1970, 1, 1)],
                          [datetime.date(9999, 12, 31)]], pa.list_(pa.date32())),
        "decs": pa.array([[decimal.Decimal("1.25"), None], [], None, [decimal.Decimal("-0.01")], [decimal.Decimal("12345.67")],
                          [decimal.Decimal("0")]], pa.list_(pa.decimal128(9, 2))),
    })


def random_value(rng, kind):
    if rng.random() < 0.15:
        return None
    if kind == "int":
        return rng.choice([rng.randint(-1000, 1000), rng.randint(-2**63, 2**63 - 1), rng.randint(-2**53, 2**53)])
    if kind == "float":
        return rng.choice([rng.uniform(-1e6, 1e6), rng.random(), float(rng.randint(-50, 50)) / 8, float("nan")])
    if kind == "text":
        return "".join(rng.choice(["a", "Z", "0", "7", " ", "é", "東", "=", "-", ".", "😀"]) for _ in range(rng.randint(0, 6)))
    if kind == "flag":
        return rng.random() < 0.5
    if kind == "day":
        return datetime.date(1900, 3, 1) + datetime.timedelta(days=rng.randint(-400, 60000))
    if kind == "stamp":
        return datetime.datetime(1950, 1, 1) + datetime.timedelta(microseconds=rng.randint(0, 3 * 10**15))
    return decimal.Decimal(rng.randint(-10**12, 10**12)) / 1000


def random_table(rng):
    kinds = {"int": pa.int64(), "float": pa.float64(), "text": pa.string(), "flag": pa.bool_(), "day": pa.date32(),
             "stamp": pa.timestamp("us"), "dec": pa.decimal128(15, 3)}
    return pa.table({name: pa.array([random_value(rng, name) for _ in range(RANDOM_ROWS)], arrow)
                     for name, arrow in kinds.items()})


def write(name, table, **options):
    path = OUT / name
    pq.write_table(table, path, **options)
    return path


def main():
    rng = random.Random(SEED)
    print(f"seed {SEED}, pyarrow {pa.__version__}, pandas {pd.__version__}", file=sys.stderr)
    OUT.mkdir(parents=True, exist_ok=True)
    files = {
        "types.parquet": write("types.parquet", types_table()),
        "nested.parquet": write("nested.parquet", nested_table()),
        "random.parquet": write("random.parquet", random_table(rng), row_group_size=ROW_GROUP_ROWS),
        "uncompressed.parquet": write("uncompressed.parquet", types_table(), compression="NONE", use_dictionary=False),
        "empty.parquet": write("empty.parquet", types_table().slice(0, 0)),
    }
    write("zstd.parquet", types_table(), compression="zstd")
    reference = {
        "seed": SEED,
        "pyarrow": pa.__version__,
        "pandas": pd.__version__,
        "files": {name: expected(path, pq.read_schema(path)) for name, path in files.items()},
    }
    (OUT / "pandas_read_parquet.json").write_text(json.dumps(reference, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
