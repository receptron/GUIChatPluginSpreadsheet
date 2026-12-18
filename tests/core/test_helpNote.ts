import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SYSTEM_PROMPT, TOOL_DEFINITION } from "../../src/core/definition.ts";
import { allGuidance, topicGuidance } from "../../src/core/guidanceTopics.ts";
import { HELP_NAMES, helpText } from "../../src/core/helpNote.ts";
import { isRegisteredFunction } from "../../src/core/functionList.ts";
import { pluginCore } from "../../src/core/plugin.ts";
import type { SpreadsheetArgs } from "../../src/core/types.ts";

const TOPICS = allGuidance().map(([name]) => name);

// A host sends the system prompt on every turn. Guidance on one kind of work belongs in a topic.
const SYSTEM_PROMPT_MAX_CHARACTERS = 5000;

const sheets = [{ name: "S", data: [[{ v: 1 }, { v: "=A1+1" }]] }];

describe("helpText", () => {
  it("gives a topic's guidance, in any case, and what a function does", () => {
    const text = helpText(["Time-Series", "xlookup"]);
    assert.ok(text.includes(topicGuidance("time-series") ?? "missing"));
    assert.match(text, /XLOOKUP \(Lookup & Reference, 3 to 6 arguments\): /);
  });

  it("answers every topic", () => {
    TOPICS.forEach((name) => assert.equal(helpText([name]), `[${name}] ${topicGuidance(name)}`));
  });

  it("says which names it does not know, and lists the topics", () => {
    const text = helpText(["NOSUCH"]);
    assert.match(text, /No topic or function is named "NOSUCH"/);
    TOPICS.forEach((name) => assert.ok(text.includes(name)));
  });

  it("is empty when nothing was asked for, and says the shape for what it cannot read", () => {
    assert.equal(helpText(undefined), "");
    assert.equal(helpText(null), "");
    [[], [""], [5], {}, 5, true].forEach((raw) => assert.match(helpText(raw), /help takes a list of topics or function names/));
  });

  it("reads one name given without a list, gives a repeated name once, and counts those past the limit", () => {
    assert.equal(helpText("SUM"), helpText(["SUM"]));
    assert.equal(helpText(["SUM", " SUM "]), helpText(["SUM"]));
    const names = ["SUM", ...TOPICS].slice(0, HELP_NAMES + 2);
    const text = helpText(names);
    assert.match(text, /2 more not answered/);
    names.slice(HELP_NAMES).forEach((name) => assert.ok(!text.includes(`[${name}]`)));
  });

  it("gives a name written in several cases once, so it takes one of the places", () => {
    assert.equal(helpText(["pandas", "Pandas", "PANDAS"]), helpText(["pandas"]));
    const cases = ["sum", "Sum", "SUm", "SUM", "sUm", "suM", "sUM", "SuM"];
    assert.equal(helpText([...cases, "AVERAGE"]), helpText(["SUM", "AVERAGE"]));
  });

  it("cuts a long name it does not know", () => {
    assert.ok(helpText(["x".repeat(99999)]).length < 2000);
  });

  it("does not read a name every object has as a topic", () => {
    ["constructor", "__proto__", "toString"].forEach((name) => assert.match(helpText([name]), /No topic or function/));
  });
});

describe("a call with help", () => {
  const call = (args: SpreadsheetArgs) => pluginCore.execute({}, args);

  it("alone gives the guidance and no data, so no card is drawn", async () => {
    const reply = await call({ title: "Help", help: ["pandas"] });
    assert.equal(reply.message, helpText(["pandas"]));
    assert.equal(reply.data, undefined);
  });

  it("with sheets makes the workbook and adds the guidance to the reply", async () => {
    const reply = await call({ title: "T", sheets, help: ["SUM"] });
    assert.deepEqual(reply.data, { sheets });
    assert.ok(reply.message?.endsWith(helpText(["SUM"])));
  });

  it("leaves a call without help as it was: no sheets is an error, and the reply has no guidance", async () => {
    await assert.rejects(call({ title: "T" }), /At least one sheet is required/);
    await assert.rejects(pluginCore.execute({}, JSON.parse('{"title":"T","help":null}')), /At least one sheet is required/);
    assert.equal((await call({ title: "T", sheets })).message, "Created spreadsheet: T");
  });
});

describe("the system prompt", () => {
  it("names only registered functions in its list of topics", () => {
    const names = SYSTEM_PROMPT.split("Topics: ")[1]?.match(/\b[A-Z][A-Z0-9.]+[A-Z0-9]\b/g) ?? [];
    assert.ok(names.length > TOPICS.length);
    assert.deepEqual(
      names.filter((name) => !isRegisteredFunction(name) && !["CSV", "JSON"].includes(name)),
      [],
    );
  });

  it("names every topic, as the help argument does, and stays short", () => {
    const { description } = TOOL_DEFINITION.parameters?.properties["help"] ?? {};
    TOPICS.forEach((name) => {
      assert.ok(SYSTEM_PROMPT.includes(`${name} (`));
      assert.ok(description?.includes(name));
    });
    assert.ok(SYSTEM_PROMPT.length <= SYSTEM_PROMPT_MAX_CHARACTERS, `${SYSTEM_PROMPT.length} characters`);
  });
});
