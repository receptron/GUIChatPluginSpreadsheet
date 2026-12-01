// Goal seek as a pure search over f(x). Rerun the generated check with GOAL_SEEK_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { seek, type SeekLimits, type SeekResult } from "../../src/core/goalSeek.js";
import { seededRandom } from "../engine/seededRandom.js";

const LIMITS: SeekLimits = { evaluations: 100, timeMs: 2_000, tolerance: 1e-9 };
const still = (): number => 0;
const closeEnough = (y: number, target: number): boolean => Math.abs(y - target) <= LIMITS.tolerance * Math.max(1, Math.abs(target));

function found(result: SeekResult): { x: number; y: number } {
  assert.equal(result.kind, "found", JSON.stringify(result));
  return result.kind === "found" ? result.point : { x: Number.NaN, y: Number.NaN };
}

function notFound(result: SeekResult): Extract<SeekResult, { kind: "not found" }> {
  assert.equal(result.kind, "not found", JSON.stringify(result));
  if (result.kind !== "not found") throw new Error("found");
  return result;
}

describe("seek finds", () => {
  it("a straight line's root in a few calculations", () => {
    const result = seek((x) => 3 * x + 2, 14, 0, LIMITS, still);
    assert.equal(found(result).x, 4);
    assert.ok(result.evaluations <= 3);
  });

  it("roots of curves, from the start or from 0", () => {
    [
      { f: (x: number) => x * x, target: 2, start: 1, root: Math.SQRT2 },
      { f: (x: number) => x * x, target: 2, start: 0, root: Math.SQRT2 },
      { f: (x: number) => x ** 3 - 2 * x - 5, target: 0, start: 0, root: 2.0945514815423265 },
      { f: (x: number) => Math.exp(x), target: 1000, start: 0, root: Math.log(1000) },
      { f: (x: number) => Math.atan(x), target: 1.5, start: 0, root: Math.tan(1.5) },
    ].forEach(({ f, target, start, root }) => {
      const point = found(seek(f, target, start, LIMITS, still));
      assert.ok(closeEnough(point.y, target), `${target}: ${point.y}`);
      assert.ok(Math.abs(point.x - root) < 1e-6 * Math.max(1, Math.abs(root)), `${root}: ${point.x}`);
    });
  });

  it("a loan's rate from its payment, as Excel's Goal Seek does", () => {
    const payment = (rate: number): number => (rate === 0 ? 100_000 / 360 : (100_000 * rate) / (1 - (1 + rate) ** -360));
    const point = found(seek(payment, 600, 0.01, LIMITS, still));
    assert.ok(closeEnough(point.y, 600));
    assert.ok(Math.abs(point.x - 0.0050058) < 1e-6);
  });

  it("a root next to a point where f is no number", () => {
    const point = found(seek((x) => (x === 0 ? null : 1 / x), 4, 0, LIMITS, still));
    assert.equal(point.x, 0.25);
  });

  it("a steep continuous crossing the numbers cannot resolve finer, at the nearer of two neighbouring values", () => {
    const root = 750831.682181094;
    const f = (x: number): number => Math.sign(x - root) * Math.abs(x - root) ** 1.106634975911395 * 731.6717476096004;
    const point = found(seek(f, 0, 750831.68067392, LIMITS, still));
    assert.ok(Math.abs(point.x - root) < 1e-9, String(point.x));
    assert.ok(Math.abs(point.y) < 1e-6, String(point.y));
  });

  it("the start itself when it already gives the target", () => {
    const result = seek((x) => x * 2, 10, 5, LIMITS, still);
    assert.equal(found(result).x, 5);
    assert.equal(result.evaluations, 1);
  });
});

describe("seek says honestly that it found nothing", () => {
  it("for a target out of reach, with the closest point", () => {
    const result = notFound(seek((x) => x * x, -1, 5, LIMITS, still));
    assert.equal(result.stop, "limit");
    assert.ok(result.closest !== null && result.closest.y >= 0);
    assert.equal(result.evaluations, LIMITS.evaluations);
  });

  it("for a jump across the target", () => {
    const result = notFound(seek((x) => (x < 3 ? 0 : 10), 5, 0, LIMITS, still));
    assert.equal(result.stop, "jump");
  });

  it("for a goal that does not depend on x", () => {
    const result = notFound(seek(() => 7, 1, 0, LIMITS, still));
    assert.equal(result.stop, "flat");
    assert.ok(result.evaluations < LIMITS.evaluations);
  });

  it("for a goal that is never a number", () => {
    const result = notFound(seek(() => null, 1, 0, LIMITS, still));
    assert.equal(result.stop, "not a number");
    assert.equal(result.closest, null);
  });

  it("when the time limit passes, by the clock it is given", () => {
    const clock = { now: 0 };
    const result = notFound(
      seek(
        (x) => {
          clock.now += 500;
          return x * x;
        },
        -1,
        5,
        LIMITS,
        () => clock.now,
      ),
    );
    assert.equal(result.stop, "time");
    assert.ok(result.evaluations <= LIMITS.timeMs / 500 + 1);
  });

  it("names the limit, not the lack of a number, when a limit cut the search short", () => {
    assert.equal(notFound(seek(() => null, 1, 0, { ...LIMITS, evaluations: 1 }, still)).stop, "limit");
    const clock = { now: 0 };
    const late = (): number => {
      clock.now += LIMITS.timeMs + 1;
      return clock.now;
    };
    assert.equal(notFound(seek(() => null, 1, 0, LIMITS, late)).stop, "time");
  });

  it("for a target or start that is no finite number, before calculating anything", () => {
    [
      [Number.POSITIVE_INFINITY, 0],
      [Number.NaN, 0],
      [1, Number.NEGATIVE_INFINITY],
    ].forEach(([target = 0, start = 0]) => {
      const calls = { count: 0 };
      const result = notFound(
        seek(
          (x) => {
            calls.count += 1;
            return x;
          },
          target,
          start,
          LIMITS,
          still,
        ),
      );
      assert.equal(result.stop, "not finite");
      assert.equal(calls.count, 0);
    });
  });

  it("never past the calculation limit, whatever f does", () => {
    const calls = { count: 0 };
    seek(
      () => {
        calls.count += 1;
        return Math.random();
      },
      5,
      0,
      LIMITS,
      still,
    );
    assert.ok(calls.count <= LIMITS.evaluations);
  });
});

const baseSeed = Number(process.env.GOAL_SEEK_SEED ?? Date.now() % 1_000_000);

describe(`a found x gives the target, and a reachable target is found (seed ${baseSeed})`, () => {
  it("for generated increasing functions and targets in their range", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: 300 }).forEach(() => {
      const [slope, curve, shift] = [0.1 + random() * 10, random() * 3, (random() - 0.5) * 100];
      const f = (x: number): number => slope * x + curve * x ** 3 + shift;
      const root = (random() - 0.5) * 200;
      const target = f(root);
      const start = (random() - 0.5) * 400;
      const result = seek(f, target, start, LIMITS, still);
      const message = `seed ${baseSeed}: ${slope}x + ${curve}x^3 + ${shift} = ${target} from ${start}`;
      assert.equal(result.kind, "found", message);
      if (result.kind === "found") assert.ok(closeEnough(f(result.point.x), target), message);
    });
  });
});
