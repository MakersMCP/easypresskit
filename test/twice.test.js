"use strict";

// The same call gives the same bytes: in two folders, in two time zones, in two languages of
// the computer and with the material written at two hours.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { WITHOUT_CHROME } = require("./helpers");
const { smallKit, make, everyFile } = require("./whole");

const chrome = { skip: WITHOUT_CHROME, timeout: 120_000 };
test("the same call gives the same bytes in another folder, time zone and language of the computer", chrome, () => {
  const made = [
    ["twice/one", { TZ: "Pacific/Auckland", LANG: "en_US.UTF-8", LC_ALL: "" }, 0],
    ["twice/two with a longer name", { TZ: "America/Los_Angeles", LANG: "de_DE.UTF-8", LC_ALL: "de_DE.UTF-8" }, 1_700_000_000],
  ].map(([name, env, hour]) => {
    const at = smallKit(name);
    if (hour) for (const file of fs.readdirSync(at)) fs.utimesSync(path.join(at, file), hour, hour);
    const run = make(at, {}, { env });
    assert.equal(run.code, 0, run.err);
    return { files: everyFile(run.kit), out: run.out };
  });
  const [one, two] = made.map(({ files }) => files);
  assert.deepEqual(Object.keys(two), Object.keys(one));
  for (const name of Object.keys(one)) assert.ok(one[name].equals(two[name]), `${name} is another`);
  assert.equal(made[1].out, made[0].out);
});
