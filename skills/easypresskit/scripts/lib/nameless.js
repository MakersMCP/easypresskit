"use strict";

// A font without anybody's words. A font bought from a shop often holds the buyer's
// name or an order number in its table of names, and a PDF or a drawing carries the
// table on. So all of its names go but family, style, whole name and PostScript name,
// which say what font it is: TTF, OTF, WOFF, which is unpacked on the way, and WOFF2.
// Where the names lie in the file does not change, so no other table does either.
//
// The font is read once more afterwards: one that still holds another name, or that
// cannot be read, is an error, and whoever asked goes on without that font. The names
// never go out silently.

const zlib = require("node:zlib");

// Family, style, whole name, PostScript name, and the first two again for families of
// more than four faces.
const KEPT = new Set([1, 2, 4, 6, 16, 17]);
const MOST = 64 * 1024 * 1024;
const BOUND = { maxOutputLength: MOST };

const refuse = (words) => {
  throw new Error(`The font ${words}`);
};
const tagAt = (bytes, at) => bytes.toString("latin1", at, at + 4);
const WOFF = "wOFF";
const WOFF2 = "wOF2";

// ─── the table of names ───────────────────────────────────────────────────

// The names of a table: [{ id, entry, from, to }], `entry` where its row stands.
function namesIn(table) {
  const count = table.readUInt16BE(2);
  const start = table.readUInt16BE(4);
  if (6 + 12 * count > table.length || start > table.length) refuse("has a table of names that runs out");
  return Array.from({ length: count }, (_, n) => {
    const entry = 6 + 12 * n;
    const from = start + table.readUInt16BE(entry + 10);
    return { id: table.readUInt16BE(entry + 6), entry, from, to: from + table.readUInt16BE(entry + 8) };
  });
}

// The same table, as long as it was: the rows of the other names are empty, and every
// byte that no kept name lies in is zero, those that no row names among them.
function emptied(table) {
  const out = Buffer.from(table);
  const names = namesIn(table);
  const held = new Uint8Array(table.length);
  for (const { id, from, to } of names) if (KEPT.has(id)) held.fill(1, from, to);
  const rows = 6 + 12 * names.length;
  for (let at = rows; at < table.length; at++) if (!held[at]) out[at] = 0;
  for (const { id, entry } of names) if (!KEPT.has(id)) out.writeUInt32BE(0, entry + 8);
  return out;
}

// A sum over a table, as a font keeps of each: its bytes in fours, the last filled up.
function sumOf(table) {
  let sum = 0;
  for (let at = 0; at < table.length; at += 4) {
    const four = Buffer.alloc(4);
    table.copy(four, 0, at, at + 4);
    sum = (sum + four.readUInt32BE(0)) >>> 0;
  }
  return sum;
}

// ─── TTF and OTF ──────────────────────────────────────────────────────────

// The tables of a TTF or OTF: [{ tag, row, from, to }], `row` where its line stands.
function tablesIn(bytes) {
  if (bytes.length < 12 || !["\0\x01\0\0", "OTTO", "true"].includes(tagAt(bytes, 0))) refuse("is no TTF, OTF, WOFF or WOFF2");
  const count = bytes.readUInt16BE(4);
  if (12 + 16 * count > bytes.length) refuse("is cut short");
  return Array.from({ length: count }, (_, n) => {
    const row = 12 + 16 * n;
    const from = bytes.readUInt32BE(row + 8);
    const to = from + bytes.readUInt32BE(row + 12);
    if (to > bytes.length) refuse("is cut short");
    return { tag: tagAt(bytes, row), row, from, to };
  });
}

function namelessPlain(bytes) {
  const out = Buffer.from(bytes);
  const tables = tablesIn(bytes);
  // A signature holds who signed the font, and does not fit it any more.
  for (const { tag, from, to } of tables) if (tag === "DSIG") out.fill(0, from, to);
  for (const { tag, row, from, to } of tables) {
    if (tag !== "name" && tag !== "DSIG") continue;
    const table = tag === "name" ? emptied(bytes.subarray(from, to)) : out.subarray(from, to);
    table.copy(out, from);
    out.writeUInt32BE(sumOf(table), row + 4);
  }
  // Between the tables lie at most three bytes to fill each up to a multiple of four;
  // whatever else stands there no table names.
  let end = 12 + 16 * tables.length;
  for (const { from, to } of [...tables].sort((a, b) => a.from - b.from)) {
    if (from > end) out.fill(0, end, from);
    end = Math.max(end, to);
  }
  return out.subarray(0, Math.min(out.length, end + (-end & 3)));
}

// ─── WOFF ─────────────────────────────────────────────────────────────────

// A WOFF unpacked to the TTF or OTF it was made of.
function fromWoff(bytes) {
  const count = bytes.readUInt16BE(12);
  if (44 + 20 * count > bytes.length) refuse("is cut short");
  // Asked before anything is unpacked: a thousand rows can name one packed piece of 64 MB.
  const whole = Array.from({ length: count }, (_, n) => bytes.readUInt32BE(44 + 20 * n + 12)).reduce((all, long) => all + long, 0);
  if (whole > MOST) refuse("is larger than 64 MB unpacked");
  const tables = Array.from({ length: count }, (_, n) => {
    const row = 44 + 20 * n;
    const [from, packed, long, sum] = [4, 8, 12, 16].map((more) => bytes.readUInt32BE(row + more));
    if (from + packed > bytes.length) refuse("is cut short");
    const body = bytes.subarray(from, from + packed);
    const table = packed < long ? zlib.inflateSync(body, BOUND) : body;
    if (table.length !== long) refuse("is broken");
    return { tag: bytes.subarray(row, row + 4), sum, table };
  });
  const head = Buffer.alloc(12 + 16 * count);
  bytes.copy(head, 0, 4, 8);
  head.writeUInt16BE(count, 4);
  const power = Math.floor(Math.log2(Math.max(count, 1)));
  head.writeUInt16BE(16 * 2 ** power, 6);
  head.writeUInt16BE(power, 8);
  head.writeUInt16BE(16 * (count - 2 ** power), 10);
  const all = [head];
  let at = head.length;
  tables.forEach(({ tag, sum, table }, n) => {
    const row = 12 + 16 * n;
    tag.copy(head, row);
    [sum, at, table.length].forEach((value, k) => head.writeUInt32BE(value, row + 4 + 4 * k));
    all.push(table, Buffer.alloc(-table.length & 3));
    at += table.length + (-table.length & 3);
  });
  return Buffer.concat(all);
}

// ─── WOFF2 ────────────────────────────────────────────────────────────────

// In WOFF2 a table is a number of this list, or 63 with its tag behind it.
const NAME = 5;
const GLYF = 10;
const LOCA = 11;
const OWN_TAG = 63;
const DSIG = 21;

// Where the tables of a WOFF2 lie in what it holds packed: { start, tables: [{ tag, from,
// to, row }] }, `start` being where the packed bytes begin and `row` from where to where a
// table's own line stands in the file.
function tablesOfWoff2(bytes) {
  if (bytes.length < 48) refuse("is cut short");
  if (tagAt(bytes, 4) === "ttcf") refuse("is a collection of fonts; give one font of it");
  let at = 48;
  // A number in up to five bytes, seven bits in each.
  const number = () => {
    let value = 0;
    for (let n = 0; n < 5; n++) {
      const byte = bytes[at++];
      if (byte === undefined) refuse("is cut short");
      value = value * 128 + (byte & 127);
      if (byte < 128) return value;
    }
    return refuse("is broken");
  };
  const tables = [];
  let from = 0;
  for (let n = bytes.readUInt16BE(12); n > 0; n--) {
    const begin = at;
    const flags = bytes[at++];
    let tag = flags & 63;
    if (tag === OWN_TAG) {
      const own = tagAt(bytes, at);
      at += 4;
      tag = { name: NAME, glyf: GLYF, loca: LOCA, DSIG }[own] ?? own;
    }
    const long = number();
    const changed = [GLYF, LOCA].includes(tag) ? flags >> 6 !== 3 : flags >> 6 !== 0;
    const held = changed ? number() : long;
    tables.push({ tag, from, to: from + held, row: [begin, at] });
    from += held;
  }
  return { start: at, tables };
}
function unpackWoff2(bytes) {
  const { start, tables } = tablesOfWoff2(bytes);
  const body = bytes.subarray(start, start + bytes.readUInt32BE(20));
  const raw = Buffer.from(zlib.brotliDecompressSync(body, BOUND));
  if (tables.some(({ to }) => to > raw.length)) refuse("is broken");
  return { start, tables, raw };
}

// The font packed again. The version and the places of further data in the head
// become zero, as that data is not there any more.
function namelessWoff2(bytes) {
  const { start, tables, raw } = unpackWoff2(bytes);
  for (const { tag, from, to } of tables) {
    if (tag === NAME) emptied(raw.subarray(from, to)).copy(raw, from);
    if (tag === DSIG) raw.fill(0, from, to);
  }
  const { BROTLI_PARAM_MODE, BROTLI_MODE_FONT, BROTLI_PARAM_QUALITY } = zlib.constants;
  const body = zlib.brotliCompressSync(raw, { params: { [BROTLI_PARAM_MODE]: BROTLI_MODE_FONT, [BROTLI_PARAM_QUALITY]: 9 } });
  const head = Buffer.from(bytes.subarray(0, start));
  const long = start + body.length;
  head.writeUInt32BE(long + (-long & 3), 8);
  head.writeUInt32BE(body.length, 20);
  head.fill(0, 24, 48);
  return Buffer.concat([head, body, Buffer.alloc(-long & 3)]);
}

// ─── any of them ──────────────────────────────────────────────────────────

// Its table of names, or undefined. Throws for a font that cannot be read.
function namesTable(bytes) {
  if (tagAt(bytes, 0) === WOFF) return namesTable(fromWoff(bytes));
  const packed = tagAt(bytes, 0) === WOFF2 && unpackWoff2(bytes);
  const [tables, raw] = packed ? [packed.tables, packed.raw] : [tablesIn(bytes), bytes];
  return tables.filter(({ tag }) => tag === NAME || tag === "name").map(({ from, to }) => raw.subarray(from, to))[0];
}

// What it says there, [{ id, words }]: those of a Macintosh have a byte for each letter, all
// others two.
function namesOf(bytes) {
  const table = namesTable(bytes);
  if (!table) return [];
  return namesIn(table).map(({ id, entry, from, to }) => {
    const held = Buffer.from(table.subarray(from, to - ((to - from) % 2)));
    const isMac = table.readUInt16BE(entry) === 1;
    return { id, words: isMac ? table.subarray(from, to).toString("latin1") : held.swap16().toString("utf16le") };
  });
}

// The numbers of the names a font holds words under, each once, in order: [1, 2, 4, 6]
// for one without anybody's words. Throws for a font that cannot be read.
function nameIds(bytes) {
  const table = namesTable(bytes);
  if (!table) return [];
  const ids = namesIn(table).filter(({ from, to }) => table.subarray(from, to).some((byte) => byte !== 0));
  return [...new Set(ids.map(({ id }) => id))].sort((a, b) => a - b);
}

// The font without its other names, as a TTF or OTF, or as a WOFF2 where it was one.
function nameless(bytes) {
  const plain = tagAt(bytes, 0) === WOFF ? fromWoff(bytes) : bytes;
  const out = tagAt(plain, 0) === WOFF2 ? namelessWoff2(plain) : namelessPlain(plain);
  if (nameIds(out).some((id) => !KEPT.has(id))) refuse("still holds other names");
  return out;
}

module.exports = { KEPT, nameless, nameIds, namesOf, fromWoff, unpackWoff2 };
