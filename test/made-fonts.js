"use strict";

// Fonts for the tests made of the one in fixtures/, Inter for Latin letters under the
// Open Font License (fixtures/INTER-OFL.txt): with names of a buyer put into its table of
// names, as shops write them there, as TTF, WOFF and WOFF2.

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const TTF = fs.readFileSync(path.join(__dirname, "fixtures", "inter-latin-400.ttf"));

const tables = (font) =>
  Array.from({ length: font.readUInt16BE(4) }, (_, n) => {
    const row = 12 + 16 * n;
    const at = font.readUInt32BE(row + 8);
    return {
      tag: font.toString("latin1", row, row + 4),
      sum: font.readUInt32BE(row + 4),
      body: font.subarray(at, at + font.readUInt32BE(row + 12)),
    };
  });

// A TTF or OTF of these tables, in the order they come in.
function fontOf(list, flavor = "\0\x01\0\0") {
  const head = Buffer.alloc(12 + 16 * list.length);
  head.write(flavor, 0, "latin1");
  head.writeUInt16BE(list.length, 4);
  const all = [head];
  let at = head.length;
  list.forEach(({ tag, sum = 0, body }, n) => {
    head.write(tag, 12 + 16 * n, "latin1");
    [sum, at, body.length].forEach((value, k) => head.writeUInt32BE(value, 16 + 16 * n + 4 * k));
    all.push(body, Buffer.alloc(-body.length & 3));
    at += body.length + (-body.length & 3);
  });
  return Buffer.concat(all);
}

// A table of names: [[number, words]], each as Windows has them, and `loose` bytes that
// no row names.
function names(list, loose = "") {
  const rows = [];
  const words = [];
  let at = 0;
  for (const [id, text] of list) {
    const bytes = Buffer.from(text, "utf16le").swap16();
    rows.push([3, 1, 0x409, id, bytes.length, at]);
    words.push(bytes);
    at += bytes.length;
  }
  const head = Buffer.alloc(6 + 12 * rows.length);
  [0, rows.length, head.length].forEach((value, n) => head.writeUInt16BE(value, 2 * n));
  rows.forEach((row, n) => row.forEach((value, k) => head.writeUInt16BE(value, 6 + 12 * n + 2 * k)));
  return Buffer.concat([head, ...words, Buffer.from(loose, "utf16le").swap16()]);
}

const BUYER = "Licensed to Ada Lindqvist, order 7731";
const NAMES = [
  [0, "Copyright of the makers"],
  [1, "Lantern"],
  [2, "Regular"],
  [3, `4.1;${BUYER}`],
  [4, "Lantern Regular"],
  [5, "Version 4.1"],
  [6, "Lantern-Regular"],
  [13, BUYER],
  [16, "Lantern"],
  [17, "Regular"],
  [256, BUYER],
];

// Inter with those names in it, and with whatever else is put in.
function bought({ list = NAMES, loose = BUYER, more = [], flavor } = {}) {
  const kept = tables(TTF).filter(({ tag }) => tag !== "name");
  return fontOf(
    [...kept, { tag: "name", body: names(list, loose) }, ...more].sort((a, b) => (a.tag < b.tag ? -1 : 1)),
    flavor,
  );
}

// The same font as a WOFF, each table packed, and as a WOFF2 whose tables are changed in
// no way but by being packed together.
function woff(font) {
  const list = tables(font);
  const head = Buffer.alloc(44 + 20 * list.length);
  head.write("wOFF", 0, "latin1");
  font.copy(head, 4, 0, 4);
  head.writeUInt16BE(list.length, 12);
  head.writeUInt32BE(font.length, 16);
  const all = [head];
  let at = head.length;
  list.forEach(({ tag, sum, body }, n) => {
    const packed = zlib.deflateSync(body);
    const held = packed.length < body.length ? packed : body;
    head.write(tag, 44 + 20 * n, "latin1");
    [at, held.length, body.length, sum].forEach((value, k) => head.writeUInt32BE(value, 48 + 20 * n + 4 * k));
    all.push(held, Buffer.alloc(-held.length & 3));
    at += held.length + (-held.length & 3);
  });
  const out = Buffer.concat(all);
  out.writeUInt32BE(out.length, 8);
  return out;
}
const KNOWN = { cmap: 0, head: 1, hhea: 2, hmtx: 3, maxp: 4, name: 5, "OS/2": 6, post: 7, glyf: 10, loca: 11, DSIG: 21 };
function woff2(font) {
  const list = tables(font);
  const number = (value) => {
    const seven = [value & 127];
    for (let left = value >>> 7; left; left >>>= 7) seven.unshift((left & 127) | 128);
    return Buffer.from(seven);
  };
  // The two tables of letters are said to be unchanged by the number 3.
  const rows = list.map(({ tag, body }) => {
    const known = KNOWN[tag];
    const flags = Buffer.from([(known ?? 63) | (["glyf", "loca"].includes(tag) ? 3 << 6 : 0)]);
    return Buffer.concat([flags, known === undefined ? Buffer.from(tag, "latin1") : Buffer.alloc(0), number(body.length)]);
  });
  const packed = zlib.brotliCompressSync(Buffer.concat(list.map(({ body }) => body)));
  const head = Buffer.alloc(48);
  head.write("wOF2", 0, "latin1");
  font.copy(head, 4, 0, 4);
  head.writeUInt16BE(list.length, 12);
  head.writeUInt32BE(font.length, 16);
  head.writeUInt32BE(packed.length, 20);
  const parts = Buffer.concat([head, ...rows, packed]);
  // Chrome opens no WOFF2 whose length is not a multiple of four, and says nothing of it.
  const out = Buffer.concat([parts, Buffer.alloc(-parts.length & 3)]);
  out.writeUInt32BE(out.length, 8);
  return out;
}

// The same font by another name with every letter drawn as nothing, its box for a letter it has not
// too, and with this one sign alone where one is given.
function blank(family, sign = "") {
  const more = sign
    ? [["cmap", Buffer.from([0, 0, 0, 1, 0, 3, 0, 10, 0, 0, 0, 12, 0, 12, 0, 0, 0, 0, 0, 28, 0, 0, 0, 0, 0, 0, 0, 1,
        ...[0, 1].flatMap(() => [0, 0, sign.charCodeAt(0) >> 8, sign.charCodeAt(0) & 255]), 0, 0, 0, 1])]]
    : [];
  const other = new Map([["name", names([[1, family], [2, "Regular"], [4, family], [6, family]])], ...more]);
  return fontOf(tables(TTF).map(({ tag, sum, body }) =>
    ({ tag, sum, body: other.get(tag) || (tag === "loca" ? Buffer.alloc(body.length) : body) })));
}

module.exports = { blank, TTF, BUYER, NAMES, tables, fontOf, names, bought, woff, woff2 };
