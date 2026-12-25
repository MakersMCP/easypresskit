"use strict";

// The jobs that run the tests and publish the kit (.github/workflows), read as text,
// as Node comes with no YAML parser, and the version and the names every manifest of
// the kit has.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const flow = (name) => fs.readFileSync(path.join(root, ".github", "workflows", name), "utf8");
// The jobs of both workflows, each with its lines, comments left out.
const jobs = {};
for (const name of ["test.yml", "publish.yml"]) {
  const lines = flow(name)
    .split("\njobs:\n")[1]
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
  for (const job of lines.split(/^ {2}(?=[\w-]+:$)/m).slice(1)) jobs[`${name} ${/^[\w-]+/.exec(job)[0]}`] = job;
}

test(
  "each job ends after a time of its own, where GitHub lets one that hangs go on for six hours; a push to " +
    "a branch runs the tests, and a release's tag has publish.yml alone run them",
  () => {
    const limits = Object.fromEntries(
      Object.entries(jobs).map(([name, job]) => [name, Number(/^ {4}timeout-minutes: (\d+)$/m.exec(job)?.[1])]),
    );
    assert.deepEqual(limits, { "test.yml test": 30, "test.yml no-chrome": 30, "publish.yml test": 30, "publish.yml publish": 15 });
    assert.match(flow("test.yml"), /^on:\n {2}push:\n {4}branches: \["\*\*"\]\n {2}pull_request:\n\njobs:$/m);
  },
);

// A job that said so where a browser is there would skip the tests that start it, and
// pass.
test("only test.yml's no-chrome, a container with no browser, tells the tests that it runs without one", () => {
  assert.deepEqual(
    Object.keys(jobs).filter((name) => jobs[name].includes("EASYPRESSKIT_TESTS_WITHOUT_CHROME")),
    ["test.yml no-chrome"],
  );
  const job = jobs["test.yml no-chrome"];
  assert.match(job, /^ {4}container: ubuntu:22\.04$/m);
  assert.match(job, /^ {6}EASYPRESSKIT_TESTS_WITHOUT_CHROME: \S/m);
  assert.match(job, /^ {6}- run: npm test$/m);
});

test("the version the kit prints is package.json's and every manifest's, and each has the kit's name and one description", () => {
  const json = (name) => JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));
  const { name, version, description, main, bin, dependencies } = json("package.json");
  assert.equal(name, "easypresskit");
  assert.equal(require("../skills/easypresskit/scripts/lib/version"), version);
  assert.deepEqual([json("package-lock.json").version, json("package-lock.json").packages[""].version], [version, version]);
  const market = json(".claude-plugin/marketplace.json");
  for (const each of [
    json("plugin.json"),
    json("gemini-extension.json"),
    json(".claude-plugin/plugin.json"),
    json(".codex-plugin/plugin.json"),
    market.plugins[0],
  ])
    assert.deepEqual([each.name, each.version, each.description], [name, version, description]);
  assert.equal(market.name, name);
  // What makersmcp loads and what npm installs is one file, and it needs no other package.
  assert.equal(main, bin.easypresskit);
  assert.equal(fs.existsSync(path.join(root, main)), true);
  assert.equal(dependencies, undefined);
});

test("no file of the kit names another kit's options or programs, and no comment or text of it has an em dash or an en dash", () => {
  const scripts = path.join(root, "skills", "easypresskit", "scripts");
  const own = fs
    .readdirSync(scripts, { recursive: true })
    .map(String)
    .filter((name) => name.endsWith(".js"));
  assert.ok(own.length > 20);
  for (const name of own) {
    const text = fs.readFileSync(path.join(scripts, name), "utf8");
    assert.doesNotMatch(text, /[\u2013\u2014]/, name);
    // A message of the kit's own begins with its own name.
    assert.doesNotMatch(text, /`(?:easycaptionkit|easysfxkit|reframekit|musicfit|launch-film)[: ]/, name);
  }
});
