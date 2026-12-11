// The names a formula may read through INDIRECT. Rerun the generated run with INDIRECT_NAMES_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formulaTokens } from "../../src/engine/formulaTokens.js";
import { indirectNameReads } from "../../src/core/indirectNameReads.js";
import { importedFormula } from "../../src/core/xlsxFormulaImport.js";
import { pick, seededRandom } from "../engine/seededRandom.js";

const NAMES = new Set(["GONE", "RATE"]);
const reads = (formula: string) => indirectNameReads(formulaTokens(formula), NAMES);
const SEED = Number(process.env["INDIRECT_NAMES_SEED"] ?? "1525");
const TRIALS = 500;

describe("indirectNameReads", () => {
  it("reads a text spelling a name in a formula calling INDIRECT, alone or after a sheet", () => {
    assert.deepEqual(reads('INDIRECT("Gone")'), [{ name: "Gone", sheet: null }]);
    assert.deepEqual(reads('_xlfn.INDIRECT( " rate " ) + 1'), [{ name: "rate", sheet: null }]);
    assert.deepEqual(reads('_xlws.INDIRECT("rate")'), [{ name: "rate", sheet: null }]);
    assert.deepEqual(reads('_xlfn._xleta.INDIRECT("rate")'), [{ name: "rate", sheet: null }]);
    assert.deepEqual(reads(`INDIRECT("'Q1 ''A'''!Rate")`), [{ name: "Rate", sheet: "Q1 'A'" }]);
    assert.deepEqual(reads('IF(A1,INDIRECT(B1),"Gone")'), [{ name: "Gone", sheet: null }]);
  });

  it("reads nothing without INDIRECT, from a text spelling no name, or with no names", () => {
    assert.deepEqual(reads('"Gone"&A1'), []);
    assert.deepEqual(reads('INDIRECT("Gone2")'), []);
    assert.deepEqual(reads("INDIRECT(Gone)"), []);
    assert.deepEqual(reads('INDIRECT"Gone"'), []);
    assert.deepEqual(reads(""), []);
    assert.deepEqual(indirectNameReads(formulaTokens('INDIRECT("Gone")'), new Set()), []);
  });

  it("makes importedFormula keep the saved value of a cell handing INDIRECT a name not kept", () => {
    assert.deepEqual(importedFormula('INDIRECT("Gone")*2', NAMES), { blocker: "name", names: ["Gone"] });
    assert.deepEqual(importedFormula('_xlws.INDIRECT("Gone")*2', NAMES), { blocker: "name", names: ["Gone"] });
    assert.deepEqual(importedFormula('INDIRECT("A1")*2', NAMES), { formula: '=INDIRECT("A1")*2' });
  });

  it(`reads a text exactly when INDIRECT is called and it spells a name (INDIRECT_NAMES_SEED=${SEED})`, () => {
    console.log(`INDIRECT_NAMES_SEED=${SEED}`);
    const random = seededRandom(SEED);
    Array.from({ length: TRIALS }).forEach(() => {
      const text = pick(random, ["Gone", "rate", "Other", "Model!Gone", "A1", ""]);
      const call = pick(random, ["INDIRECT", "LEN", "_xlfn.INDIRECT", "_xlws.INDIRECT"]);
      const formula = `${call}("${text}")`;
      const spelled = NAMES.has(text.split("!").at(-1)?.toUpperCase() ?? "");
      const expected = call.endsWith("INDIRECT") && spelled;
      assert.equal(reads(formula).length === 1, expected, formula);
    });
  });
});
