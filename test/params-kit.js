"use strict";

// What the tests of the parameters share (params.test.js, params-text.test.js):
// a run made with them, and the ends of the kit's sentences about their file.

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { dir, CLI } = require("./helpers");
const { cut } = require("../skills/easypresskit/scripts/lib/params");

const escapedRe = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const first = (text) => String(text).split("\n")[0];
const write = (name, value) => {
  const file = path.join(dir, name);
  fs.writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
  return file;
};
const kit = (argv, options = {}) =>
  spawnSync(process.execPath, [CLI, ...argv], { cwd: dir, encoding: "utf8", timeout: 300000, ...options });
const runParams = (params, options = {}) =>
  kit(["--params", "-"], { ...options, input: typeof params === "string" ? params : JSON.stringify(params) });
// A file of parameters as the kit's words name it: its path cut after 100
// characters, as lib/params.js cuts it, which a long TMPDIR makes a test's
// paths reach.
const asNamed = (file) => cut(file);
// What a refusal of a --params-once run says at its end of the file: left
// where the kit refused its parameters, removed where it took them.
const leftAs = (file) => `, and ${asNamed(file)} was left as it was`;
const removedAs = (file) => `, and ${asNamed(file)} was removed`;
const HOW =
  'give the parameters as one JSON object, like {"press": "press.md", "brand": "easybrandkit-acme"} or ' +
  '{"check": "https://example.com/press"}';
// What a refusal of a member the kit does not know says after its name.
const KNOWN =
  "; the parameters are press, release, embargo, brand, fonts, files, page, lang, labels, paper, as-of, before, check, out, page-zip, json";
// A press.md no run finds, so a run given it ends before any work, with exit code 2,
// and how it says so; `more` is what follows of a --params-once file.
const NO_PRESS = "no-press.md";
const notThere = (more = "", file = NO_PRESS) => `${reading(file)}easypresskit: ${noFile(file)}${more}\n`;
// The line before it, as the words are read while the run already works.
const reading = (file = NO_PRESS) => `Reading ${path.basename(file)}...\n`;
const noFile = (file) =>
  `There is no file "${cut(file)}". Write it first: "# " and the name, one sentence, then the parts, each under "## "`;

module.exports = { escapedRe, first, write, kit, runParams, asNamed, leftAs, removedAs, HOW, KNOWN, NO_PRESS, notThere, noFile, reading };
