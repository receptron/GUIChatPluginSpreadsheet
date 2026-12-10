// The order of sheets from inputs to outputs and the nodes on loops: by hand, and over generated graphs
// against plain reachability. The generated run prints its seed; rerun one with SHEET_ORDER_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { linkOrder, nodesOnLoops, type Link } from "../../src/core/sheetOrder.js";
import { seededRandom } from "../engine/seededRandom.js";

const link = (from: number, to: number): Link => ({ from, to });

describe("linkOrder", () => {
  it("puts every node after the nodes linking to it, the lowest ready node first", () => {
    assert.deepEqual(linkOrder(3, [link(2, 0), link(0, 1)]), [2, 0, 1]);
    assert.deepEqual(linkOrder(3, []), [0, 1, 2]);
    assert.deepEqual(linkOrder(0, []), []);
    assert.deepEqual(linkOrder(2, [link(0, 1), link(0, 1)]), [0, 1], "a repeated link counts once");
  });

  it("gives no order when nodes link to each other, or one links to itself", () => {
    assert.equal(linkOrder(3, [link(0, 1), link(1, 0)]), null);
    assert.equal(linkOrder(2, [link(1, 1)]), null);
  });
});

describe("nodesOnLoops", () => {
  it("finds the nodes of each loop, a node reading itself included, and none elsewhere", () => {
    const next = [[1], [2], [0, 3], [], [4], [6], []];
    assert.deepEqual(
      nodesOnLoops(next.length, (node) => next[node] ?? []),
      new Set([0, 1, 2, 4]),
    );
    assert.deepEqual(
      nodesOnLoops(0, () => []),
      new Set(),
    );
  });

  it("asks for each node's next nodes once, so they need not be held for the whole walk", () => {
    const next = [[1, 2], [2, 0], [0], [3]];
    const asked: number[] = [];
    const looped = nodesOnLoops(next.length, (node) => {
      asked.push(node);
      return next[node] ?? [];
    });
    assert.deepEqual(looped, new Set([0, 1, 2, 3]));
    assert.deepEqual(
      asked.toSorted((a, b) => a - b),
      [0, 1, 2, 3],
    );
  });

  it("walks a chain far longer than the call stack allows recursion for", () => {
    const LENGTH = 200_000;
    const looped = nodesOnLoops(LENGTH, (node) => [(node + 1) % LENGTH]);
    assert.equal(looped.size, LENGTH);
    assert.equal(nodesOnLoops(LENGTH, (node) => (node + 1 < LENGTH ? [node + 1] : [])).size, 0);
  });
});

const SEED = Number(process.env["SHEET_ORDER_SEED"] ?? Date.now() % 1_000_000);
const CASES = 400;
const MOST_NODES = 8;

/** The nodes `start` reaches by one edge or more. */
function reached(next: number[][], start: number): Set<number> {
  const seen = new Set<number>();
  const queue = [...(next[start] ?? [])];
  while (queue.length > 0) {
    const node = queue.pop() ?? 0;
    if (seen.has(node)) continue;
    seen.add(node);
    queue.push(...(next[node] ?? []));
  }
  return seen;
}

describe(`linkOrder and nodesOnLoops over generated graphs (seed ${SEED})`, () => {
  it(`order every link forward exactly when no node reaches itself, and find exactly the nodes that do, over ${CASES} graphs`, () => {
    console.log(`SHEET_ORDER_SEED=${SEED}`);
    const random = seededRandom(SEED);
    const seen = { ordered: 0, looped: 0 };
    Array.from({ length: CASES }, (_, k) => k).forEach((caseIndex) => {
      const count = Math.floor(random() * MOST_NODES) + 1;
      const density = random() * 0.4;
      const links = Array.from({ length: count * count }, (_, k) => link(Math.floor(k / count), k % count)).filter(() => random() < density);
      const next = Array.from({ length: count }, (_, node) => links.filter((each) => each.from === node).map((each) => each.to));
      const onLoop = new Set(Array.from({ length: count }, (_, node) => node).filter((node) => reached(next, node).has(node)));
      const context = `case ${caseIndex} (seed ${SEED}): ${JSON.stringify(links)}`;
      assert.deepEqual(
        nodesOnLoops(count, (node) => next[node] ?? []),
        onLoop,
        context,
      );
      const order = linkOrder(count, links);
      assert.equal(order === null, onLoop.size > 0, context);
      if (order !== null) {
        assert.deepEqual(
          order.toSorted((a, b) => a - b),
          Array.from({ length: count }, (_, node) => node),
          context,
        );
        links.forEach(({ from, to }) => assert.ok(order.indexOf(from) < order.indexOf(to), `${context}: ${from} -> ${to}`));
      }
      seen[order === null ? "looped" : "ordered"] += 1;
    });
    assert.ok(seen.ordered > 0 && seen.looped > 0, `both kinds generated: ${JSON.stringify(seen)}`);
  });
});
