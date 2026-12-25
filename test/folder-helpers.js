"use strict";

// What the tests of the folder share: folders with files in them, a kit as a run wrote
// it, and what a killed run leaves.

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { dir, LIB } = require("./helpers");
const folder = require(path.join(LIB, "folder"));
const { WORK_NAME } = require(path.join(LIB, "paths"));

// A run names its folder from the one it starts in.
process.chdir(dir);

const make = (name, files = {}) => {
  fs.mkdirSync(name, { recursive: true });
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(name, file)), { recursive: true });
    fs.writeFileSync(path.join(name, file), text);
  }
};
const all = (name) =>
  fs
    .readdirSync(name, { recursive: true })
    .map((each) => String(each).split(path.sep).join("/"))
    .sort();
// All files below a folder with what each holds, to tell that nothing changed.
const holds = (name) =>
  Object.fromEntries(
    all(name)
      .filter((each) => fs.statSync(path.join(name, each)).isFile())
      .map((each) => [each, fs.readFileSync(path.join(name, each), "utf8")]),
  );

// An error that is a refusal, or that is a failure, with exactly these words.
const refusal = (words) => (err) => {
  assert.equal(err.name, "Faults", err.stack);
  assert.equal(err.message, words);
  return true;
};
const failure = (words) => (err) => {
  assert.equal(err.name, "Error", err.stack);
  if (words instanceof RegExp) assert.match(err.message, words);
  else assert.equal(err.message, words);
  return true;
};

const sum = (text) => crypto.createHash("sha256").update(text).digest("hex");
const KIT = { "press/index.html": "a page", "press/pictures/a.jpg": "a picture", "press/logos/a.svg": "a logo", "PRESSKIT.md": "# A kit" };
// The files a run writes through folder.js, presskit.json last, as lib/make.js does.
function writeKit(run, files = KIT) {
  for (const [name, text] of Object.entries(files)) run.write(name, text);
  const listed = run.files().map(({ file, ...rest }) => ({ name: file, ...rest }));
  run.write("presskit.json", JSON.stringify({ kit: "easypresskit", format: 1, name: "Lanternfish One", files: listed }));
}
// A kit in the folder `name`, made by a run of the kit's own.
function kitIn(name, files, options) {
  const run = folder.begin(folder.choose(name, options));
  writeKit(run, files);
  folder.finish(run);
}
function checkIn(name) {
  const run = folder.begin(folder.choose(name, { kind: "check" }));
  for (const [file, text] of [
    ["CHECK.md", "# A check"],
    ["page.md", "words"],
    ["check.json", '{"kit": "easypresskit"}'],
  ])
    run.write(file, text);
  folder.finish(run);
}

// What a killed run leaves: its hidden folder with some of its files and its mark.
const DEAD = 2 ** 22 + 1; // a number no process has
const left = (name, { owner = { pid: DEAD, host: os.hostname(), started: "2027-03-03T10:00:00.000Z" }, web = "press" } = {}) => {
  make(path.join(name, WORK_NAME), { [`new/${web}/pictures/a.jpg`]: "half", "new/PRESSKIT.md": "half", "aside/b.jpg": "half" });
  fs.writeFileSync(path.join(name, WORK_NAME, "owner.json"), typeof owner === "string" ? owner : JSON.stringify(owner));
};
// So that one made just now counts, whatever this computer's clock says.
const recently = (hours = 0) => new Date(Date.now() - hours * 3600 * 1000).toISOString();

module.exports = { folder, WORK_NAME, make, all, holds, refusal, failure, sum, KIT, writeKit, kitIn, checkIn, left, recently, DEAD };
