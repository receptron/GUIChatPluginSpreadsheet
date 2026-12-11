// The built engine entry loads no package at all, so no Vue, no gui-chat-protocol and no `node:` module; the
// custom-functions entry loads QuickJS and nothing else. Run after `yarn build`: `yarn test:dist`.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { packagesLoadedFrom, type ReadBuiltFile } from "./bundleImports.ts";

const DIST = fileURLToPath(new URL("../../dist/", import.meta.url))
  .split("\\")
  .join("/");
const readBuilt: ReadBuiltFile = (path) => readFileSync(path, "utf8");
const QUICKJS = ["@jitl/quickjs-singlefile-mjs-release-sync", "quickjs-emscripten-core"];

describe("the built engine entries", () => {
  for (const format of ["js", "cjs"]) {
    it(`engineApi.${format} loads no package`, () => {
      assert.deepEqual(packagesLoadedFrom(`${DIST}engineApi.${format}`, readBuilt), []);
    });

    it(`engineCustomFunctions.${format} loads QuickJS and nothing else`, () => {
      assert.deepEqual(packagesLoadedFrom(`${DIST}engineCustomFunctions.${format}`, readBuilt), QUICKJS);
    });

    it(`core.${format} is seen loading gui-chat-protocol, so a package a chunk imports is not missed`, () => {
      assert.ok(packagesLoadedFrom(`${DIST}core.${format}`, readBuilt).includes("gui-chat-protocol"));
    });
  }
});

describe("packagesLoadedFrom", () => {
  const files: Readonly<Record<string, string>> = {
    "/d/entry.js": 'import { a } from "./a.js";\nexport { a };',
    "/d/a.js": 'import "./b.js";\nconst lazy = () => import(`lazy-package`);\nexport const a = require("cjs-package");',
    "/d/b.js": 'import "./a.js";\nimport { x } from "../up.js";\nimport "static-package";',
    "/up.js": "export const x = 1;",
  };
  const read: ReadBuiltFile = (path) => {
    const source = files[path];
    if (source === undefined) throw new Error(`no such built file: ${path}`);
    return source;
  };

  it("follows relative imports through a cycle and a parent directory, and collects every kind of package import", () => {
    assert.deepEqual(packagesLoadedFrom("/d/entry.js", read), ["cjs-package", "lazy-package", "static-package"]);
  });

  it("answers none for a file that imports nothing, and names a missing file", () => {
    assert.deepEqual(packagesLoadedFrom("/up.js", read), []);
    assert.throws(() => packagesLoadedFrom("/d/absent.js", read), /no such built file: \/d\/absent\.js/);
  });
});
