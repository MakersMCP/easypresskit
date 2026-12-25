"use strict";

// A stand-in for Chrome, a shell script, for the tests of how it is started and
// what goes once it ended, and what those tests look at.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { dir, LIB } = require("./helpers");

const CHROME_JS = path.join(LIB, "chrome.js");
const skip = process.platform === "win32" && "needs a shell script for Chrome";

// A text as one word of a shell script.
const sq = (text) => `'${String(text).replace(/'/g, "'\\''")}'`;

// A stand-in in a folder of its own, with a temporary folder beside it: it answers
// --version, as a run asks before any work; started to draw, it writes down its
// arguments and its environment, each ended by a NUL, copies what its profile holds,
// and exits 1.
function standIn(name) {
  const folder = path.join(dir, name);
  const tmp = path.join(folder, "tmp");
  fs.mkdirSync(tmp, { recursive: true });
  const chrome = path.join(folder, "chrome");
  const script = [
    "#!/bin/sh",
    "[ \"$1\" = --version ] && { echo 'Chromium 140.0.0.0, a stand-in'; exit 0; }",
    `printf '%s\\0' "$@" > ${sq(path.join(folder, "args"))}`,
    `env -0 > ${sq(path.join(folder, "env"))}`,
    `for a do case "$a" in --user-data-dir=*) cp -RP "\${a#--user-data-dir=}" ${sq(path.join(folder, "profile"))} ;; esac; done`,
    "exit 1",
    "",
  ];
  fs.writeFileSync(chrome, script.join("\n"), { mode: 0o755 });
  return { folder, chrome, tmp };
}

// Runs `work` with these variables of the environment, and puts back what was there:
// one that was not set stays so, as one set to undefined is the text "undefined".
async function within(variables, work) {
  const saved = Object.fromEntries(Object.keys(variables).map((key) => [key, process.env[key]]));
  Object.assign(process.env, variables);
  try {
    return await work();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

// Starts the stand-in as a run starts Chrome to draw, with its own folder as TMPDIR,
// and gives what it was started with. It exits, so the start fails as that of a
// Chrome that stopped before it answered, and the profile goes.
async function started(name) {
  const { launch } = require(CHROME_JS);
  const { folder, chrome, tmp } = standIn(name);
  await within({ TMPDIR: tmp, CHROME_PATH: chrome }, () => assert.rejects(launch({ width: 320, height: 240 }), { chrome: true, start: true, message: /^Chrome stopped \(exit 1\)/ }));
  assert.deepEqual(fs.readdirSync(tmp), [], "the profile stayed after the Chrome that stopped");
  const list = (file) => fs.readFileSync(path.join(folder, file), "utf8").split("\0").slice(0, -1);
  const env = new Map(list("env").map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
  return { args: list("args"), env, profile: path.join(folder, "profile"), tmp };
}

// What a folder holds, each by its path from there, no link followed.
function holds(folder, under = "") {
  return fs.readdirSync(path.join(folder, under), { withFileTypes: true })
    .flatMap((entry) => [path.join(under, entry.name), ...(entry.isDirectory() ? holds(folder, path.join(under, entry.name)) : [])])
    .sort();
}

module.exports = { CHROME_JS, skip, sq, standIn, within, started, holds };
