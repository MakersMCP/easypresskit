"use strict";

// The earlier kits that lie beside the folder a run writes. A run is told of an earlier kit
// by "before" and by the folder it replaces, and whoever starts it can leave both out, as a
// program does that gives every run a folder of its own. So the folders beside it are looked
// at, once a run, and all that has to know of an earlier kit goes by this one look: the guard
// of an embargo (embargo.js) and the kits that are out without the hour (report.js).
//
// A kit is one of the same thing by the name press.md has, whatever its folder is called. "Lumen"
// and "Lumen+" are two things: a kit whose name is the same only without its signs and accents is
// one of nearly this name, which is told of and refuses nothing. Of each folder presskit.json
// alone is opened, by the reader that follows no link and takes no other kind of file (earlier.js).
// What cannot be read stops nothing.

const fs = require("node:fs");
const path = require("node:path");
const { KINDS, readRecord } = require("./earlier");
const { grouped, oneLine } = require("./text");
const { fold } = require("./words");

// So many folders with a presskit.json are looked into, those a run named by itself first and then
// by their names: a folder of a person's work can hold thousands. Of the others nothing is asked
// but whether they have one.
const MOST = 200;
const isOurs = (name) => name.startsWith("easypresskit");
const inTurn = (a, b) => Number(isOurs(b)) - Number(isOurs(a)) || (a < b ? -1 : 1);

// A name as two are held against each other: "Lanternfish One" and "LANTERNFISH-ONE" are one
// thing, and so are "Işık" and "IŞIK", whose small letters differ by language alone. Every other
// sign counts, as it does in "C#" and "C++", "Lamp 1.5" and "Lamp 15".
const nameOf = (name) =>
  oneLine(name)
    .replace(/[\u2018-\u201b\u2032\u00b4\u02bc`]/g, "'")
    .replace(/[\u201c-\u201f\u2033\u00ab\u00bb]/g, '"')
    .normalize("NFKC")
    .toUpperCase()
    .toLowerCase()
    .replace(/i\u0307/g, "i")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/(?<=[\p{L}\p{N}])-(?=[\p{L}\p{N}])/gu, " ");
// The same without signs, accents and the marks of kana.
const nearOf = (name) => fold(name).replace(/[^\p{L}\p{N}]+/gu, "") || fold(name);
// A record can be anybody's, and no name of a kit is longer.
const NAME_MOST = 500;

// One folder by whatever way it is named.
function wholeOf(at) {
  try {
    return fs.realpathSync(at);
  } catch {
    return path.resolve(at);
  }
}

// The folders in one, no link among them, or none where it cannot be listed.
function foldersIn(parent) {
  try {
    return fs.readdirSync(parent, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => name);
  } catch {
    return [];
  }
}

function hasRecord(folder) {
  try {
    return Boolean(fs.lstatSync(path.join(folder, KINDS.kit.record), { throwIfNoEntry: false }));
  } catch {
    return false;
  }
}

// The kits of `name` beside the folder `given`: { kits, all }, `all` being how many folders there
// have a presskit.json, of which MOST are looked into. A kit is { given, record, isBeside,
// isNear }, named by the way `given` was, `isNear` where its name is only nearly this one. `but`
// are folders the run knows already.
function kitsBeside(given, name, but = []) {
  const parent = path.dirname(path.resolve(given));
  const known = new Set([given, ...but].map(wholeOf));
  const isOther = (each) => hasRecord(path.join(parent, each)) && !known.has(wholeOf(path.join(parent, each)));
  const all = foldersIn(parent).filter(isOther).sort(inTurn);
  const kits = all.slice(0, MOST).flatMap((each) => {
    const record = readRecord(path.join(parent, each), KINDS.kit);
    if (!record || typeof record.name !== "string" || record.name.length > NAME_MOST) return [];
    if (nearOf(record.name) !== nearOf(name)) return [];
    // Not by path.dirname(given), which is "." for "." too.
    return [{ given: path.join(given, "..", each), record, isBeside: true, isNear: nameOf(record.name) !== nameOf(name) }];
  });
  return { kits, all: all.length };
}

// What is to be said where not all of them were looked into, or "".
const leftOut = ({ all }) =>
  all > MOST
    ? `Only ${MOST} of the ${grouped(all)} press kits in the folders beside this one were looked at for an earlier one of this name. ` +
      "Another of them can still be under embargo, or be online without the hour."
    : "";

module.exports = { kitsBeside, leftOut, MOST };
