// A copy as the View wires it: the rows the card hides, a filter's and the layout's, and whether a filter is on.

import { describe, expect, it } from "vitest";
import { computed, ref } from "vue";
import { useCellSelection } from "../../src/vue/useCellSelection";
import en from "../../src/lang/en";

function selectionOver(hiddenRows: number[], filterOn: boolean) {
  const texts = [
    ["h", "k"],
    ["a", "1"],
    ["b", "2"],
    ["c", "3"],
  ];
  const values = [
    ["h", "k"],
    ["a", 1],
    ["b", 2],
    ["c", 3],
  ];
  const selection = useCellSelection({
    values: computed(() => values),
    texts: computed(() => texts),
    activeSheetIndex: ref(0),
    locale: ref("en-US"),
    messages: ref(en),
    editingCell: ref({ row: 0, col: 0 }),
    editorOpen: ref(true),
    hiddenRows: computed(() => new Set(hiddenRows)),
    filterOn: computed(() => filterOn),
  });
  selection.extendTo({ row: 3, col: 1 });
  return selection;
}

describe("useCellSelection's copy", () => {
  it("copies rows hidden by hand when no filter is on", () => {
    expect(selectionOver([2], false).copyText()).toBe("h\tk\na\t1\nb\t2\nc\t3");
  });

  it("leaves out every hidden row while a filter is on", () => {
    expect(selectionOver([1, 2], true).copyText()).toBe("h\tk\nc\t3");
  });

  it("leaves the hidden rows out of the status line either way", () => {
    const shown = (hidden: number[], filterOn: boolean) => selectionOver(hidden, filterOn).summary.value.map(({ label, value }) => `${label} ${value}`);
    expect(shown([1, 2], false)).toEqual(shown([1, 2], true));
    expect(shown([1, 2], false)).not.toEqual(shown([], false));
  });
});
