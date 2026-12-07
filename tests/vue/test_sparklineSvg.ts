// The SVG a SPARKLINE chart is drawn as, and the table cells it is put in.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SPARKLINE_OPTIONS } from "../../src/engine/functions/sparkline-math.ts";
import { SPARKLINE_CHART_TYPES, type SparklineChart, type SparklineOptions } from "../../src/engine/functions/sparklineChart.ts";
import { SPARKLINE_HEIGHT, SPARKLINE_WIDTH, sparklineSvg } from "../../src/vue/sparklineSvg.ts";
import { withSparklines } from "../../src/vue/sparklineCells.ts";

const chart = (values: number[], options: Partial<SparklineOptions> = {}): SparklineChart => ({
  options: { ...DEFAULT_SPARKLINE_OPTIONS, ...options },
  values,
});

const attributeValues = (svg: string, name: string): string[] => [...svg.matchAll(new RegExp(`\\s${name}="([^"]*)"`, "g"))].map((match) => match[1] ?? "");

const linePoints = (svg: string): [number, number][] =>
  (attributeValues(svg, "points")[0] ?? "").split(" ").map((pair) => {
    const [x = "", y = ""] = pair.split(",");
    return [Number(x), Number(y)];
  });

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  look: string;
}

const rects = (svg: string): Box[] =>
  [...svg.matchAll(/<rect x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)" ([^/]*)\/>/g)].map((match) => ({
    x: Number(match[1]),
    y: Number(match[2]),
    width: Number(match[3]),
    height: Number(match[4]),
    look: match[5] ?? "",
  }));

describe("line", () => {
  it("one point per value, left to right, the highest at the top", () => {
    const points = linePoints(sparklineSvg(chart([1, 3, 2])));
    assert.equal(points.length, 3);
    assert.deepEqual(
      points.map(([x]) => x),
      [1, SPARKLINE_WIDTH / 2, SPARKLINE_WIDTH - 1],
    );
    assert.deepEqual(
      points.map(([, y]) => y),
      [SPARKLINE_HEIGHT - 1, 1, SPARKLINE_HEIGHT / 2],
    );
  });
  it("rtl mirrors it", () =>
    assert.deepEqual(
      linePoints(sparklineSvg(chart([1, 3, 2], { rtl: true }))).map(([x]) => x),
      [SPARKLINE_WIDTH - 1, SPARKLINE_WIDTH / 2, 1],
    ));
  it("a flat series runs through the middle", () =>
    assert.deepEqual(
      linePoints(sparklineSvg(chart([5, 5]))).map(([, y]) => y),
      [SPARKLINE_HEIGHT / 2, SPARKLINE_HEIGHT / 2],
    ));
  it("values near the largest number still scale", () =>
    assert.deepEqual(
      linePoints(sparklineSvg(chart([-1e308, 0, 1e308]))).map(([, y]) => y),
      [SPARKLINE_HEIGHT - 1, SPARKLINE_HEIGHT / 2, 1],
    ));
  it("one value is a dot in the middle", () =>
    assert.deepEqual(linePoints(sparklineSvg(chart([7]))), [
      [SPARKLINE_WIDTH / 2, SPARKLINE_HEIGHT / 2],
      [SPARKLINE_WIDTH / 2, SPARKLINE_HEIGHT / 2],
    ]));
  it("ymin and ymax set the scale", () =>
    assert.deepEqual(
      linePoints(sparklineSvg(chart([5], { numbers: { ymin: 0, ymax: 10 } }))).map(([, y]) => y),
      [SPARKLINE_HEIGHT / 2, SPARKLINE_HEIGHT / 2],
    ));
  it("xmin and xmax set the horizontal scale", () =>
    assert.deepEqual(
      linePoints(sparklineSvg(chart([1, 2], { numbers: { xmin: 1, xmax: 3 } }))).map(([x]) => x),
      [1, SPARKLINE_WIDTH / 2],
    ));
  it("linewidth, kept within the cell", () => {
    assert.deepEqual(attributeValues(sparklineSvg(chart([1, 2], { numbers: { linewidth: 3 } })), "stroke-width"), ["3"]);
    assert.deepEqual(attributeValues(sparklineSvg(chart([1, 2], { numbers: { linewidth: 999 } })), "stroke-width"), [String(SPARKLINE_HEIGHT / 2)]);
    assert.deepEqual(attributeValues(sparklineSvg(chart([1, 2], { numbers: { linewidth: -1 } })), "stroke-width"), ["1"]);
  });
  it("the theme's colour, or the one given", () => {
    assert.match(sparklineSvg(chart([1, 2])), /class="ss-spark-line"/);
    assert.match(sparklineSvg(chart([1, 2], { colors: { color: "red" } })), /style="stroke:red"/);
  });
  it("no values draw nothing", () => assert.doesNotMatch(sparklineSvg(chart([])), /<polyline|<rect/));
});

describe("column", () => {
  it("bars from zero, a negative one below it", () => {
    const [up, down] = rects(sparklineSvg(chart([2, -2], { chartType: "column" })));
    assert.ok(up && down);
    assert.equal(up.y + up.height, down.y);
    assert.equal(up.height, down.height);
    assert.ok(up.x < down.x);
  });
  it("a zero draws no bar", () => assert.equal(rects(sparklineSvg(chart([0, 1], { chartType: "column" }))).length, 1));
  it("rtl mirrors it", () => {
    const [first] = rects(sparklineSvg(chart([1, 2], { chartType: "column", rtl: true })));
    assert.ok(first && first.x > SPARKLINE_WIDTH / 2);
  });
  it("colours by priority: first or last, then high or low, then negative, then color", () => {
    const colors = { color: "gray", negcolor: "red", highcolor: "green", lowcolor: "blue", firstcolor: "black", lastcolor: "white" };
    const looks = rects(sparklineSvg(chart([5, 9, -3, -1, -8, 4], { chartType: "column", colors }))).map(({ look }) => look);
    assert.deepEqual(
      looks,
      ["black", "green", "red", "red", "blue", "white"].map((color) => `style="fill:${color}"`),
    );
  });
  it("the theme's colour when none is given", () =>
    assert.ok(rects(sparklineSvg(chart([1, -1], { chartType: "column" }))).every(({ look }) => look === 'class="ss-spark-column"')));
  it("an axis at zero when asked", () => {
    assert.doesNotMatch(sparklineSvg(chart([1, -1], { chartType: "column" })), /<line/);
    const svg = sparklineSvg(chart([1, -1], { chartType: "column", axis: true }));
    assert.deepEqual(attributeValues(svg, "y1"), [String(SPARKLINE_HEIGHT / 2)]);
    assert.match(svg, /class="ss-spark-axis"/);
  });
});

describe("winloss", () => {
  it("up for a win, down for a loss, nothing for a tie, whatever the size", () => {
    const boxes = rects(sparklineSvg(chart([100, -0.5, 0, 3], { chartType: "winloss" })));
    assert.equal(boxes.length, 3);
    const [win, loss, smallWin] = boxes;
    assert.ok(win && loss && smallWin);
    assert.equal(win.height, smallWin.height);
    assert.equal(win.y + win.height, loss.y);
  });
});

describe("bar", () => {
  it("stacked from the left across the whole cell, colours alternating", () => {
    const boxes = rects(sparklineSvg(chart([1, 3], { chartType: "bar" })));
    assert.deepEqual(
      boxes.map(({ x, width }) => [x, width]),
      [
        [0, SPARKLINE_WIDTH / 4],
        [SPARKLINE_WIDTH / 4, (SPARKLINE_WIDTH * 3) / 4],
      ],
    );
    assert.deepEqual(
      boxes.map(({ look }) => look),
      ['class="ss-spark-bar1"', 'class="ss-spark-bar2"'],
    );
  });
  it("values near the largest number still stack", () =>
    assert.deepEqual(
      rects(sparklineSvg(chart([1e308, 1e308], { chartType: "bar" }))).map(({ x, width }) => [x, width]),
      [
        [0, SPARKLINE_WIDTH / 2],
        [SPARKLINE_WIDTH / 2, SPARKLINE_WIDTH / 2],
      ],
    ));
  it("a value far past a tiny max fills the cell", () =>
    assert.deepEqual(
      rects(sparklineSvg(chart([1e308], { chartType: "bar", numbers: { max: 1e-300 } }))).map(({ x, width }) => [x, width]),
      [[0, SPARKLINE_WIDTH]],
    ));
  it("max sets the full length", () =>
    assert.deepEqual(
      rects(sparklineSvg(chart([25], { chartType: "bar", numbers: { max: 100 } }))).map(({ width }) => width),
      [SPARKLINE_WIDTH / 4],
    ));
  it("rtl stacks from the right", () =>
    assert.deepEqual(
      rects(sparklineSvg(chart([1, 3], { chartType: "bar", rtl: true }))).map(({ x }) => x),
      [(SPARKLINE_WIDTH * 3) / 4, 0],
    ));
  it("negative values, a zero total and a non-positive max draw nothing", () => {
    assert.equal(rects(sparklineSvg(chart([-1, -2], { chartType: "bar" }))).length, 0);
    assert.equal(rects(sparklineSvg(chart([0], { chartType: "bar" }))).length, 0);
    assert.equal(rects(sparklineSvg(chart([1], { chartType: "bar", numbers: { max: 0 } }))).length, 0);
  });
  it("color1 and color2", () =>
    assert.deepEqual(
      rects(sparklineSvg(chart([1, 1, 1], { chartType: "bar", colors: { color1: "red", color2: "#00f" } }))).map(({ look }) => look),
      ['style="fill:red"', 'style="fill:#00f"', 'style="fill:red"'],
    ));
});

describe("the markup", () => {
  const ALLOWED_TAGS = new Set(["svg", "polyline", "rect", "line"]);
  const seeded = (seed: number) => {
    const state = { value: seed };
    return (): number => {
      state.value = (state.value * 1103515245 + 12345) % 2147483648;
      return state.value / 2147483648;
    };
  };
  const SPECIAL: [number, ...number[]] = [0, -0, 1e300, -1e300, Number.NaN, Infinity, -Infinity, 1e-300];

  it("only the chart's own tags, with finite numbers, for any series and options", () => {
    const random = seeded(7);
    const pick = <T>(items: readonly [T, ...T[]]): T => items[Math.floor(random() * items.length)] ?? items[0];
    const ROUNDS = 500;
    Array.from({ length: ROUNDS }, () => {
      const values = Array.from({ length: Math.floor(random() * 12) }, () => (random() < 0.2 ? pick(SPECIAL) : (random() - 0.5) * 1000));
      const numbers = random() < 0.5 ? { ymin: pick(SPECIAL), ymax: (random() - 0.5) * 10, max: pick(SPECIAL), linewidth: pick(SPECIAL) } : {};
      return chart(values, { chartType: pick(SPARKLINE_CHART_TYPES), rtl: random() < 0.5, axis: random() < 0.5, numbers });
    }).forEach((each) => {
      const svg = sparklineSvg(each);
      const tags = [...svg.matchAll(/<\/?([a-z]+)/g)].map((match) => match[1] ?? "");
      assert.ok(
        tags.every((tag) => ALLOWED_TAGS.has(tag)),
        svg,
      );
      const numeric = ["x", "y", "width", "height", "y1", "y2", "stroke-width"].flatMap((name) => attributeValues(svg, name));
      assert.ok(
        numeric.every((value) => Number.isFinite(Number(value))),
        svg,
      );
      assert.ok(
        rects(svg).every(({ width, height }) => width >= 0 && height >= 0),
        svg,
      );
    });
  });
  it("a colour that slipped past the options is still escaped", () => {
    const svg = sparklineSvg(chart([1, 2], { colors: { color: '"/><script>alert(1)</script>' } }));
    assert.doesNotMatch(svg, /<script/);
    assert.match(svg, /&quot;\/&gt;&lt;script&gt;/);
  });
});

describe("withSparklines", () => {
  const table = '<table><tr><td data-t="s" data-v="" id="spreadsheet-table-A1"></td><td data-t="n" id="spreadsheet-table-B1">2</td></tr></table>';
  it("draws each chart in its empty cell", () => {
    const html = withSparklines(table, [{ row: 0, col: 0, chart: chart([1, 2]) }]);
    assert.match(html, /<td data-t="s" data-v="" id="spreadsheet-table-A1" data-sparkline="line"><svg class="ss-sparkline"[^]*<\/svg><\/td>/);
    assert.match(html, /id="spreadsheet-table-B1">2<\/td>/);
  });
  it("a cell showing text, or one the table lacks, is left as it is", () => {
    assert.equal(withSparklines(table, [{ row: 0, col: 1, chart: chart([1]) }]), table);
    assert.equal(withSparklines(table, [{ row: 5, col: 0, chart: chart([1]) }]), table);
    assert.equal(withSparklines(table, []), table);
  });
  it("reads the id attribute, not one ending in id", () => {
    const other = '<table><tr><td data-id="spreadsheet-table-A1"></td></tr></table>';
    assert.equal(withSparklines(other, [{ row: 0, col: 0, chart: chart([1]) }]), other);
  });
  it("matches a whole id, not its start", () => {
    const wide = '<table><tr><td id="spreadsheet-table-A10"></td></tr></table>';
    assert.equal(withSparklines(wide, [{ row: 0, col: 0, chart: chart([1]) }]), wide);
  });
});
