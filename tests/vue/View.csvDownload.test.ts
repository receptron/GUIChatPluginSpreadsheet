// The View's CSV button: rendered right after the Excel download with its label and tooltip, its click
// bound to the handler, and the handler downloading the shown sheet (Shift: its formulas); and the ODS
// button after it. The View is rendered on the server, as this machine has no browser to click it in.

import { describe, expect, it, vi } from "vitest";
import { createSSRApp, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { parse } from "vue/compiler-sfc";
import type { ElementNode, TemplateChildNode } from "./templateNodes";
import { readFileSync } from "node:fs";
import View from "../../src/vue/View.vue";
import en from "../../src/lang/en";
import { csvDownloadHandler } from "../../src/vue/csvDownload";
import { NO_CUSTOM_FUNCTIONS } from "agentcalc/internal/customFunctions";
import type { SpreadsheetSheet } from "../../src/core/types";

const sheets: SpreadsheetSheet[] = [
  { name: "First", data: [[{ v: "a" }]] },
  { name: "Second", data: [[{ v: 1 }, { v: "=A1*2" }]] },
];

const noop = vi.hoisted(() => (): void => undefined);

// The workbook as loaded, at once: the server renders before an asynchronous load would finish.
vi.mock("../../src/vue/useSheetFile", async () => {
  const { ref: reactiveRef, computed } = await import("vue");
  return {
    useSheetFile: () => ({
      loading: reactiveRef(false),
      errorMessage: reactiveRef(""),
      resolvedSheets: reactiveRef(sheets),
      editableData: reactiveRef(JSON.stringify(sheets, null, 2)),
      hasChanges: computed(() => false),
      fileChangedNotice: reactiveRef(""),
      saveConflict: reactiveRef(null),
      fetchSheets: async () => undefined,
      followFile: noop,
      stopFollowingFile: noop,
      persistSheets: noop,
      adoptOwnUpdate: () => false,
      useFileVersion: noop,
      overwriteWithMine: noop,
    }),
  };
});

const result = { toolName: "presentSpreadsheet", uuid: "u", title: "Report", message: "", data: { sheets } };

const isElement = (node: TemplateChildNode): node is ElementNode => node.type === 1;
const elementsOf = (node: TemplateChildNode): ElementNode[] => (isElement(node) ? [node, ...node.children.flatMap(elementsOf)] : []);
const staticClass = (node: ElementNode): string =>
  node.props.flatMap((prop) => (prop.type === 6 && prop.name === "class" ? [prop.value?.content ?? ""] : [])).join(" ");

/** The buttons of `View.vue` with `className`, as its template has them. */
function buttonsWithClass(className: string): ElementNode[] {
  const { descriptor } = parse(readFileSync(new URL("../../src/vue/View.vue", import.meta.url), "utf8"));
  const elements = (descriptor.template?.ast?.children ?? []).flatMap(elementsOf);
  return elements.filter((element) => staticClass(element).split(/\s+/).includes(className));
}

/** The handler a button's click is bound to. */
function clickHandler(button: ElementNode | undefined): string | null {
  const click = button?.props.find((prop) => prop.type === 7 && prop.name === "on" && prop.arg?.type === 4 && prop.arg.content === "click");
  return click?.type === 7 && click.exp?.type === 4 ? click.exp.content : null;
}

const escapedPattern = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe("View ODS download", () => {
  it("renders the ODS button right after the CSV button, labelled, with its tooltip", async () => {
    const html = await renderToString(createSSRApp({ render: () => h(View, { selectedResult: result }) }));
    const csv = html.indexOf('class="csv-download-btn');
    const ods = html.indexOf('class="ods-download-btn');
    expect(ods).toBeGreaterThan(csv);
    expect(html.slice(csv, ods).split("<button")).toHaveLength(2);
    expect(html.slice(ods)).toMatch(new RegExp(`^[^>]*title="${escapedPattern(en.odsTitle)}"`));
    expect(html.slice(ods, html.indexOf("</button>", ods))).toContain(en.ods);
  });

  it("binds the button's click to the ODS download", () => {
    const buttons = buttonsWithClass("ods-download-btn");
    expect(buttons).toHaveLength(1);
    expect(clickHandler(buttons[0])).toBe("downloadOdsFile");
    expect(readFileSync(new URL("../../src/vue/View.vue", import.meta.url), "utf8")).toMatch(/const downloadOdsFile = \(\) => downloadOds\(/);
  });
});

describe("View CSV download", () => {
  it("renders the CSV button right after the Excel button, labelled, with its tooltip", async () => {
    const html = await renderToString(createSSRApp({ render: () => h(View, { selectedResult: result }) }));
    const excel = html.indexOf('class="download-btn');
    const csv = html.indexOf('class="csv-download-btn');
    expect(excel).toBeGreaterThan(-1);
    expect(csv).toBeGreaterThan(excel);
    // Between the two classes there is only the CSV button's own opening tag.
    expect(html.slice(excel, csv).split("<button")).toHaveLength(2);
    expect(html.slice(csv)).toMatch(new RegExp(`^[^>]*title="${escapedPattern(en.csvTitle)}"`));
    expect(html.slice(csv, html.indexOf("</button>", csv))).toContain(en.csv);
  });

  it("binds the button's click to the CSV handler", () => {
    const buttons = buttonsWithClass("csv-download-btn");
    expect(buttons).toHaveLength(1);
    expect(clickHandler(buttons[0])).toBe("downloadCsv");
    expect(readFileSync(new URL("../../src/vue/View.vue", import.meta.url), "utf8")).toMatch(/const downloadCsv = csvDownloadHandler\(/);
  });

  it("downloads the shown sheet's values on a click, and its formulas on Shift+click", () => {
    const calls: unknown[][] = [];
    const activeSheetIndex = ref(1);
    const click = csvDownloadHandler(
      { resolvedSheets: ref(sheets), activeSheetIndex, title: () => "Report", customFunctions: ref(NO_CUSTOM_FUNCTIONS), locale: ref("de") },
      (...args) => calls.push(args),
    );
    click({ shiftKey: false });
    activeSheetIndex.value = 0;
    click({ shiftKey: true });
    expect(calls).toEqual([
      [sheets, 1, "Report", { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: true, withFormulas: false }],
      [sheets, 0, "Report", { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: true, withFormulas: true }],
    ]);
  });
});
