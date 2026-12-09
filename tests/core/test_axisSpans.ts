import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hiddenSpans, isHiddenAt, partsAt, resolvedSpans, spanAt, type AxisSpan } from "../../src/core/axisSpans.ts";
import { seededRandom, type Random } from "../engine/seededRandom.ts";

describe("resolvedSpans", () => {
  it("lets a later entry win for the parts it sets, keeping the earlier one's other parts", () => {
    const spans = resolvedSpans([
      { first: 1, last: 8, hidden: true },
      { first: 4, last: 4, hidden: false },
      { first: 3, last: 5, size: 40 },
    ]);
    assert.deepEqual(spans, [
      { first: 1, last: 2, hidden: true },
      { first: 3, last: 3, hidden: true, size: 40 },
      { first: 4, last: 4, hidden: false, size: 40 },
      { first: 5, last: 5, hidden: true, size: 40 },
      { first: 6, last: 8, hidden: true },
    ]);
  });

  it("leaves out the indexes no entry covers, and is empty for no entries", () => {
    assert.deepEqual(
      resolvedSpans([
        { first: 0, last: 0, size: 5 },
        { first: 9, last: 9, hidden: true },
      ]),
      [
        { first: 0, last: 0, size: 5 },
        { first: 9, last: 9, hidden: true },
      ],
    );
    assert.deepEqual(resolvedSpans([]), []);
  });

  it("keeps a span reaching the last row whole, without listing its rows", () => {
    assert.deepEqual(resolvedSpans([{ first: 10, last: 1_048_575, hidden: true }]), [{ first: 10, last: 1_048_575, hidden: true }]);
  });
});

describe("spanAt, isHiddenAt and hiddenSpans", () => {
  const spans: AxisSpan[] = [
    { first: 1, last: 2, hidden: true },
    { first: 3, last: 3, size: 20 },
    { first: 5, last: 6, hidden: false },
  ];

  it("find the span holding an index, and whether it hides it", () => {
    assert.deepEqual(spanAt(spans, 3), { first: 3, last: 3, size: 20 });
    assert.equal(spanAt(spans, 4), undefined);
    assert.deepEqual(
      [0, 1, 2, 3, 5].map((index) => isHiddenAt(spans, index)),
      [false, true, true, false, false],
    );
  });

  it("lists the hidden spans alone, without their other parts", () => {
    assert.deepEqual(hiddenSpans(spans), [{ first: 1, last: 2 }]);
  });
});

// Generated: whatever the entries, the resolved spans are sorted, disjoint, and give each index the parts the entries set there.
const CASES = 300;
const WIDEST = 30;

function generatedEntry(random: Random): AxisSpan {
  const first = Math.floor(random() * WIDEST);
  const last = first + Math.floor(random() * (WIDEST / 3));
  const roll = random();
  return { first, last, ...(roll < 0.6 ? { hidden: random() < 0.5 } : {}), ...(roll > 0.4 ? { size: 1 + Math.floor(random() * 99) } : {}) };
}

describe("generated: resolvedSpans", () => {
  it("is sorted and disjoint, and agrees with partsAt at every index", () => {
    const seed = 2101;
    const random = seededRandom(seed);
    Array.from({ length: CASES }).forEach((_, index) => {
      const entries = Array.from({ length: Math.floor(random() * 6) }, () => generatedEntry(random));
      const spans = resolvedSpans(entries);
      const where = `seed ${seed} case ${index}: ${JSON.stringify(entries)}`;
      spans.slice(1).forEach((span, at) => assert.ok(span.first > (spans[at]?.last ?? -1), where));
      Array.from({ length: WIDEST * 2 }, (__, at) => at).forEach((at) => {
        const { first: _first, last: _last, ...parts } = spanAt(spans, at) ?? { first: at, last: at };
        assert.deepEqual(parts, partsAt(entries, at), `${where} at ${at}`);
      });
    });
  });
});
