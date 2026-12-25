"use strict";

// Whole runs of the kit in the real Chrome, each a process of its own as a person starts one:
// a folder of material by its name, the kit made of it, and what lies in the folder after.
//
//   material(name, files)     a folder with these files, { "press.md": text, "a.jpg": bytes }
//   make(at, params, env)     { code, out, err, kit }, `kit` being the path of its folder
//   well(run)                 the run, which ended with 0
//   lineWith(text, words)     the lines of an answer that have these words
//   everyFile(kit)            { "press/index.html": bytes }, presskit.json among them
//   unzipped(bytes)           the same of a ZIP
//   PHOTO, TALL, LOGO         a wide photo, an upright one and a drawing, all made up

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { dir, CLI, LIB } = require("./helpers");
const { readZip } = require(path.join(LIB, "zip"));
const { jpegPart } = require("./made-pictures");

const fixture = (name) => fs.readFileSync(path.join(__dirname, "fixtures", name));
const PHOTO = fixture("photo-wide.jpg");
const TALL = fixture("photo-tall.jpg");
const LOGO = fixture("firms/lanternfish/logo.svg");
// The same picture as another file: with a remark, which the kit takes out.
const another = (bytes, words) => Buffer.concat([bytes.subarray(0, 2), jpegPart(0xfe, Buffer.from(words)), bytes.subarray(2)]);

const SMALL = `# Lanternfish One

A bicycle light that switches itself on at dusk and is charged by the wheel.

## Press contact

Marit de Wolde, founder, press@lanternfish.example, +31 30 123 45 67

## Facts

- Price: 89 euros
- Weight: 92 grams

## Pictures

![Lanternfish One on a handlebar at dusk](handlebar.jpg "Photo: Joost Hak")

## Logos

![Logo](logo.svg)
`;

function material(name, files) {
  const at = path.join(dir, name);
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(at, file)), { recursive: true });
    fs.writeFileSync(path.join(at, file), content);
  }
  return at;
}
const smallKit = (name, words = SMALL) => material(name, { "press.md": words, "handlebar.jpg": PHOTO, "logo.svg": LOGO });

// `load` is a file read before the kit, which puts a fault into it or gives it another clock. Such a
// run has a temporary folder of its own: by a clock of a later day the profiles of the browsers that
// run beside it are old, and it took away one whose browser was just starting.
function make(at, params = {}, { env = {}, load = "" } = {}) {
  const argv = [...(load ? ["--require", load] : []), CLI, "--params", "-"];
  const temp = load ? { TMPDIR: fs.mkdtempSync(path.join(dir, "temp-")) } : {};
  const input = JSON.stringify({ press: "press.md", out: "kit", "as-of": "2027-02-01", ...params });
  const run = spawnSync(process.execPath, argv, { cwd: at, encoding: "utf8", input, timeout: 120_000, env: { ...process.env, ...temp, ...env } });
  return { code: run.status, signal: run.signal, out: run.stdout, err: run.stderr, kit: path.resolve(at, params.out || "kit") };
}

// A run that has to go well, and the lines of an answer that have these words, without the space before.
const well = (run) => {
  assert.equal(run.code, 0, run.err);
  return run;
};
const lineWith = (text, words) => text.split("\n").filter((line) => line.includes(words)).map((line) => line.trim());

function everyFile(kit) {
  const names = fs.existsSync(kit) ? fs.readdirSync(kit, { recursive: true }).map((name) => String(name).replace(/\\/g, "/")).sort() : [];
  const files = names.filter((name) => fs.statSync(path.join(kit, name)).isFile());
  return Object.fromEntries(files.map((name) => [name, fs.readFileSync(path.join(kit, name))]));
}
const unzipped = (zip) =>
  Object.fromEntries(readZip({ size: zip.length, read: (from, to) => zip.subarray(from, to) })
    .map(({ name, from, size }) => [name, zip.subarray(from, from + size)]));

module.exports = { PHOTO, TALL, LOGO, SMALL, another, material, smallKit, make, well, lineWith, everyFile, unzipped };
