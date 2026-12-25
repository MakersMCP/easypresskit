"use strict";

// The names of the files in a ZIP, of which only the two ends are at hand: the first 64 KB
// and the last. Out of the list at its end where that is whole, else file by file from its
// start. Nothing is unpacked, and the names are data: somebody else wrote them.
//
// A program that packs as it sends does not know a file's size when it writes its head,
// and says so by a sign there. What follows such a file can be anything, the inside of a
// DOCX that is a ZIP itself, so the names end with it and no mark is ever looked for.

const { oneLine, short } = require("./text");

const ENTRY = 0x04034b50;
const LISTED = 0x02014b50;
const END = 0x06054b50;
const END_64 = 0x06064b50;
const WHERE_64 = 0x07064b50;

// The most names that are kept, and the letters of one.
const NAMES_MOST = 500;
const LETTERS_MOST = 160;
const SIZE_LATER = 8;

const nameAt = (bytes, from, to) => short(oneLine(bytes.toString("utf8", from, to)), LETTERS_MOST);
const isFolder = (bytes, end) => bytes[end - 1] === 47 || bytes[end - 1] === 92;

// The end record: { at, count, size } in `tail`, or null. It is the last thing in a file but
// for a remark of the length it names, which can hold the same mark.
function endRecord(tail) {
  for (let at = tail.length - 22; at >= 0; at--) {
    if (tail.readUInt32LE(at) !== END || at + 22 + tail.readUInt16LE(at + 20) !== tail.length) continue;
    const found = { at, count: tail.readUInt16LE(at + 10), size: tail.readUInt32LE(at + 12) };
    return found.count === 0xffff || found.size === 0xffffffff ? large(tail, found) : found;
  }
  return null;
}
// The same of a ZIP past 65,535 files or 4 GB, whose numbers stand in a record before it.
function large(tail, found) {
  const where = found.at - 20;
  if (where < 56 || tail.readUInt32LE(where) !== WHERE_64) return found;
  const at = where - 56;
  if (tail.readUInt32LE(at) !== END_64) return found;
  return { at, count: Number(tail.readBigUInt64LE(at + 32)), size: Number(tail.readBigUInt64LE(at + 40)) };
}

// Out of the list at the end. Where the list begins is counted back from the record and not
// taken from it: a ZIP with a program in front of it, or one of whose bytes somebody
// changed, names another place.
function fromEnd(tail) {
  const end = endRecord(tail);
  if (!end || end.at - end.size < 0) return null;
  const names = [];
  let files = 0;
  let at = end.at - end.size;
  let seen = 0;
  while (at + 46 <= end.at && tail.readUInt32LE(at) === LISTED) {
    const nameEnd = at + 46 + tail.readUInt16LE(at + 28);
    if (nameEnd > end.at) return null;
    seen++;
    if (!isFolder(tail, nameEnd)) {
      files++;
      if (names.length < NAMES_MOST) names.push(nameAt(tail, at + 46, nameEnd));
    }
    at = nameEnd + tail.readUInt16LE(at + 30) + tail.readUInt16LE(at + 32);
  }
  return seen === end.count && at === end.at ? { names, count: files, all: true } : null;
}

// From the start, by the sizes each head names, to the first that names none.
function fromStart(head) {
  const names = [];
  let at = 0;
  while (at + 30 <= head.length && head.readUInt32LE(at) === ENTRY) {
    const nameEnd = at + 30 + head.readUInt16LE(at + 26);
    if (nameEnd > head.length) break;
    if (!isFolder(head, nameEnd)) names.push(nameAt(head, at + 30, nameEnd));
    const packed = head.readUInt32LE(at + 18);
    if (head.readUInt16LE(at + 6) & SIZE_LATER || packed === 0xffffffff) break;
    at = nameEnd + head.readUInt16LE(at + 28) + packed;
  }
  return names.length ? { names, count: names.length, all: false } : null;
}

// { names, count, all } of a ZIP: how many files it holds and what they are called, folders
// left out, 500 names at most; `all: false` where they are only the first ones. null where
// no name could be read. `head` is its first bytes, `tail` its last ones, null where the
// host gave none, and `size` all of its bytes.
function zipNames({ head, tail = null, size = 0 }) {
  const end = tail || (size === head.length ? head : null);
  try {
    return (end && fromEnd(end)) || fromStart(head);
  } catch {
    // A number in it led out of the bytes.
    return null;
  }
}

module.exports = { zipNames };
