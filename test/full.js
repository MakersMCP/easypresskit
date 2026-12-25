"use strict";

// A disk that is full at each write of a run in turn: the run says so in words, leaves with 1
// and nothing of it stays, not in the folder it was given and not beside it. Two test files
// take every other write each, as each write is a run of its own.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { dir, CLI } = require("./helpers");
const { smallKit } = require("./whole");

const LOAD = path.join(__dirname, "fixtures", "full-disk.js");
const AT_ONCE = 4;

// One run whose write number `full` finds no room: { code, err, writes }.
function run(at, full) {
  const log = path.join(dir, `full-${full}.log`);
  const args = ["--require", LOAD, CLI, "press.md", "--out", `kit-${full}`, "--as-of", "2027-02-01"];
  return new Promise((resolve) => {
    const env = { ...process.env, DISK_FULL: String(full), DISK_FULL_LOG: log };
    const child = spawn(process.execPath, args, { cwd: at, env });
    let err = "";
    child.stderr.on("data", (piece) => (err += piece));
    child.on("close", (code) => resolve({ code, err, writes: Number(fs.readFileSync(log, "utf8")) }));
  });
}

// Every second write of a run, from number `first` on. Gives how many writes a run has.
async function fullAtEachWrite(first) {
  const at = smallKit("full-disk");
  const whole = await run(at, 1e9);
  assert.equal(whole.code, 0, whole.err);
  // The report, the record, the page, three pictures of each file, the PDFs and the ZIP.
  assert.ok(whole.writes > 20, String(whole.writes));
  fs.rmSync(path.join(at, "kit-1000000000"), { recursive: true });
  const before = fs.readdirSync(at).sort();
  let next = first;
  const line = async () => {
    while (next <= whole.writes) {
      const full = next;
      next += 2;
      const { code, err } = await run(at, full);
      assert.equal(code, 1, `write ${full}: ${err}`);
      assert.match(err, /No space is left on the disk|no space is left on the disk/, `write ${full}`);
      assert.equal(fs.existsSync(path.join(at, `kit-${full}`)), false, `write ${full}`);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, line));
  assert.deepEqual(fs.readdirSync(at).sort(), before);
  return whole.writes;
}

module.exports = { fullAtEachWrite };
