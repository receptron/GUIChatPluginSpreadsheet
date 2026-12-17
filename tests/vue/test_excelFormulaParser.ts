import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseExcelFormula } from "../../src/vue/excelFormulaParser.js";
import { printExcelFormula } from "../../src/vue/excelFormulaPrinter.js";
import type { BinaryOperator, CellNode, FormulaNode } from "../../src/vue/excelFormulaAst.js";
import { isExcelSafe } from "../../src/vue/excelFormulaAllowlist.js";
import { expression } from "./formulaAstGenerator.js";
import { pick, seededRandom } from "../core/seededRandom.js";
import { formulaTokens } from "agentcalc/internal/formulaTokens";

const SEED = Number(process.env["FORMULA_AST_SEED"] ?? Date.now() % 100000);
const GENERATED_TREES = 3000;
const GENERATED_GARBAGE = 3000;
const LONG_RUN = 20000;
const seedNote = (text: string): string => `${text} (FORMULA_AST_SEED=${SEED})`;

const cell = (column: string, row: number): CellNode => ({ kind: "cell", column, row, columnAbsolute: false, rowAbsolute: false });
const number = (text: string): FormulaNode => ({ kind: "number", text });
const binary = (operator: BinaryOperator, left: FormulaNode, right: FormulaNode): FormulaNode => ({ kind: "binary", operator, left, right });
const sheetOf = (body: string): unknown => {
  const tree = parseExcelFormula(body);
  return tree?.kind === "cell" ? tree.sheet : tree;
};
const roundTrip = (body: string): string | null => {
  const tree = parseExcelFormula(body);
  return tree === null ? null : printExcelFormula(tree);
};

describe("parseExcelFormula: Excel's precedence and associativity", () => {
  it("binds a sign tighter than ^, and ^ tighter than * and +", () => {
    assert.deepEqual(parseExcelFormula("-2^2"), binary("^", { kind: "prefix", operator: "-", operand: number("2") }, number("2")));
    assert.deepEqual(parseExcelFormula("1+2*3"), binary("+", number("1"), binary("*", number("2"), number("3"))));
  });

  it("reads every binary operator from the left, ^ included", () => {
    assert.deepEqual(parseExcelFormula("2^3^2"), binary("^", binary("^", number("2"), number("3")), number("2")));
    assert.deepEqual(parseExcelFormula("1-2-3"), binary("-", binary("-", number("1"), number("2")), number("3")));
  });

  it("puts % outside a sign, and : inside a space inside a sign", () => {
    assert.deepEqual(parseExcelFormula("-A1%"), { kind: "percent", operand: { kind: "prefix", operator: "-", operand: cell("A", 1) } });
    assert.deepEqual(parseExcelFormula("-A1:B2 C3"), {
      kind: "prefix",
      operator: "-",
      operand: binary(" ", binary(":", cell("A", 1), cell("B", 2)), cell("C", 3)),
    });
  });

  it("reads a space as an intersection only between references, else as layout", () => {
    assert.deepEqual(parseExcelFormula("A1 B1"), binary(" ", cell("A", 1), cell("B", 1)));
    assert.deepEqual(parseExcelFormula(" A1 + 1 "), binary("+", cell("A", 1), number("1")));
    assert.deepEqual(parseExcelFormula("A1 :B2"), binary(":", cell("A", 1), cell("B", 2)));
    assert.equal(parseExcelFormula("1 2"), null);
  });

  it("reads a call only when ( touches its name; a space makes a name meet a bracket", () => {
    assert.deepEqual(parseExcelFormula("LOG10(100)"), { kind: "call", name: "LOG10", args: [number("100")] });
    assert.deepEqual(parseExcelFormula("sum (A1)"), binary(" ", { kind: "name", name: "sum" }, cell("A", 1)));
  });
});

describe("parseExcelFormula: references", () => {
  it("reads columns and rows only as ends of a range", () => {
    assert.deepEqual(parseExcelFormula("$B:C"), binary(":", { kind: "column", column: "B", absolute: true }, { kind: "column", column: "C", absolute: false }));
    assert.deepEqual(parseExcelFormula("1:$3"), binary(":", { kind: "row", row: 1, absolute: false }, { kind: "row", row: 3, absolute: true }));
    assert.deepEqual(parseExcelFormula("B"), { kind: "name", name: "B" });
    assert.deepEqual(parseExcelFormula("(B):C"), binary(":", { kind: "name", name: "B" }, { kind: "column", column: "C", absolute: false }));
  });

  it("reads a reference past Excel's grid, or with a leading zero, as a name", () => {
    ["XFE1", "A1048577", "A0", "A01"].forEach((word) => assert.deepEqual(parseExcelFormula(word), { kind: "name", name: word }, word));
  });

  it("reads plain, quoted, non-ASCII and 3-D sheet prefixes", () => {
    assert.deepEqual(sheetOf("基準!B1"), { first: "基準" });
    assert.deepEqual(sheetOf("'It''s'!B1"), { first: "It's" });
    assert.deepEqual(sheetOf("Jan:Mar!B1"), { first: "Jan", last: "Mar" });
    assert.deepEqual(sheetOf("'Q 1':'Q 2'!B1"), { first: "Q 1", last: "Q 2" });
    assert.deepEqual(sheetOf("'Jan:Mar'!B1"), { first: "Jan", last: "Mar" });
    assert.deepEqual(parseExcelFormula("A1:Data!B2"), binary(":", cell("A", 1), { ...cell("B", 2), sheet: { first: "Data" } }));
  });

  it("reads A1# and ANCHORARRAY of one cell alike, and a file's prefixes only in a file's spelling", () => {
    const spill = { kind: "spill", operand: cell("A", 1) };
    assert.deepEqual(parseExcelFormula("A1#"), spill);
    assert.deepEqual(parseExcelFormula("_xlfn.ANCHORARRAY(A1)", "stored"), spill);
    assert.deepEqual(parseExcelFormula("_xlfn._xlws.FILTER(A1)", "stored"), { kind: "call", name: "FILTER", args: [cell("A", 1)] });
    assert.deepEqual(parseExcelFormula("_xlfn.XLOOKUP(A1)"), { kind: "call", name: "_XLFN.XLOOKUP", args: [cell("A", 1)] });
    assert.deepEqual(parseExcelFormula("ANCHORARRAY(A1,B1)"), { kind: "call", name: "ANCHORARRAY", args: [cell("A", 1), cell("B", 1)] });
    assert.deepEqual(parseExcelFormula("jis(A1)"), { kind: "call", name: "DBCS", args: [cell("A", 1)] });
  });

  it("reads SINGLE of one argument as its @, as Excel shows it, and SINGLE of anything else as a call", () => {
    const at = { kind: "prefix", operator: "@", operand: binary(":", cell("A", 1), cell("A", 3)) };
    assert.deepEqual(parseExcelFormula("@A1:A3"), at);
    assert.deepEqual(parseExcelFormula("single(A1:A3)"), at);
    assert.deepEqual(parseExcelFormula("_xlfn.SINGLE(A1:A3)", "stored"), at);
    assert.deepEqual(parseExcelFormula("SINGLE()"), { kind: "call", name: "SINGLE", args: [] });
    assert.deepEqual(parseExcelFormula("SINGLE(A1,A2)"), { kind: "call", name: "SINGLE", args: [cell("A", 1), cell("A", 2)] });
    assert.deepEqual(parseExcelFormula("SINGLE(,)"), { kind: "call", name: "SINGLE", args: [{ kind: "missing" }, { kind: "missing" }] });
  });

  it("reads unions inside brackets and empty arguments", () => {
    assert.deepEqual(parseExcelFormula("(A1,B1)"), binary(",", cell("A", 1), cell("B", 1)));
    assert.deepEqual(parseExcelFormula("IF(A1,,1)"), { kind: "call", name: "IF", args: [cell("A", 1), { kind: "missing" }, number("1")] });
    assert.deepEqual(parseExcelFormula("NOW( )"), { kind: "call", name: "NOW", args: [] });
  });

  it("reads array constants of numbers (signed), texts, booleans and errors", () => {
    assert.deepEqual(parseExcelFormula('{-1,"a";TRUE,#n/a}'), {
      kind: "array",
      rows: [
        [number("-1"), { kind: "text", value: "a" }],
        [
          { kind: "boolean", value: true },
          { kind: "error", code: "#N/A" },
        ],
      ],
    });
  });
});

describe("parseExcelFormula and printExcelFormula: a bracket between a range's ends (#1807)", () => {
  const apartOf = (body: string): (true | undefined)[] => {
    const tree = parseExcelFormula(body);
    const ranges: (true | undefined)[] = [];
    for (let node = tree; node?.kind === "binary" && node.operator === ":"; node = node.left) ranges.unshift(node.apart);
    return ranges;
  };

  it("sets a range apart when a bracket keeps a sheet prefix off its right end", () => {
    assert.deepEqual(apartOf("('My Sheet'!D1):$B2"), [true]);
    assert.deepEqual(apartOf("Data!A1:(B2)"), [true]);
    assert.deepEqual(apartOf("('Jan:Mar'!A1):B2"), [true]);
    assert.deepEqual(apartOf("(Data!A1:B2):C3"), [undefined, true]);
    assert.deepEqual(apartOf("Data!A1:(B2):C3"), [true, undefined]);
    assert.deepEqual(apartOf("(Data!A:A):B:B"), [undefined, true, undefined]);
    assert.deepEqual(parseExcelFormula("Data!A1:(B2:C3)"), {
      ...binary(":", { ...cell("A", 1), sheet: { first: "Data" } }, binary(":", cell("B", 2), cell("C", 3))),
      apart: true,
    });
  });

  it("leaves a range bare where the prefix covers both ends, or the bracket changes no sheet", () => {
    [
      "'My Sheet'!D1:$B2",
      "Data!A1:B2:C3",
      "(A1):(B2)",
      "(Data!A1):Data!B2",
      "Data!A1:(Data!B2)",
      "Data!A1:(rate)",
      "Data!A1:(INDEX(B:B,2))",
      "(INDEX(Data!A:A,1)):B2",
    ].forEach((body) =>
      assert.ok(
        apartOf(body).every((apart) => apart === undefined),
        body,
      ),
    );
  });

  it("prints the bracket back: around the right end, or around the left before a whole column or row", () => {
    [
      ["('My Sheet'!D1):$B2", "'My Sheet'!D1:($B2)"],
      ["'My Sheet'!D1:($B2)", "'My Sheet'!D1:($B2)"],
      ["(Data!A1:B2):C3", "Data!A1:B2:(C3)"],
      ["Data!A1:(B2):C3", "Data!A1:(B2):C3"],
      ["Data!A1:(B2:C3)", "Data!A1:(B2:C3)"],
      ["(Data!A:A):B:B", "(Data!A:A):B:B"],
      ["(Data!1:1):2", "(Data!1:1):2"],
      ["(Data!A1):B", "(Data!A1):B"],
      ["'My Sheet'!D1:$B2", "'My Sheet'!D1:$B2"],
      ["(A1):(B2)", "A1:B2"],
      ["Data!A:B:C", "Data!A:B:C"],
    ].forEach(([typed, printed]) => assert.equal(roundTrip(typed ?? ""), printed, typed));
  });

  it("prints a long chain of ranges set apart without overflowing the stack", () => {
    const body = `Data!A1${":(B2)".repeat(1600)}`;
    assert.equal(roundTrip(body), body);
  });
});

describe("parseExcelFormula: text Excel's grammar refuses", () => {
  it("answers null for unbalanced brackets, unclosed quotes and operators missing an operand", () => {
    ["SUM(", "SUM(A1))", "(1}", "{1,2", '"abc""', "'sheet!A1", "1+", "*2", "1**2", "=<", "A1:", "Data!", "", "  "].forEach((body) =>
      assert.equal(parseExcelFormula(body), null, body),
    );
  });

  it("answers null for separators out of place and arrays holding more than constants", () => {
    ["1,2", "1;2", "(,A1)", "(A1,)", "{}", "{1,,2}", "{1;}", "{A1}", "{NA()}", "{--1}", "{(1)}", "SUM(1;2)"].forEach((body) =>
      assert.equal(parseExcelFormula(body), null, body),
    );
  });

  it("answers null for trim references, structured references, unknown error literals and a stray #", () => {
    ["SUM(A1)B1", "{+1}", "A1:.A10", "Table1[Col]", "#SPILL!", "#", "A1##", "!A1", "1!A1", "Data! A1", "$Data!A1"].forEach((body) =>
      assert.equal(parseExcelFormula(body), null, body),
    );
  });

  it("never throws, whatever the text", () => {
    const random = seededRandom(SEED);
    const pieces = [..."()[]{},;:!#@$'\"%+-*/^&=<> \t\n.A1Z9_基", "SUM(", "Data!", "'My Sheet'!", "TRUE", "#N/A", "1E+"];
    Array.from({ length: GENERATED_GARBAGE }, () => Array.from({ length: 1 + Math.floor(random() * 12) }, () => pick(random, pieces)).join("")).forEach(
      (body) => assert.doesNotThrow(() => parseExcelFormula(body), seedNote(body)),
    );
  });

  it("parses a long run of signs without overflowing, and answers null for brackets nested past the stack", () => {
    assert.equal(roundTrip("+".repeat(LONG_RUN) + "1"), "+".repeat(LONG_RUN) + "1");
    assert.equal(roundTrip("1" + "%".repeat(LONG_RUN)), "1" + "%".repeat(LONG_RUN));
    assert.equal(roundTrip("1+".repeat(LONG_RUN) + "1"), "1+".repeat(LONG_RUN) + "1");
    assert.equal(parseExcelFormula("(".repeat(LONG_RUN) + "1" + ")".repeat(LONG_RUN)), null);
  });
});

describe("isExcelSafe: trees only a generator builds", () => {
  it("refuses a whole column or row anywhere but at an end of its range", () => {
    const column: FormulaNode = { kind: "column", column: "B", absolute: false };
    assert.equal(isExcelSafe(column), false);
    assert.equal(isExcelSafe({ kind: "binary", operator: "+", left: column, right: number("1") }), false);
    assert.equal(isExcelSafe({ kind: "binary", operator: ":", left: column, right: column }), true);
  });
});

describe(`printExcelFormula then parseExcelFormula: generated trees read back as themselves (seed ${SEED})`, () => {
  it("prints each generated tree to text that parses, in a file's spelling, to the same tree", () => {
    const random = seededRandom(SEED);
    Array.from({ length: GENERATED_TREES }, () => expression(random)).forEach((tree) => {
      const printed = printExcelFormula(tree);
      assert.deepEqual(parseExcelFormula(printed, "stored"), tree, seedNote(printed));
    });
  });
});

/** Each node's text from where it starts, as `kind:text-from-there`, the brackets that only group it left out. */
function startsOf(body: string): string[] {
  const starts = new Map<FormulaNode, number>();
  parseExcelFormula(body, "typed", starts);
  const tokens = formulaTokens(body);
  return [...starts].map(
    ([node, index]) =>
      `${node.kind}:${tokens
        .slice(index)
        .map((token) => token.text)
        .join("")}`,
  );
}

describe("parseExcelFormula: where each node's text starts", () => {
  it("starts a node at its first token, a group's node inside its brackets, an operator's at its left operand's text", () => {
    assert.ok(startsOf("(A1:A3)*2").includes("binary:A1:A3)*2"));
    assert.ok(startsOf("(A1:A3)*2").includes("binary:(A1:A3)*2"));
    assert.ok(startsOf("-@SUM( B1 )%").includes("prefix:@SUM( B1 )%"));
    assert.ok(startsOf("-@SUM( B1 )%").includes("percent:-@SUM( B1 )%"));
    assert.ok(startsOf("-@SUM( B1 )%").includes("cell:B1 )%"));
    assert.ok(startsOf("Data!A:C").includes("column:Data!A:C"));
    assert.ok(startsOf("1 + {1,2}").includes("array:{1,2}"));
  });

  it("reads the same tree whether or not it records where nodes start", () => {
    const random = seededRandom(SEED);
    Array.from({ length: GENERATED_TREES }, () => printExcelFormula(expression(random))).forEach((printed) => {
      const starts = new Map<FormulaNode, number>();
      assert.deepEqual(parseExcelFormula(printed, "stored", starts), parseExcelFormula(printed, "stored"), seedNote(printed));
      assert.ok(
        [...starts.values()].every((index) => index >= 0),
        seedNote(printed),
      );
    });
  });
});
