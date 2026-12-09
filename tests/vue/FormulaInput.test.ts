// The formula field's completion list and argument hint, wired through the card as the View wires it:
// useMiniEditor over a file card (fakeSheetHost.ts), the field's useFormulaAssist bound to the editor's
// formula and save as FormulaInput.vue binds it, and the templates checked to hand the field's events
// to those handlers. Vitest compiles .vue files for the server here and this machine has no browser,
// so the handlers are called as the browser would call them.

import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { parse } from "vue/compiler-sfc";
import type { AttributeNode, DirectiveNode, ElementNode, TemplateChildNode } from "@vue/compiler-core";
import { useMiniEditor } from "../../src/vue/useMiniEditor";
import { useFormulaAssist } from "../../src/vue/useFormulaAssist";
import { documentedFunctionNames, functionHelpFor } from "../../src/vue/functionCatalog";
import { gridSizeOf } from "../../src/vue/editableCell";
import type { SpreadsheetSheet } from "../../src/core/types";
import { openFileCard, settle } from "./fakeSheetHost";

interface FakeKey {
  key: string;
  target: EventTarget | null;
  prevented: boolean;
  stopped: boolean;
  preventDefault: () => void;
  stopPropagation: () => void;
}

const keyEvent = (key: string, target: EventTarget | null = null): FakeKey => {
  const event: FakeKey = {
    key,
    target,
    prevented: false,
    stopped: false,
    preventDefault: () => {
      event.prevented = true;
    },
    stopPropagation: () => {
      event.stopped = true;
    },
  };
  return event;
};

const sheets = (): SpreadsheetSheet[] => [{ name: "S", data: [[{ v: 1 }, { v: 2 }]] }];

async function openField() {
  const { host, card, history, activeSheetIndex } = await openFileCard(sheets());
  const editor = useMiniEditor({
    editableData: card.editableData,
    activeSheetIndex,
    persistSheets: card.persistSheets,
    recordEdit: history.record,
    drawnGrid: () => gridSizeOf(card.resolvedSheets.value[0]?.data ?? []),
  });
  editor.openMiniEditor(0, 1);
  editor.miniEditorType.value = "object";
  const field = { caret: 0 };
  const assist = useFormulaAssist({
    formula: editor.miniEditorFormula,
    functionNames: documentedFunctionNames(),
    helpFor: functionHelpFor,
    placeCaret: (position) => {
      field.caret = position;
    },
    save: editor.saveMiniEditor,
  });
  const type = (text: string) => {
    field.caret = text.length;
    assist.typedIn(text, field.caret);
  };
  const press = (key: string) => {
    const down = keyEvent(key);
    assist.onKeydown(down);
    assist.onKeyup(keyEvent(key), field.caret);
    return down;
  };
  const highlighted = () => assist.suggestions.value[assist.activeIndex.value];
  /** B1 as the host's file holds it, once any save has gone through. */
  const savedB1 = async () => {
    await settle();
    return host.file.sheets[0]?.data[0]?.[1];
  };
  return { editor, assist, field, type, press, highlighted, savedB1 };
}

describe("formula field completion, through the card", () => {
  it("lists the documented functions a typed name starts, and Tab accepts the highlighted one", async () => {
    const { assist, field, type, press, highlighted, editor, savedB1 } = await openField();
    type("=A1+sumi");
    expect(assist.suggestions.value).toEqual(["SUMIF", "SUMIFS"]);
    expect(highlighted()).toBe("SUMIF");
    const tab = press("Tab");
    expect(tab.prevented).toBe(true);
    expect(editor.miniEditorFormula.value).toBe("=A1+SUMIF(");
    expect(field.caret).toBe("=A1+SUMIF(".length);
    expect(assist.suggestions.value).toEqual([]);
    expect(await savedB1()).toEqual({ v: 2 });
  });

  it("moves the highlight with the arrows, wrapping, and Enter accepts without saving", async () => {
    const { assist, type, press, highlighted, editor, savedB1 } = await openField();
    type("=sumi");
    expect(press("ArrowDown").prevented).toBe(true);
    expect(highlighted()).toBe("SUMIFS");
    press("ArrowDown");
    expect(highlighted()).toBe("SUMIF");
    press("ArrowUp");
    expect(highlighted()).toBe("SUMIFS");
    const enter = press("Enter");
    expect(enter.prevented).toBe(true);
    expect(editor.miniEditorFormula.value).toBe("=SUMIFS(");
    expect(assist.suggestions.value).toEqual([]);
    expect(await savedB1()).toEqual({ v: 2 });
  });

  it("closes the list on Esc without letting the key go further, and the next Enter saves", async () => {
    const { assist, type, press, savedB1 } = await openField();
    type("=A1*ab");
    expect(assist.suggestions.value.length).toBeGreaterThan(0);
    const escape = press("Escape");
    expect(escape.prevented && escape.stopped).toBe(true);
    expect(assist.suggestions.value).toEqual([]);
    const enter = press("Enter");
    expect(enter.prevented).toBe(false);
    expect(await savedB1()).toEqual({ v: "=A1*ab" });
  });

  it("saves on an Enter release once the formula an accepting Enter made has changed, its own release lost", async () => {
    const { assist, type, editor, savedB1 } = await openField();
    type("=sumif");
    assist.onKeydown(keyEvent("Enter"));
    expect(editor.miniEditorFormula.value).toBe("=SUMIF(");
    type("=A1*3");
    assist.onKeyup(keyEvent("Enter"), "=A1*3".length);
    expect(await savedB1()).toEqual({ v: "=A1*3" });
  });

  it("saves on an Enter release after the field lost the focus since the accepting press", async () => {
    const { assist, type, savedB1 } = await openField();
    type("=sumif");
    assist.onKeydown(keyEvent("Enter"));
    assist.close();
    assist.onKeyup(keyEvent("Enter"), "=SUMIF(".length);
    expect(await savedB1()).toEqual({ v: "=SUMIF(" });
  });

  it("does not save when an accepting Enter is held and repeats before its release", async () => {
    const { assist, type, editor, savedB1 } = await openField();
    type("=sumif");
    assist.onKeydown(keyEvent("Enter"));
    assist.onKeydown({ ...keyEvent("Enter"), repeat: true });
    assist.onKeyup(keyEvent("Enter"), "=SUMIF(".length);
    expect(editor.miniEditorFormula.value).toBe("=SUMIF(");
    expect(await savedB1()).toEqual({ v: 2 });
  });

  it("keeps the list closed after accepting, whatever caret the release reports", async () => {
    const { assist, type } = await openField();
    type("=su");
    assist.onKeydown(keyEvent("Tab"));
    assist.onKeyup(keyEvent("Tab"), "=su".length);
    expect(assist.suggestions.value).toEqual([]);
  });

  it("hints the call's argument at the caret, and offers nothing for a formula put in from another cell", async () => {
    const { assist, type, editor } = await openField();
    type("=IF(A1>0, ");
    expect(assist.hint.value?.before).toMatch(/^IF\(/);
    expect(assist.hint.value?.active).not.toBe("");
    editor.miniEditorFormula.value = "=A1+su";
    expect(assist.hint.value).toBeNull();
    expect(assist.suggestions.value).toEqual([]);
  });

  it("forgets the caret when the field loses the focus, so another cell with the same formula shows nothing", async () => {
    const { assist, type, editor } = await openField();
    type("=SUM(A1, ");
    expect(assist.hint.value).not.toBeNull();
    assist.close();
    editor.openMiniEditor(0, 0);
    editor.miniEditorFormula.value = "=SUM(A1, ";
    expect(assist.hint.value).toBeNull();
    assist.caretMoved("=SUM(A1, ".length);
    expect(assist.hint.value).not.toBeNull();
  });
});

describe("with no list open the field takes no key", () => {
  it("leaves Enter to save, as before", async () => {
    const { assist, type, press, savedB1 } = await openField();
    type("=A1*2");
    expect(assist.suggestions.value).toEqual([]);
    const enter = press("Enter");
    expect(enter.prevented).toBe(false);
    expect(await savedB1()).toEqual({ v: "=A1*2" });
  });

  it("leaves the arrows, Tab and Esc to the browser, and the document's arrow keys still move the cell", async () => {
    const { type, press, editor } = await openField();
    type("=SUM(A1)");
    const taken = ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Tab", "Escape"].filter((key) => {
      const event = press(key);
      return event.prevented || event.stopped;
    });
    expect(taken).toEqual([]);
    // What useMiniEditor's editable-target check tells a text field by, on a machine without a DOM.
    class FakeElement extends EventTarget {
      constructor(readonly tagName: string) {
        super();
      }
      readonly isContentEditable = false;
    }
    vi.stubGlobal("HTMLElement", FakeElement);
    try {
      const inTheField = keyEvent("ArrowLeft", new FakeElement("INPUT"));
      editor.handleKeyboardNavigation(inTheField);
      expect(inTheField.prevented).toBe(false);
      expect(editor.miniEditorCell.value).toEqual({ row: 0, col: 1 });
      const onTheTable = keyEvent("ArrowLeft", new FakeElement("TD"));
      editor.handleKeyboardNavigation(onTheTable);
      expect(onTheTable.prevented).toBe(true);
      expect(editor.miniEditorCell.value).toEqual({ row: 0, col: 0 });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

const isElement = (node: TemplateChildNode): node is ElementNode => node.type === 1;
const elementsOf = (node: TemplateChildNode): ElementNode[] => (isElement(node) ? [node, ...node.children.flatMap(elementsOf)] : []);
const templateElements = (file: string): ElementNode[] =>
  (parse(readFileSync(new URL(`../../src/vue/${file}`, import.meta.url), "utf8")).descriptor.template?.ast?.children ?? []).flatMap(elementsOf);

const isDirective = (prop: AttributeNode | DirectiveNode): prop is DirectiveNode => prop.type === 7;
/** Each `@event` / `v-model:arg` of `element`, keyed `name:arg`, with its expression's text. */
const bindingsOf = (element: ElementNode): Record<string, string> =>
  Object.fromEntries(
    element.props.filter(isDirective).map((prop) => {
      const argument = prop.arg?.type === 4 ? prop.arg.content : "";
      const expression = prop.exp?.type === 4 ? prop.exp.content : "";
      return [`${prop.name}:${argument}`, expression];
    }),
  );

describe("the templates hand the field's events to those handlers", () => {
  it("binds the formula field's input, keys, click, focus and blur", () => {
    const field = templateElements("FormulaInput.vue").find((element) => element.tag === "input");
    expect(field && bindingsOf(field)).toMatchObject({
      "on:input": "typedIn(input?.value ?? formula, caretOf(input))",
      "on:keydown": "onKeydown",
      "on:keyup": "onKeyup($event, caretOf(input))",
      "on:click": "caretMoved(caretOf(input))",
      "on:focus": "entered",
      "on:blur": "left",
    });
  });

  it("puts the field in the cell editor bar, bound to its formula and its save", () => {
    const field = templateElements("CellEditorBar.vue").find((element) => element.tag === "FormulaInput");
    expect(field && bindingsOf(field)).toMatchObject({ "model:": "formula", "on:save": "emit('save')" });
  });

  it("shows a locked cell's formula read-only: the bar passes its lock and the field puts it on the input", () => {
    const bar = templateElements("CellEditorBar.vue").find((element) => element.tag === "FormulaInput");
    const field = templateElements("FormulaInput.vue").find((element) => element.tag === "input");
    expect(bar && bindingsOf(bar)).toMatchObject({ "bind:readonly": "locked" });
    expect(field && bindingsOf(field)).toMatchObject({ "bind:readonly": "readonly" });
  });
});
