"use strict";

// A fault of the kit's own, put into one file on its way to the disk: what looks at the
// finished files finds each, the run ends with 1, says it is not the user's, and keeps nothing.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawn } = require("node:child_process");
const { CLI, WITHOUT_CHROME } = require("./helpers");
const { smallKit } = require("./whole");

const LOAD = path.join(__dirname, "fixtures", "own-fault.js");
const HOURS = { embargo: "2099-03-03 08:00 Europe/Amsterdam" };
// [the fault, what the run says of it, and what the call has beside the words]
const FAULTS = [
  ["word", /index\.html: it lacks the words "Price"/],
  ["link", /index\.html: it leads to #figures, which is not there/],
  ["stranger", /nothing leads to lost\.txt/],
  ["camera", /press\/pictures\/lanternfish-one-on-a-handlebar-at-dusk\.jpg holds /],
  ["computer", /press\/press\.css holds the address of a file on a computer/],
  ["sheet", /lanternfish-one-fact-sheet\.pdf: it cannot be read back/],
  ["program", /lanternfish-one-fact-sheet\.pdf: it tells of the program that made it/],
  ["day", /embargoed\/lost\.txt has no day in its name/, HOURS],
  ["zip", /The ZIP cannot be read back: .+ does not have its sum/],
];

function run(at, fault, more) {
  const input = JSON.stringify({ press: "press.md", out: `kit-${fault}`, "as-of": "2027-02-01", ...more });
  const env = { ...process.env, OWN_FAULT: fault };
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--require", LOAD, CLI, "--params", "-"], { cwd: at, env });
    let err = "";
    child.stderr.on("data", (piece) => (err += piece));
    child.stdin.end(input);
    child.on("close", (code) => resolve({ code, err }));
  });
}

const LONG = "Donaudampfschifffahrtselektrizitätenhauptbetriebswerk";
const chrome = { skip: WITHOUT_CHROME, timeout: 60_000, concurrency: 4 };
test("a fault of the kit's own is found in the finished files, and nothing is kept", chrome, async (t) => {
  const at = smallKit("own-faults");
  // A folder that was there stays, empty as it was.
  fs.mkdirSync(path.join(at, "kit-word"));
  await Promise.all(FAULTS.map(([fault, said, more]) =>
    t.test(fault, async () => {
      const { code, err } = await run(at, fault, more);
      assert.equal(code, 1, err);
      assert.match(err, said);
      if (fault !== "zip") assert.match(err, /The kit found a fault of its own in what it made, and nothing was kept/);
      assert.doesNotMatch(err, /\n {4}at /);
      const kit = path.join(at, `kit-${fault}`);
      assert.deepEqual(fs.existsSync(kit) ? fs.readdirSync(kit) : null, fault === "word" ? [] : null);
    })));
});

test("a long word that leaves the page all the same is refused with the line of press.md it stands in", chrome, async () => {
  const at = smallKit("own-faults-wide");
  const press = path.join(at, "press.md");
  fs.appendFileSync(press, `\n## People\n\n### Ada Lind, engineer\n\nShe made the ${LONG}.\n`);
  const { code, err } = await run(at, "wide");
  assert.equal(code, 2, err);
  const line = fs.readFileSync(press, "utf8").split("\n").findIndex((one) => one.includes(LONG)) + 1;
  assert.ok(err.includes(`- press.md line ${line}: a word of 54 letters in the words on Ada Lind leaves the page; write it with a space in it\n`), err);
  assert.doesNotMatch(err, /a fault of its own/);
  assert.equal(fs.existsSync(path.join(at, "kit-wide")), false);
});
