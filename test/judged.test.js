"use strict";

// What build() tells of the words of a call before anything runs, as a service that judges
// calls with it hears it before a job begins: the same words as the run's own.

const assert = require("node:assert/strict");
const test = require("node:test");
const { spawnSync } = require("node:child_process");
const { CLI } = require("./helpers");
const { readObject, build } = require("../skills/easypresskit/scripts/easypresskit");

const PRESS = `# Lanternfish One

A bicycle light that switches itself on at dusk and is charged by the wheel.

## Press contact

Marit de Wolde, press@lanternfish.example

## Facts

- Price: 89 euros
`;
const refused = (params) => {
  try {
    build(readObject(params));
    return "";
  } catch (err) {
    return err.message;
  }
};
const LONG_PAST = { press: PRESS, embargo: "2020-03-03 08:00 Europe/Istanbul" };
const AHEAD = "2099-03-03 08:00 Europe/Istanbul";
const CASES = [
  [{ press: "# Zyx\n\nQwv.\n\n## Facts\n\n- Price: 9\n" }, 'The language of press.md cannot be told for sure. Add "lang", such as "en" or "de".'],
  [LONG_PAST, /^embargo: 3 March 2020, 08:00 in Istanbul was [\d,]+ days ago\. Write the right year, or leave "embargo" out if there is none$/],
  [{ press: PRESS, embargo: "2099-03-29 02:30 Europe/Berlin" },
    "embargo: 02:30 does not exist on 29 March 2099 in Berlin, as the clock is put forward over it; write an hour before or after"],
  [{ press: PRESS, embargo: "2099-03-29 02:30 Europe/Lindental" },
    'embargo: no zone is called "Europe/Lindental"; names are as Europe/Berlin, America/New_York or Asia/Tokyo'],
  [{ press: PRESS, release: "For immediate release\n\n# The light is here\n\nIt is sold from today.", embargo: AHEAD },
    'release.md line 1: The release says "For immediate release" and this call has an embargo until 3 March 2099, 08:00 in Istanbul: ' +
      'take that line out, or leave "embargo" out if it may go out now'],
];

test("words that a run is sure to refuse are refused by build(), each in the words of the run", () => {
  for (const [params, expected] of CASES) {
    const said = refused(params);
    if (typeof expected === "string") assert.equal(said, expected);
    else assert.match(said, expected);
  }
  assert.equal(refused({ ...CASES[0][0], lang: "en" }), "");
  // An hour that was lifted holds nothing back.
  assert.equal(refused({ press: PRESS, embargo: "lifted", release: CASES.at(-1)[0].release }), "");
  assert.equal(refused({ press: PRESS, embargo: AHEAD, release: "# The light is here\n\nIt is sold from today." }), "");
});

test("what only the run can know is left to it: an earlier kit made under the same hour, and words in a file", () => {
  assert.equal(refused({ ...LONG_PAST, before: "easypresskit-lanternfish-one" }), "");
  assert.equal(refused({ press: "press.md", release: "release.md", embargo: AHEAD }), "");
});

test("build() opens nothing while it judges words, an hour and a release", () => {
  // The purity test stops every reading of the clock, which an embargo needs: here the ways to a
  // file, a module, the network and another program are taken away alone.
  const code = `
    const { readObject, build } = require(${JSON.stringify(CLI)});
    const { writeSync } = require("fs");
    const said = [];
    const no = (name) => () => { throw new Error("it went to " + name); };
    const ways = ["fs", "net", "dns", "child_process"].map((name) => [name, require(name)]);
    for (const [name, module] of ways) {
      for (const key of Object.keys(module)) if (typeof module[key] === "function") module[key] = no(name + "." + key);
    }
    process.getBuiltinModule("module")._load = no("a module");
    for (const params of JSON.parse(process.argv[1])) {
      try { build(readObject(params)); said.push("taken"); } catch (err) { said.push(err.message); }
    }
    writeSync(1, said.join("\\n"));
    process.exit(0);`;
  const all = [...CASES.map(([params]) => params), { press: PRESS, embargo: AHEAD }, { press: PRESS, embargo: "lifted" }];
  const run = spawnSync(process.execPath, ["-e", code, JSON.stringify(all)], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.stdout.split("\n"), all.map((params) => refused(params) || "taken"));
});
