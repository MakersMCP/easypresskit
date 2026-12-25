"use strict";

// What stands in a folder a run is to write: nothing, an earlier kit or check of ours,
// or something of somebody's own. An earlier kit is known by its presskit.json, which
// names each of its files with size and SHA-256, so a kit is replaced only where
// nothing of the user's can be lost: a file it does not name, or one changed since, is
// theirs. An earlier check is known by its check.json, beside which CHECK.md and
// page.md lie alone.

const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { ofFile } = require("./given");
const { jsonShape } = require("./files");

// Each kind: its record, how a sentence names one that is there and a new one, and the names a run of it writes in
// the folder itself, by which what a killed run brought in is told.
const KINDS = {
  kit: {
    record: "presskit.json",
    an: "an earlier press kit",
    another: "a press kit",
    top: /^(?:press|embargoed|PRESSKIT\.md|presskit\.json|page\.jpg|prints\.jpg|press-page\.zip|[a-z0-9-]+\.(?:zip|pdf))$/,
  },
  check: { record: "check.json", an: "an earlier check", another: "a check", top: /^(?:CHECK\.md|check\.json|page\.md)$/ },
};
const FORMAT = 1;

// A kit has some hundred files, four folders deep.
const MOST_FILES = 2_000;
const DEEPEST = 5;
const RECORD_MOST = 2 * 1024 * 1024;

// The files macOS and Windows put into a folder somebody looked at, in small letters.
// No person put them there, so they stop no run and go when the kit is replaced.
const BY_COMPUTER = new Set([".ds_store", "thumbs.db", "desktop.ini"]);
const byComputer = (entry) => entry.isFile() && BY_COMPUTER.has(entry.name.toLowerCase());

// The presskit.json or check.json of a folder where it is one of ours, or null: any
// other file of that name is somebody's own. Its members are taken with Object.hasOwn
// alone by what reads them, as such a file can have any name in it.
function readRecord(dir, { record }) {
  const read = (fd, { size }) => {
    if (size > RECORD_MOST) return null;
    const bytes = Buffer.alloc(size);
    return bytes.toString("utf8", 0, fs.readSync(fd, bytes, 0, size, 0));
  };
  try {
    const text = ofFile(path.join(dir, record), read, { follow: false });
    if (text === null || jsonShape(text, { most: 50_000, deepest: 16 }).over) return null;
    const value = JSON.parse(text);
    return value && Object.hasOwn(value, "kit") && value.kit === "easypresskit" ? value : null;
  } catch {
    return null;
  }
}

// The files a record names that lie in the folder, as a Map of name to { bytes, sha256 },
// or null where one is not a plain name below it or has another form. Those of
// press-page.zip have `in` and lie in no folder.
const PLAIN = /^(?!\.)[^\\/\0]{1,255}(?:\/(?!\.)[^\\/\0]{1,255}){0,4}$/;
function filesOf(record) {
  if (record.format !== FORMAT || !Array.isArray(record.files) || record.files.length > MOST_FILES) return null;
  const files = new Map();
  for (const one of record.files) {
    if (!one || typeof one !== "object" || !PLAIN.test(one.name) || !Number.isInteger(one.bytes)) return null;
    if (!/^[0-9a-f]{64}$/.test(one.sha256)) return null;
    if (!Object.hasOwn(one, "in")) files.set(one.name, { bytes: one.bytes, sha256: one.sha256 });
  }
  return files;
}

// Everything below a folder, by names with "/" between them, no link followed: files,
// and the folders that hold nothing. What a computer put there is left out, but for the
// names in the folder itself, which `top` has all.
function walk(dir, skip) {
  const files = [];
  const top = [];
  let count = 0;
  const go = (at, before, depth) => {
    const entries = fs.readdirSync(at, { withFileTypes: true });
    let kept = 0;
    for (const entry of entries) {
      if (!before && entry.name === skip) continue;
      if (++count > MOST_FILES) throw Object.assign(new Error("it holds more files than a kit has"), { code: "EMANY" });
      const name = before + entry.name;
      if (!before) top.push(entry.name);
      if (byComputer(entry)) continue;
      kept++;
      if (entry.isDirectory() && depth < DEEPEST) go(path.join(at, entry.name), `${name}/`, depth + 1);
      else files.push({ name, plain: entry.isFile() });
    }
    if (!kept && before) files.push({ name: before, plain: false });
  };
  go(dir, "", 0);
  return { files: files.sort((a, b) => (a.name < b.name ? -1 : 1)), top };
}

// The SHA-256 of a file read in pieces, or "" where it is none to read.
function sumOf(file) {
  const read = (fd) => {
    const sum = createHash("sha256");
    const piece = Buffer.allocUnsafe(1 << 20);
    for (let n; (n = fs.readSync(fd, piece, 0, piece.length, null)); ) sum.update(piece.subarray(0, n));
    return sum.digest("hex");
  };
  try {
    return ofFile(file, read, { follow: false }) || "";
  } catch {
    return "";
  }
}

const sizeOf = (file) => {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  return stat && stat.isFile() ? stat.size : -1;
};

// What a folder holds for a run of `kind`, `skip` being the name of its hidden folder:
//
//   names     what stands in the folder itself, to be moved aside: [] for an empty one,
//             in which only a computer put something
//   record    the earlier run's presskit.json or check.json, or null
//   whole     whether every file the record names is there as it was written
//   foreign   the first name that is somebody's own, `other` the kind of ours it is of
//   changed   the first file changed by hand since
function contents(dir, kind, { skip = "" } = {}) {
  const { files, top } = walk(dir, skip);
  const nothing = { names: [], record: null, whole: false };
  if (!files.length) return nothing;
  const record = readRecord(dir, KINDS[kind]);
  if (!record) {
    const other = Object.keys(KINDS).find((each) => each !== kind && readRecord(dir, KINDS[each]));
    return { ...nothing, foreign: files[0].name, other };
  }
  if (kind === "check") {
    const foreign = files.find(({ name, plain }) => !plain || !KINDS.check.top.test(name));
    if (foreign) return { ...nothing, foreign: foreign.name };
    return { names: top, record, whole: files.length === 3 };
  }
  const known = filesOf(record);
  if (!known) return { ...nothing, foreign: KINDS.kit.record };
  // A folder of the kit's whose files somebody took away is empty and the kit's still.
  const isEmptied = (name) => name.endsWith("/") && [...known.keys()].some((file) => file.startsWith(name));
  const rest = files.filter(({ name }) => name !== KINDS.kit.record && !isEmptied(name));
  const foreign = rest.find(({ name, plain }) => !plain || !known.has(name));
  if (foreign) return { ...nothing, foreign: foreign.name };
  const changed = rest.find(({ name }) => {
    const { bytes, sha256 } = known.get(name);
    const file = path.join(dir, name);
    return sizeOf(file) !== bytes || sumOf(file) !== sha256;
  });
  if (changed) return { ...nothing, changed: changed.name };
  return { names: top, record, whole: rest.length === known.size };
}

module.exports = { KINDS, FORMAT, contents, byComputer, readRecord };
