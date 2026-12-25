"use strict";

// The ZIP a writer gets: every file stored as it is, as JPEG, PNG and PDF hold nothing to
// pack, each with its sum. Names are UTF-8 in one form and say so, all files have one date,
// the day the kit is as of, and nothing tells who made it, so the same files give the same
// bytes on every computer.
//
// Files are read a piece at a time, twice: once for the sum, which stands before them, and
// once to be written. readZip() reads what was written and gives each file's place in it, so
// that make.js can hold it against the file it came from.

const { crc32 } = require("./meta");
const { refusal } = require("./faults");

const PIECE = 1 << 20;
// Sizes and places are numbers of 32 bits here. A larger ZIP needs a form that older programs
// cannot open.
const MOST = 0xffffffff;
const FILES_MOST = 0xffff;
const NAME_BYTES = 200;

const [FILE, ENTRY, END] = [0x04034b50, 0x02014b50, 0x06054b50];
const [HEAD, LISTED, CLOSING] = [30, 46, 22];
// Bit 11: the name is UTF-8.
const UTF8 = 0x800;
// Made by version 2.0 on a system with rights, and the rights every file gets: 644.
const [MADE_BY, NEEDS, RIGHTS] = [(3 << 8) | 20, 10, (0o100644 << 16) >>> 0];

// ─── names ────────────────────────────────────────────────────────────────

const KEPT = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i;

function partFault(part) {
  if (!part) return "has an empty part";
  if (part === "." || part === "..") return "leads out of its folder";
  if (/[\u0000-\u001f<>:"|?*\\]/.test(part)) return "holds a sign Windows takes in no name";
  if (/[. ]$/.test(part)) return "ends in a dot or a space, which Windows drops";
  if (KEPT.test(part)) return "is a name Windows keeps for itself";
  return Buffer.byteLength(part) > NAME_BYTES ? "is too long" : "";
}
// Why a name can stand in no ZIP that everybody unpacks, or "".
const nameFault = (name) => name.split("/").map(partFault).find(Boolean) || "";

// The names in the order they are written, each judged, and no two alike but for capitals,
// as Windows and macOS would write one over the other.
function inOrder(entries) {
  const seen = new Map();
  const all = entries.map((one) => ({ ...one, name: one.name.normalize("NFC") }));
  for (const { name } of all) {
    const wrong = nameFault(name);
    if (wrong) throw new Error(`The name ${name} in the ZIP ${wrong}`);
    const twin = seen.get(name.toLowerCase());
    if (twin !== undefined) throw new Error(`${twin} and ${name} in the ZIP differ by nothing but capitals`);
    seen.set(name.toLowerCase(), name);
  }
  return all.sort((a, b) => (a.name < b.name ? -1 : 1));
}

// ─── writing ──────────────────────────────────────────────────────────────

const sizeOf = ({ bytes, size }) => (bytes ? bytes.length : size);

// How large the ZIP of these files is.
const zipSize = (entries) =>
  entries.reduce((all, one) => all + HEAD + LISTED + 2 * Buffer.byteLength(one.name.normalize("NFC")) + sizeOf(one), CLOSING);

function* pieces(one) {
  if (one.bytes) return void (yield one.bytes);
  for (let at = 0; at < one.size; at += PIECE) {
    const piece = one.read(at, Math.min(at + PIECE, one.size));
    if (piece.length !== Math.min(PIECE, one.size - at)) throw new Error(`${one.name} came out shorter than it is`);
    yield piece;
  }
}
function sumOf(one) {
  let sum = 0;
  for (const piece of pieces(one)) sum = crc32(piece, sum);
  return sum;
}

// Noon of a day, "2027-02-01", in the two numbers of 16 bits a ZIP has for it, which count
// from 1980.
function dosDay(day) {
  const [year, month, date] = day.split("-").map(Number);
  const years = Math.min(127, Math.max(0, year - 1980));
  return { time: 12 << 11, date: (years << 9) | (month << 5) | date };
}

// The 26 bytes the head of a file and its line in the list share.
function shared({ name, crc, size }, { time, date }) {
  const out = Buffer.alloc(26);
  out.writeUInt16LE(NEEDS, 0);
  out.writeUInt16LE(/[^\x20-\x7e]/.test(name) ? UTF8 : 0, 2);
  out.writeUInt16LE(time, 6);
  out.writeUInt16LE(date, 8);
  out.writeUInt32LE(crc, 10);
  out.writeUInt32LE(size, 14);
  out.writeUInt32LE(size, 18);
  out.writeUInt16LE(Buffer.byteLength(name), 22);
  return out;
}
const marked = (sign, ...rest) => {
  const start = Buffer.alloc(4);
  start.writeUInt32LE(sign, 0);
  return Buffer.concat([start, ...rest]);
};
function listed(one, day) {
  const [before, behind] = [Buffer.alloc(2), Buffer.alloc(14)];
  before.writeUInt16LE(MADE_BY, 0);
  behind.writeUInt32LE(RIGHTS, 6);
  behind.writeUInt32LE(one.at, 10);
  return marked(ENTRY, before, shared(one, day), behind, Buffer.from(one.name));
}
function closing({ count, size, at }) {
  const out = Buffer.alloc(18);
  out.writeUInt16LE(count, 4);
  out.writeUInt16LE(count, 6);
  out.writeUInt32LE(size, 8);
  out.writeUInt32LE(at, 12);
  return marked(END, out);
}

// Writes the files, each { name, bytes } or { name, size, read(from, to) }, to `out`, which
// has a write(bytes). Gives them back in the order they stand in, with their sums.
function writeZip(out, entries, { day }) {
  if (zipSize(entries) > MOST) throw refusal("the ZIP would hold more than 4 GB; give fewer or smaller pictures");
  if (entries.length > FILES_MOST) throw new Error("too many files for one ZIP");
  const date = dosDay(day);
  let at = 0;
  const put = (bytes) => {
    out.write(bytes);
    at += bytes.length;
  };
  const written = inOrder(entries).map((one) => {
    const entry = { name: one.name, size: sizeOf(one), crc: sumOf(one), at };
    put(marked(FILE, shared(entry, date), Buffer.from(entry.name)));
    for (const piece of pieces(one)) put(piece);
    return entry;
  });
  const start = at;
  for (const entry of written) put(listed(entry, date));
  put(closing({ count: written.length, size: at - start, at: start }));
  return written.map(({ name, size, crc }) => ({ name, size, crc }));
}

// ─── reading back ─────────────────────────────────────────────────────────

const broken = (why) => new Error(`The ZIP cannot be read back: ${why}`);

// One line of the list and where the file's bytes begin.
function entryAt(read, at) {
  const line = read(at, at + LISTED);
  if (line.length < LISTED || line.readUInt32LE(0) !== ENTRY) throw broken("its list is not whole");
  const [long, extra, note] = [28, 30, 32].map((place) => line.readUInt16LE(place));
  const name = read(at + LISTED, at + LISTED + long).toString("utf8");
  const entry = { name, method: line.readUInt16LE(10), crc: line.readUInt32LE(16), size: line.readUInt32LE(24) };
  const begins = line.readUInt32LE(42);
  const head = read(begins, begins + HEAD);
  if (head.length < HEAD || head.readUInt32LE(0) !== FILE) throw broken(`${name} is not where the list says`);
  if (!head.subarray(4, 30).equals(line.subarray(6, 32))) throw broken(`${name} is another in the list than at its place`);
  const from = begins + HEAD + head.readUInt16LE(26) + head.readUInt16LE(28);
  if (read(begins + HEAD, begins + HEAD + long).toString("utf8") !== name) throw broken(`${name} has another name at its place`);
  return { entry: { ...entry, from }, next: at + LISTED + long + extra + note };
}

// Every file of a ZIP of ours, { name, size, crc, from }, its bytes held against their sum.
// `read(from, to)` gives bytes of the ZIP, which is `size` long.
function readZip({ size, read }) {
  const end = read(Math.max(0, size - CLOSING), size);
  if (end.length < CLOSING || end.readUInt32LE(0) !== END) throw broken("it has no end");
  const [count, long, start] = [end.readUInt16LE(10), end.readUInt32LE(12), end.readUInt32LE(16)];
  if (start + long + CLOSING !== size) throw broken("its list does not end where it says");
  const out = [];
  let at = start;
  for (let n = 0; n < count; n++) {
    const { entry, next } = entryAt(read, at);
    if (entry.method !== 0) throw broken(`${entry.name} is packed`);
    const part = { name: entry.name, size: entry.size, read: (from, to) => read(entry.from + from, entry.from + to) };
    if (sumOf(part) !== entry.crc) throw broken(`${entry.name} does not have its sum`);
    const wrong = nameFault(entry.name);
    if (wrong) throw broken(`the name ${entry.name} ${wrong}`);
    out.push({ name: entry.name, size: entry.size, crc: entry.crc, from: entry.from });
    at = next;
  }
  if (at !== start + long) throw broken("its list holds more than it says");
  return out;
}

module.exports = { writeZip, readZip, nameFault, zipSize };
