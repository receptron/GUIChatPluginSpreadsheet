/**
 * Scenarios in the Excel download: the `<scenarios>` element Excel saves in a worksheet, which SheetJS
 * cannot write, added to the markup it wrote. It goes after the sheet's cells and any protection, where
 * Excel's schema puts it. A value is written as its text, a logical as TRUE or FALSE, as Excel keeps them. Pure.
 */

import type { Scenario, ScenarioValue } from "../core/scenarios";

const escaped = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const valueXml = (value: ScenarioValue["value"]): string => (typeof value === "boolean" ? (value ? "TRUE" : "FALSE") : escaped(String(value)));

/** One `<scenario>` as Excel saves it. */
function scenarioXml(scenario: Scenario): string {
  const comment = scenario.comment === "" ? "" : ` comment="${escaped(scenario.comment)}"`;
  const cells = scenario.values.map(({ address, value }) => `<inputCells r="${address}" val="${valueXml(value)}"/>`).join("");
  return `<scenario name="${escaped(scenario.name)}" count="${scenario.values.length}"${comment}>${cells}</scenario>`;
}

/** The `<scenarios>` element for `scenarios`, or "" for none. */
export const scenariosXml = (scenarios: readonly Scenario[]): string =>
  scenarios.length === 0 ? "" : `<scenarios current="0" show="0">${scenarios.map(scenarioXml).join("")}</scenarios>`;

/** What may stand between the cells and the scenarios in Excel's schema. */
const BEFORE_SCENARIOS = /^(?:<sheetCalcPr\b[^>]*\/>|<sheetProtection\b[^>]*\/>|<protectedRanges>[\s\S]*?<\/protectedRanges>)*/;

/** `sheetXml` with `scenarios` written after its cells; unchanged without scenarios or cells. */
export function withScenariosXml(sheetXml: string, scenarios: readonly Scenario[]): string {
  const cells = /<\/sheetData>|<sheetData\/>/.exec(sheetXml);
  if (scenarios.length === 0 || cells === null) return sheetXml;
  const after = cells.index + cells[0].length;
  const at = after + (BEFORE_SCENARIOS.exec(sheetXml.slice(after))?.[0].length ?? 0);
  return `${sheetXml.slice(0, at)}${scenariosXml(scenarios)}${sheetXml.slice(at)}`;
}
