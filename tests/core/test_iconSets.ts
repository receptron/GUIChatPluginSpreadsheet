// Icon sets: Excel's documented rule (the highest threshold a number reaches picks its icon, tested from
// the top down; equal percent bands for a new rule), the rule as written, drawn and downloaded, and a
// seeded property (seed printed; ICON_SETS_SEED reruns one).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readConditionalFormats, type ConditionalFormat } from "../../src/core/conditionalFormat.js";
import { conditionalLooks, type RuleLook } from "../../src/core/conditionalLooks.js";
import { defaultIconStops, iconBand, iconOf, ICON_SET_NAMES, ICON_SETS, type IconStop } from "../../src/core/iconSets.js";
import { cellStyleCss } from "../../src/vue/cellStyleCss.js";
import { iconSvg, iconUrl } from "../../src/vue/iconSvg.js";
import { withConditionalFormatsXml } from "../../src/vue/xlsxConditionalFormats.js";
import { forTrials } from "../engine/seededRandom.js";

const ONE_TO_TEN = Array.from({ length: 10 }, (_, index) => [index + 1]);
const never = (): boolean => false;

const read = (raw: unknown): { formats: ConditionalFormat[]; problems: string[] } => readConditionalFormats([raw], 20);

/** Each row's icon under the one rule `raw`, as "shape colour/angle" text, or "none". */
function iconsOver(raw: unknown, values: readonly (readonly unknown[])[] = ONE_TO_TEN): string[] {
  const { formats, problems } = read(raw);
  assert.deepEqual(problems, []);
  const looks = conditionalLooks(formats, { values, holds: never });
  return values.map((_, row) => {
    const icon = looks.get(`${row},0`)?.icon?.icon;
    if (icon === undefined) return "none";
    if (icon.shape === "arrow") return `${icon.colour} ${icon.angle}`;
    return "colour" in icon ? `${icon.shape} ${icon.colour}` : `${icon.shape} ${icon.filled}`;
  });
}

/** Number thresholds at 4 and 8, both inclusive or both strict. */
const fourAndEight = (gte: boolean) => [
  { type: "number", value: 4, gte },
  { type: "number", value: 8, gte },
];
/** Each row's traffic light over 1 … 10 with thresholds at 4 and 8. */
const lightsAtFourAndEight = (gte: boolean): string[] => iconsOver({ range: "A1:A10", type: "iconSet", icons: "3TrafficLights1", stops: fourAndEight(gte) });

describe("Excel's icon rule", () => {
  it("gives three arrows equal percent bands by default: red below 33%, yellow from 33%, green from 67%", () => {
    // 1 … 10: 33% of the way is 3.97 and 67% is 7.03.
    const red = ["red -90", "red -90", "red -90"];
    const yellow = ["yellow 0", "yellow 0", "yellow 0", "yellow 0"];
    assert.deepEqual(iconsOver({ range: "A1:A10", type: "iconSet", icons: "3Arrows" }), [...red, ...yellow, "green 90", "green 90", "green 90"]);
  });

  it("reaches a threshold at it (>=), or only past it with gte false", () => {
    assert.deepEqual(lightsAtFourAndEight(true).slice(2, 9), [
      "circle red",
      "circle yellow",
      "circle yellow",
      "circle yellow",
      "circle yellow",
      "circle green",
      "circle green",
    ]);
    assert.deepEqual(lightsAtFourAndEight(false).slice(2, 9), [
      "circle red",
      "circle red",
      "circle yellow",
      "circle yellow",
      "circle yellow",
      "circle yellow",
      "circle green",
    ]);
  });

  it("takes percentiles as PERCENTILE.INC, numbers as written, and the top band first when they cross", () => {
    const quartiles = iconsOver({
      range: "A1:A10",
      type: "iconSet",
      icons: "4Rating",
      stops: [
        { type: "percentile", value: 25 },
        { type: "percentile", value: 50 },
        { type: "percentile", value: 75 },
      ],
    });
    // PERCENTILE.INC of 1 … 10 at 25%, 50%, 75%: 3.25, 5.5, 7.75.
    assert.deepEqual(quartiles, ["bars 1", "bars 1", "bars 1", "bars 2", "bars 2", "bars 3", "bars 3", "bars 4", "bars 4", "bars 4"]);
    assert.equal(
      iconBand(
        5,
        [9, 2],
        [
          { type: "number", value: 9, gte: true },
          { type: "number", value: 2, gte: true },
        ],
      ),
      2,
    );
    // Equal thresholds: 5 is not past the lower (">5") but reaches the higher (">=5"), so it takes the top band.
    const equal: IconStop[] = [
      { type: "number", value: 5, gte: false },
      { type: "number", value: 5, gte: true },
    ];
    assert.equal(iconBand(5, [5, 5], equal), 2);
  });

  it("turns the order over with reverse, and draws nothing on blanks, text or errors", () => {
    const reversed = iconsOver({ range: "A1:A10", type: "iconSet", icons: "3Arrows", reverse: true });
    assert.deepEqual([reversed[0], reversed[9]], ["green 90", "red -90"]);
    assert.deepEqual(iconsOver({ range: "A1:A4", type: "iconSet" }, [[""], ["x"], [true], [3]]), ["none", "none", "none", "circle green"]);
  });

  it("gives each set Excel's count of icons and its equal bands", () => {
    assert.equal(ICON_SET_NAMES.length, 17);
    assert.deepEqual(
      defaultIconStops(3).map(({ value }) => value),
      [33, 67],
    );
    assert.deepEqual(
      defaultIconStops(4).map(({ value }) => value),
      [25, 50, 75],
    );
    assert.deepEqual(
      defaultIconStops(5).map(({ value }) => value),
      [20, 40, 60, 80],
    );
    ICON_SET_NAMES.forEach((name) => assert.equal(ICON_SETS[name].length, Number(name[0]), name));
  });
});

describe("reading an icon set rule", () => {
  it("defaults to three traffic lights, shows the value, and keeps reverse and showValue", () => {
    const [format] = read({ range: "A1:A3", type: "iconSet" }).formats;
    assert.deepEqual(format && { ...format, area: undefined }, {
      type: "iconSet",
      icons: "3TrafficLights1",
      stops: defaultIconStops(3),
      reverse: false,
      showValue: true,
      range: "A1:A3",
      area: undefined,
      style: {},
      stopIfTrue: false,
    });
  });

  it("leaves out a rule with an unknown set, the wrong count of stops, min or max, a share past 100, or stops high to low", () => {
    const refused = [
      { icons: "3Stars" },
      { icons: "3Arrows", stops: [{ type: "percent", value: 50 }] },
      { icons: "3Arrows", stops: [{ type: "min" }, { type: "percent", value: 50 }] },
      {
        icons: "3Arrows",
        stops: [
          { type: "percent", value: 50 },
          { type: "percent", value: 150 },
        ],
      },
      {
        icons: "3Arrows",
        stops: [
          { type: "number", value: 9 },
          { type: "number", value: 2 },
        ],
      },
      { icons: "3Arrows", stops: "33,67" },
    ];
    refused.forEach((rule) => {
      const { formats, problems } = read({ range: "A1:A3", type: "iconSet", ...rule });
      assert.deepEqual(formats, [], JSON.stringify(rule));
      assert.equal(problems.length, 1, JSON.stringify(rule));
    });
  });
});

describe("drawing and downloading", () => {
  const look: RuleLook["icon"] = { icon: { shape: "arrow", angle: 90, colour: "green" }, showValue: true };

  it("puts the icon at the cell's left, over a data bar, and hides the value for an icon only", () => {
    const css = cellStyleCss(null, null, undefined, look);
    assert.match(
      css,
      /^background-image:url\('data:image\/svg\+xml,%3Csvg[^']*'\);background-repeat:no-repeat;background-position:2px center;background-size:14px 14px;padding-left:19px$/,
    );
    assert.doesNotMatch(css, /"/);
    const withBar = cellStyleCss(null, null, { share: 0.5, color: "#638ec6" }, look);
    assert.match(withBar, /background-image:url\([^)]*\),linear-gradient\(to right,#638ec6cc 0%,#638ec64d 50%,transparent 50%\)/);
    assert.match(withBar, /background-position:2px center,0 0;background-size:14px 14px,100% 100%/);
    const iconOnly = cellStyleCss({ color: "red" }, null, undefined, { ...look, showValue: false });
    assert.match(iconOnly, /color:transparent/);
    assert.doesNotMatch(iconOnly, /color:#/);
  });

  it("draws every icon of every set as one SVG document", () => {
    ICON_SET_NAMES.forEach((name) =>
      ICON_SETS[name].forEach((icon) => {
        const svg = iconSvg(icon);
        assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 16 16">.+<\/svg>$/, name);
        assert.equal(decodeURIComponent(iconUrl(icon).slice("url('data:image/svg+xml,".length, -"')".length)), svg);
      }),
    );
  });

  it("writes Excel's iconSet rule: the set, a 0 percent floor, each threshold, gte, reverse and showValue", () => {
    const { formats } = read({
      range: "D2:D20",
      type: "iconSet",
      icons: "3Arrows",
      stops: [
        { type: "percent", value: 33 },
        { type: "number", value: 67, gte: false },
      ],
      reverse: true,
      showValue: false,
    });
    const sheet = '<worksheet><sheetData/><pageMargins left="0.7"/></worksheet>';
    const { sheetXmls } = withConditionalFormatsXml("<styleSheet></styleSheet>", [sheet], [formats]);
    assert.equal(
      sheetXmls[0],
      '<worksheet><sheetData/><conditionalFormatting sqref="D2:D20"><cfRule type="iconSet" priority="1"><iconSet iconSet="3Arrows" reverse="1" showValue="0"><cfvo type="percent" val="0"/><cfvo type="percent" val="33"/><cfvo type="num" val="67" gte="0"/></iconSet></cfRule></conditionalFormatting><pageMargins left="0.7"/></worksheet>',
    );
  });
});

/** Excel's procedure as it documents it: from the highest threshold down, the first one the value reaches gives its band. */
function topDown(value: number, points: readonly number[], stops: readonly IconStop[]): number {
  const reached = (at: number): boolean => (stops[at]?.gte ? value >= (points[at] ?? 0) : value > (points[at] ?? 0));
  const first = points.map((_, index) => points.length - 1 - index).find(reached);
  return first === undefined ? 0 : first + 1;
}

const TRIALS = 300;
const baseSeed = Number(process.env["ICON_SETS_SEED"] ?? Date.now() % 1_000_000);
console.log(`ICON_SETS_SEED=${baseSeed}`);

describe("generated thresholds", () => {
  it("picks the band of the highest threshold reached (equal thresholds included), never moving down as the value rises", () => {
    forTrials(baseSeed, TRIALS, (random) => {
      const points = Array.from({ length: 1 + Math.floor(random() * 4) }, () => Math.round(random() * 100)).toSorted((a, b) => a - b);
      const stops: IconStop[] = points.map((value) => ({ type: "number", value, gte: random() < 0.7 }));
      const values = Array.from({ length: 20 }, () => Math.round(random() * 110) - 5).toSorted((a, b) => a - b);
      const bands = values.map((value) => iconBand(value, points, stops));
      bands.forEach((band, index) => {
        const value = values[index] ?? 0;
        assert.equal(band, topDown(value, points, stops), `seed ${baseSeed}`);
        assert.ok(index === 0 || band >= (bands[index - 1] ?? 0), `seed ${baseSeed}`);
        assert.ok(iconOf("5Arrows", Math.min(band, 4), false) !== undefined, `seed ${baseSeed}`);
      });
    });
  });
});
